import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clients, deskData, receive } from '../server/clients.mjs'
import { changePartner, importPartners, partnerDetail, partnerList } from '../server/partners.mjs'
import { partnerMailActions, recoverInterrupted, asksToStop } from '../server/partner-mail.mjs'
import { connectMail, scopes, partnerClient, grantFile } from '../server/partner-client.mjs'
import { gmailService, relayServer, replyText } from '../server/partner-gmail.mjs'
import { partnerResults, partnerLink, followUpDate, dueNow, signature } from '../src/desk/partners.ts'
import { rememberCampaign, campaign } from '../src/entry.ts'

const sample = {
  name: 'Test Studio',
  contact: 'Taylor',
  category: 'Builder',
  email: 'studio@example.invalid',
  guide: 'buy-and-sell',
  campaign: 'email_studio',
  subject: 'Selling during a build',
  intro: 'How do you plan move-in dates?',
  response: 'Here is the guide.',
}
const actor = 'Danny',
  from = 'sender@example.invalid'
const box = {
  configured: true,
  enabled: true,
  connected: true,
  sender: from,
  address: '100 Test Street, Test MO 00000',
  clientId: 'example.apps.googleusercontent.com',
}
const outgoing = { status: 'Sent', thread: 'abc', remote: 'out1', messageId: '<one@example.invalid>' }
const inbound = {
  thread: 'abc',
  from: sample.email,
  remote: 'in1',
  at: new Date().toISOString(),
  subject: 'Re: Selling during a build',
  body: 'Yes, please.',
  messageId: '<two@example.invalid>',
}

function office(t, transport) {
  const db = clients()
  t.after(() => db.close())
  assert.equal(importPartners(db, [sample]), 1)
  const partner = () => partnerList(db, actor)[0]
  const version = () => ({ id: 1, revision: partner().revision })
  const write = (action, values = {}, as = actor) =>
    changePartner(db, as, action, { ...version(), ...values })
  const draft = () => write('draft', { subject: sample.subject, body: 'Just a test.' })
  const state = { ...box }
  const session = { actor }
  const requests = []
  const run = partnerMailActions(db, {
    status: () => state,
    call: async (who, input) => {
      assert.equal(who, actor)
      requests.push(input)
      return transport?.(input) || outgoing
    },
  })
  const call = (action, values = {}, who = session) =>
    run(who, action, { ...version(), ...values }, () => true)
  const deliver = async () => {
    draft()
    const { token } = await call('review')
    return call('send', { token })
  }
  return {
    db,
    partner,
    version,
    write,
    draft,
    state,
    requests,
    call,
    deliver,
    detail: () => partnerDetail(db, actor, 1),
  }
}

test('Private partner import, edits, drafts and notes do not create clients, deals or delivery jobs', (t) => {
  const { db, partner, version, write, draft, requests, detail } = office(t)
  const before = version()
  write('edit', { ...sample, phone: '417-555-0100' })
  assert.throws(() => write('draft', { ...before, subject: 'old', body: 'content' }), { status: 409 })
  draft()
  write('activity', { kind: 'Meeting', body: 'Review materials' })
  write('plan', { stage: 'Interested', due: '2027-01-03' })
  assert.ok(dueNow(partner(), '2027-01-04'))
  assert.equal(importPartners(db, [sample]), 0)
  assert.equal(partner().phone, '417-555-0100')
  assert.equal(detail().draft.body, 'Just a test.')
  assert.equal(partnerDetail(db, 'Russ', 1).draft, null)
  assert.equal(partnerList(db, 'Russ')[0].draft, false)
  assert.equal(detail().events[1].kind, 'Meeting')
  assert.equal(followUpDate('2026-12-28'), '2027-01-04')
  assert.equal(requests.length, 0)
  const view = deskData(db, 'Russ')
  assert.equal(view.people.length + view.deals.length + view.events.length, 0)
  assert.equal(db.prepare('select count(*) as n from outbox').get().n, 0)
  assert.doesNotMatch(JSON.stringify(view), /Just a test|Review materials/)
  write('discard')
  assert.equal(detail().draft, null)
})

test('Single recipient, valid date, safe source, duplicate email and opt-out checks apply on the server', (t) => {
  const { write, draft, partner, detail } = office(t)
  for (const email of ['a@b.com,b@b.net', 'A <abc@b.com>', 'bad@x.invalid\nBcc: x@y.com', 'a@b.com\r']) {
    assert.throws(() => write('add', { ...sample, email }), { status: 400 })
  }
  assert.throws(() => write('add', { ...sample, email: sample.email.toUpperCase() }), { status: 409 })
  assert.throws(() => write('edit', { ...sample, sourceUrl: 'javascript:alert(1)' }), { status: 400 })
  assert.throws(() => write('draft', { subject: 'Hi\r\nBcc: x@y.io', body: 'text' }), { status: 400 })
  assert.throws(() => write('plan', { stage: 'Interested', due: '2027-02-29' }), { status: 400 })
  assert.throws(() => write('activity', { kind: 'Reply', body: 'Fake reply' }), { status: 400 })
  write('plan', { stage: 'Do not contact' })
  assert.equal(partner().due, '')
  assert.throws(draft, { status: 409 })
  assert.throws(() => write('edit', { ...sample, email: 'different@example.invalid' }), { status: 409 })
  assert.throws(() => write('plan', { stage: 'New' }), { status: 409 })
  assert.equal(detail().draft, null)
})

test('A verified account, matching office address, current revision and single-use review are mandatory', async (t) => {
  const { draft, write, call, partner, state, requests } = office(t)
  draft()
  state.connected = false
  await assert.rejects(call('review'), { status: 409 })
  state.connected = true
  state.enabled = false
  await assert.rejects(call('review'), { status: 403 })
  state.enabled = true
  state.address = ''
  await assert.rejects(call('review'), { status: 403 })
  state.address = box.address
  const prev = await call('review')
  assert.equal(prev.to, sample.email)
  assert.match(prev.text, /Reply “stop”/)
  assert.ok(prev.text.includes(box.address))
  await assert.rejects(call('send', prev, { actor: 'Russ' }), { status: 409 })
  write('activity', { kind: 'Note', body: 'Updated' })
  await assert.rejects(call('send', prev), { status: 409 })
  const prev2 = await call('review')
  state.enabled = false
  await assert.rejects(call('send', prev2), { status: 403 })
  state.enabled = true
  assert.equal(requests.length, 0)
  const input = await call('review')
  await call('send', { ...input, to: 'someone@example.invalid', text: 'overridden' })
  assert.equal(requests[0].to, sample.email)
  assert.equal(requests[0].text, input.text)
  assert.equal(partner().sent, 1)
  assert.equal(partner().stage, 'Contacted')
  assert.equal(partner().due, followUpDate())
  assert.equal(partner().draft, false)
  await assert.rejects(call('send', input), { status: 409 })
  assert.equal(requests.length, 1)
  assert.throws(() => write('draft', { subject: 'x', body: 'x' }, 'Russ'), { status: 403 })
})

test('Thread and sender isolation, idempotent replies, handled status and unsubscribe suppression', async (t) => {
  const messages = [
    inbound,
    { ...inbound, remote: 'wrong', thread: 'other' },
    { ...inbound, remote: 'other', from: 'other@example.invalid' },
  ]
  const { deliver, partner, detail, call, write, draft, requests } = office(t, (input) =>
    input.kind === 'check' ? { messages } : outgoing,
  )
  await deliver()
  await call('check')
  await call('check')
  assert.equal(partner().received, 1)
  assert.equal(partner().replyDue, true)
  assert.equal(partner().due, '')
  assert.equal(detail().events[0].body, inbound.body)
  write('handled')
  assert.equal(partner().replyDue, false)
  draft()
  const pre = await call('review')
  messages.push({ ...inbound, remote: 'unsub', body: 'Please remove me from your list.' })
  await assert.rejects(call('send', pre), { status: 409 })
  assert.equal(partner().stage, 'Do not contact')
  assert.equal(requests.filter((x) => x.kind === 'send').length, 1)
  assert.equal(partner().draft, false)
  assert.equal(partner().replyDue, false)
  assert.ok(asksToStop('STOP'))
  assert.ok(asksToStop('Could you please stop emailing me?'))
  assert.ok(!asksToStop('Thanks\nOn Tuesday someone wrote:\n> Reply “stop” to opt out.'))
})

test('An unknown delivery blocks resending across restart and can be reconciled without a second send', async (t) => {
  const { db, deliver, requests, call, partner, draft } = office(t, (input) => {
    if (input.kind === 'find') return outgoing
    throw Error('Simulated connection loss')
  })
  await assert.rejects(deliver(), { status: 409 })
  assert.equal(partner().delivery, 'Uncertain')
  assert.throws(draft, { status: 409 })
  db.exec("UPDATE partner_events SET status='Sending' WHERE kind='Email'")
  recoverInterrupted(db)
  assert.equal(partner().delivery, 'Uncertain')
  await call('reconcile')
  assert.equal(partner().sent, 1)
  assert.equal(requests.filter((x) => x.kind === 'send').length, 1)
  assert.equal(partner().draft, false)
})

test('Saved first-touch campaigns, manual referrals and paid deals count once without altering lead sources', (t) => {
  const { db, partner, write } = office(t)
  rememberCampaign(new URL(partnerLink(partner())).search)
  receive(db, {
    name: 'Fake lead',
    email: 'lead@example.invalid',
    phone: '',
    topic: 'Buying',
    message: 'Test inquiry',
    intent: 'Buyer',
    requestId: crypto.randomUUID(),
    sharePlan: false,
    shareNumbers: false,
    consent: 'contact-v1',
    ...campaign(),
  })
  const crm = deskData(db, actor)
  const deals = [
    {
      ...crm.deals[0],
      stage: 'Closed',
      gross: 350000,
      paid: '2026-12-27',
      split: 50000,
      fees: 0,
      referral: 0,
    },
  ]
  const row = () => partnerResults([partner()], crm.people, deals).totals.get(1)
  assert.equal(row().leads.length, 1)
  write('link', { person: crm.people[0].id })
  assert.equal(row().closed, 1)
  assert.equal(row().earned, 300000)
  assert.throws(() => write('link', { person: crm.people[0].id }), { status: 409 })
  write('unlink', { person: crm.people[0].id })
  assert.equal(row().leads.length, 1)
  assert.equal(deskData(db, actor).people[0].source, 'Website')
})

test('Gmail connector uses OAuth, not a password, and returns just matching replies from known threads', async (t) => {
  const calls = [],
    store = new Map()
  const vault = {
    store: (key, _, secret) => store.set(key, secret),
    load: (key) => store.get(key),
    remove: (key) => store.delete(key),
  }
  const thread = 'thi',
    remote = 'out1'
  const header = (name, value) => ({ name, value })
  const item = (id, fromAddress, time, more = {}) => ({
    id,
    threadId: thread,
    internalDate: String(time),
    labelIds: [],
    payload: {
      headers: [
        header('From', fromAddress),
        header('Message-ID', '<' + id + '@example.invalid>'),
        header('Subject', 'Re: Seller dates'),
      ],
      mimeType: 'multipart/alternative',
      parts: [
        { mimeType: 'text/html', body: { data: 'ignored' } },
        { mimeType: 'text/plain', filename: 'invoice.txt', body: { data: 'ignored' } },
        {
          mimeType: 'text/plain',
          body: {
            data: Buffer.from('Thanks! Please send it.\r\nOn Tuesday, Danny wrote:\r\n> stop').toString(
              'base64url',
            ),
          },
        },
      ],
    },
    ...more,
  })
  const received = item('inbound', '"Studio, Taylor" <' + sample.email + '>', 25)
  const service = gmailService({
    credentials: { client_id: box.clientId, client_secret: 'local' },
    vault,
    request: async (url, opts) => {
      const u = new URL(url)
      calls.push(u.pathname)
      if (u.hostname === 'oauth2.googleapis.com')
        return Response.json({ access_token: 'test', refresh_token: 'server-only', scope: scopes.join(' ') })
      assert.equal(u.hostname, 'gmail.googleapis.com')
      assert.equal(opts.headers.Authorization, 'Bearer test')
      if (u.pathname.endsWith('/profile')) return Response.json({ emailAddress: from })
      if (u.pathname.endsWith('/send')) {
        const raw = JSON.parse(opts.body)
        const mime = Buffer.from(raw.raw, 'base64url').toString('utf8')
        assert.ok(mime.includes('To: ' + sample.email + '\r\n'))
        assert.ok(mime.includes('References: <root@example.invalid> <parent@example.invalid>'))
        assert.ok(mime.includes('In-Reply-To: <parent@example.invalid>'))
        assert.equal(raw.threadId, thread)
        assert.doesNotMatch(mime, /^Bcc:/im)
        assert.match(Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString(), /Reply “stop”/)
        return Response.json({ id: 'out2', threadId: thread })
      }
      if (u.pathname.endsWith('/threads/thi'))
        return Response.json({
          id: thread,
          messages: [
            item(remote, from, 20, { labelIds: ['SENT'] }),
            item('old', sample.email, 1),
            received,
            item('someone', 'other@example.invalid', 40),
            item('junk', sample.email, 70, { labelIds: ['SPAM'] }),
            item('known', sample.email, 22),
          ],
        })
      if (u.pathname.endsWith('/messages/inbound')) return Response.json(received)
      throw Error('Unexpected network request')
    },
  })
  const dir = mkdtempSync(join(tmpdir(), 'rr-mail-'))
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({
      accounts: { Danny: from },
      clientId: box.clientId,
      allowSending: true,
      postalAddress: box.address,
    }),
    { mode: 0o600 },
  )
  const relay = relayServer(dir, service)
  const file = join(dir, 'mail.sock')
  await new Promise((r) => relay.listen(file, r))
  chmodSync(file, 0o600)
  t.after(() => {
    relay.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const transport = partnerClient(dir)
  assert.equal(transport.status('Russ').configured, false)
  const session = { actor }
  const first = await connectMail(session, transport, 'connect', {})
  const url = new URL(first.url)
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('scope'), scopes.join(' '))
  await assert.rejects(
    connectMail(session, transport, 'authorize', { state: 'unrelated', code: 'fake-token' }),
    { status: 403 },
  )
  assert.equal(calls.length, 0)
  const second = await connectMail(session, transport, 'connect', {})
  const grant = { state: new URL(second.url).searchParams.get('state'), code: 'fixture-code' }
  assert.deepEqual(await connectMail(session, transport, 'authorize', grant), { ok: true })
  assert.equal(store.get(actor), 'server-only')
  await assert.rejects(connectMail(session, transport, 'authorize', grant), { status: 403 })
  writeFileSync(join(dir, grantFile(actor, from, box.clientId)), 'test-marker', { mode: 0o600 })
  assert.equal(transport.status(actor).connected, true)
  const request = {
    kind: 'send',
    from,
    to: sample.email,
    text: 'Hi\n\n' + signature(actor, box.address),
    subject: 'Re: Timing — Friday',
    messageId: '<testing@example.invalid>',
    thread,
    parent: '<parent@example.invalid>',
    root: '<root@example.invalid>',
  }
  await assert.rejects(service(actor, { ...box, enabled: false }, request), { status: 403 })
  await assert.rejects(service(actor, box, { ...request, subject: 'line\nBcc: injected@example.invalid' }))
  assert.equal(calls.filter((s) => s.endsWith('/send')).length, 0)
  assert.equal((await transport.call(actor, request)).status, 'Sent')
  const view = await transport.call(actor, {
    kind: 'check',
    from,
    threads: [{ thread, remote, to: sample.email, known: ['known'] }],
  })
  assert.equal(view.partial, false)
  assert.deepEqual(
    view.messages.map((x) => x.body),
    ['Thanks! Please send it.'],
  )
  assert.deepEqual(
    calls.filter((s) => s.includes('messages/')),
    ['/gmail/v1/users/me/messages/send', '/gmail/v1/users/me/messages/inbound'],
  )
  assert.equal(
    replyText({ snippet: 'Test only', payload: { mimeType: 'text/html' } }).startsWith('Test only'),
    true,
  )
  const html =
    '<p>Can we meet &amp; talk?</p><script>void()</script><img src="https://example.invalid/pixel"><blockquote>Reply stop</blockquote>'
  assert.equal(
    replyText({
      payload: { mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } },
    }),
    'Can we meet & talk?',
  )
  await connectMail(session, transport, 'disconnect', {})
  assert.equal(store.size, 0)
})
