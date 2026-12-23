import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createECDH, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { backup } from 'node:sqlite'
import {
  clients,
  deskData,
  changeClients,
  receive,
  publicStories,
  storePhoto,
  photoData,
  validPush,
} from '../server/clients.mjs'
import { openStore, inventory, change } from '../server/store.mjs'
import { transport, heartbeat, work } from '../server/notify.mjs'
import {
  dayOf,
  shiftDay,
  peopleView,
  agenda,
  summarize,
  net,
  monthStart,
  breakdown,
} from '../src/desk/model.ts'

const today = dayOf(),
  yesterday = shiftDay(today, -1)
const incoming = (override = {}) => ({
  name: 'Test Contact',
  phone: '(417) 555-0111',
  email: 'INBOX@example.invalid',
  message: 'Please review.',
  topic: 'Buying',
  source: 'fb',
  medium: 'paid_social',
  campaign: 'nixa',
  intent: 'Both',
  requestId: randomUUID(),
  consent: 'contact-v1',
  sharePlan: false,
  shareNumbers: false,
  ...override,
})
const save = (db, action, b) => changeClients(db, 'Russ', action, b)
const read = (db) => deskData(db, 'Danny')
const deal = (db, props = {}) => save(db, 'deal', { ...read(db).deals[0], ...props })
const closed = {
  value: 37500000,
  stage: 'Closed',
  gross: 1150050,
  split: 250000,
  fees: 20000,
  referral: 30025,
  closeDate: today,
}
function fixture(t) {
  const db = clients()
  t.after(() => db.close())
  return db
}
test('inquiry consent, unknown fields, financial opt-in and validation reject atomically', (t) => {
  const db = fixture(t)
  for (const patch of [
    { phone: '123' },
    { name: ' ' },
    { email: 'bad' },
    { topic: 'Unknown' },
    { requestId: '' },
    { company: 'bot' },
    { extra: true },
    { phone: '', email: '' },
    { sharePlan: true, financial: 'private' },
    { shareNumbers: true, summary: 'test' },
    { consent: 'no' },
    { campaign: 'a/b' },
    { intent: 'unknown' },
    { message: 'x'.repeat(601) },
  ])
    assert.throws(() => receive(db, incoming(patch)), { status: 400 })
  assert.equal(read(db).version, 0)
  assert.equal(read(db).people.length, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n, 0)
})
test('repeat delivery, corrected submissions, both sides and contact conflicts stay distinct', (t) => {
  const db = fixture(t),
    input = incoming()
  assert.deepEqual(receive(db, input), { received: true })
  assert.deepEqual(receive(db, { ...input }), { received: true })
  assert.throws(() => receive(db, { ...input, message: 'Changed' }), { status: 409 })
  let state = read(db)
  assert.equal(state.people.length, 1)
  assert.equal(state.events.length, 1)
  assert.equal(state.people[0].email, 'inbox@example.invalid')
  assert.equal(state.people[0].source, 'Facebook')
  assert.equal(state.people[0].phone, '4175550111')
  assert.deepEqual(state.deals.map((d) => d.side).sort(), ['Buyer', 'Seller'])
  assert.equal(peopleView(state)[0].label, 'Buyer + Seller')
  assert.equal(peopleView(state)[0].unanswered, true)
  assert.throws(() => save(db, 'person', { ...input, source: 'Referral' }), { status: 409 })
  save(db, 'activity', { person: 1, kind: 'Note', body: 'Needs reply' })
  assert.equal(peopleView(read(db))[0].unanswered, true)
  save(db, 'activity', { person: 1, kind: 'Replied' })
  assert.equal(peopleView(read(db))[0].unanswered, false)
  receive(
    db,
    incoming({
      intent: 'Buyer',
      phone: '',
      sharePlan: true,
      shareNumbers: true,
      summary: 'Area: Nixa',
      financial: 'Test estimate',
      source: 'Google',
    }),
  )
  state = read(db)
  assert.equal(state.people.length, 1)
  assert.equal(state.people[0].source, 'Facebook')
  assert.equal(state.deals.length, 2)
  assert.equal(peopleView(state)[0].unanswered, true)
  assert.match(state.events[0].body, /Test estimate/)
  assert.match(state.events[0].body, /Area: Nixa/)
  receive(db, incoming({ name: 'Someone else' }))
  assert.equal(read(db).people.length, 2)
  assert.match(read(db).events[0].body, /Possible duplicate/)
  assert.equal(read(db).people[1].name, 'Test Contact')
})
test('two staff accounts see identical records. Stale edits, duplicate contacts and completed tasks are guarded', (t) => {
  const db = fixture(t)
  save(db, 'person', { name: 'Test Client', source: 'Phone', phone: '4175550101', intent: 'Buyer' })
  const first = read(db)
  assert.equal(first.people[0].name, 'Test Client')
  const person = first.people[0]
  save(db, 'person', { ...person, name: 'New Name' })
  assert.throws(() => save(db, 'person', person), { status: 409 })
  assert.throws(() => save(db, 'activity', { person: 1, kind: 'Follow-up', due: '2025-02-29T12:00' }), {
    status: 400,
  })
  save(db, 'activity', { person: 1, kind: 'Follow-up', due: yesterday + 'T17:30', body: 'Follow up' })
  save(db, 'activity', { person: 1, kind: 'Appointment', due: today + 'T11:30', body: 'Visit' })
  const queue = agenda(peopleView(read(db)), today)
  assert.equal(queue.due.length, 1)
  assert.equal(queue.meetings.length, 1)
  const { id } = queue.due[0].item
  save(db, 'complete', { id })
  assert.throws(() => save(db, 'complete', { id }), { status: 409 })
  assert.equal(agenda(peopleView(read(db)), today).due.length, 0)
  assert.equal(read(db).events[0].byName, 'Russ')
  save(db, 'forget', read(db).people[0])
  assert.equal(read(db).events.length, 0)
  assert.equal(read(db).deals.length, 0)
})
test('dotloop shortcuts attach to one deal and one account and survive unrelated edits', (t) => {
  const db = fixture(t)
  receive(db, incoming({ intent: 'Seller' }))
  const russ = () => deskData(db, 'Russ')
  const loopUrl = 'https://www.dotloop.com/my/loop/1234567'
  const other = 'https://www.dotloop.com/m/loop?viewId=7654321'
  save(db, 'deal', {
    person: 1,
    side: 'Buyer',
    stage: 'Active',
    loopUrl: ' https://dotloop.com/my/loop/1234567/ ',
  })
  const initial = russ().deals[0]
  assert.equal(initial.loopUrl, loopUrl)
  assert.equal(russ().deals[1].loopUrl, null)
  assert.ok(!JSON.stringify(read(db)).includes('dotloop.com'))
  changeClients(db, 'Danny', 'deal', { ...read(db).deals[0], loopUrl: other, actor: 'Russ' })
  assert.throws(() => save(db, 'deal', { ...initial, loopUrl: '' }), { status: 409 })
  const { id, revision, stage, side } = russ().deals[0]
  save(db, 'deal', { id, revision, side, stage, property: 'Edited' })
  assert.equal(russ().deals[0].loopUrl, loopUrl)
  assert.equal(read(db).deals[0].loopUrl, other)
  save(db, 'deal', { ...russ().deals[0], loopUrl: '' })
  assert.ok(!JSON.stringify(russ()).includes('dotloop.com'))
  assert.equal(read(db).deals[0].loopUrl, other)
  save(db, 'forget', read(db).people[0])
  assert.equal(db.prepare('SELECT count(*) AS n FROM deal_loops').get().n, 0)
})
test('invalid dotloop links never save, including during deal creation or a stage change', (t) => {
  const db = fixture(t)
  receive(db, incoming({ intent: 'Buyer' }))
  const before = read(db)
  const url = 'https://www.dotloop.com/my/loop/123'
  for (const loopUrl of [
    false,
    123,
    {},
    'http://www.dotloop.com/my/loop/123',
    'javascript:alert(1)',
    'https://www.dotloop.com.evil.invalid/my/loop/123',
    'https://www.dotloop.com@evil.invalid/my/loop/123',
    'https://www.dotloop.com/my/loop/p/abc?v=token',
    'https://www.dotloop.com/m/loop?viewId=55&code=private',
    'https://www.dotloop.com/m/loop?viewId=0',
    url + '/file/456',
    url + '?token=private',
    url + '#share',
  ]) {
    assert.throws(() => deal(db, { stage: 'Active', loopUrl }), { status: 400 })
  }
  assert.throws(() => save(db, 'deal', { person: 1, stage: 'New', side: 'Buyer', loopUrl: 'invalid' }), {
    status: 400,
  })
  assert.throws(() => receive(db, incoming({ loopUrl: url })), { status: 400 })
  assert.deepEqual(read(db), before)
})
test('cash received, expected income, volume and attribution respect dates and integer cents', (t) => {
  const db = fixture(t)
  receive(db, incoming({ intent: 'Seller' }))
  let report = () => summarize(read(db), today, today)
  for (const invalid of [
    { gross: 11.5 },
    { gross: 10, fees: 11 },
    { paid: today },
    { stage: 'Closed' },
    { ...closed, side: 'Unsure' },
    { ...closed, paid: yesterday },
    { ...closed, paid: shiftDay(today, 1) },
    { ...closed, value: 0 },
    { ...closed, closeDate: '2026-02-29' },
  ])
    assert.throws(() => deal(db, invalid), { status: 400 })
  const original = read(db).deals[0]
  deal(db, { ...closed, stage: 'Under contract' })
  assert.throws(() => save(db, 'deal', original), { status: 409 })
  assert.equal(report().expected, 850025)
  assert.equal(report().volume, 0)
  assert.equal(report().received, 0)
  deal(db, { ...closed, opened: shiftDay(today, -5), closeDate: yesterday })
  assert.equal(report().conversion, 0)
  assert.equal(report().outstanding.length, 1)
  deal(db, { paid: today })
  const last = summarize(read(db), yesterday, yesterday)
  assert.equal(last.days, 4)
  assert.equal(last.volume, 37500000)
  assert.equal(last.received, 0)
  assert.equal(report().volume, 0)
  assert.equal(report().received, 850025)
  assert.equal(report().expected, 0)
  assert.equal(net(read(db).deals[0]), 850025)
  save(db, 'spend', { source: 'Facebook', campaign: 'nixa', cents: 20000, day: today })
  assert.throws(() => save(db, 'spend', { source: 'Facebook', campaign: 'nixa', cents: 1234, day: today }), {
    status: 409,
  })
  const [row] = breakdown(report(), read(db).people, true)
  assert.equal(row.label, 'Facebook · nixa')
  assert.equal(row.earned, 850025)
  assert.equal(row.perLead, 20000)
  assert.equal(row.perClose, null)
  deal(db, { closeDate: today })
  assert.equal(report().conversion, 100)
  assert.equal(breakdown(report(), read(db).people, false)[0].perClose, 20000)
  save(db, 'remove-spend', { id: 1 })
  assert.equal(breakdown(report(), read(db).people, false)[0].spent, null)
  assert.throws(() => save(db, 'forget', read(db).people[0]), { status: 400 })
})
test('a draft or withdrawn story and its photo stay private, and publishing cannot expose the contact or deal', (t) => {
  const db = fixture(t)
  receive(db, incoming({ intent: 'Seller' }))
  const { photo } = storePhoto(db, Buffer.from('private test bytes'))
  const story = {
    deal: 1,
    photo,
    city: 'Nixa',
    kind: 'House',
    title: 'Test house',
    description: 'Test story',
    published: false,
  }
  assert.throws(() => save(db, 'story', story), { status: 400 })
  deal(db, { ...closed, property: 'Confidential property', loopUrl: 'https://www.dotloop.com/my/loop/1234' })
  save(db, 'story', story)
  const draft = read(db).stories[0]
  assert.deepEqual(publicStories(db), [])
  assert.equal(photoData(db, photo, false), undefined)
  assert.ok(photoData(db, photo, true))
  assert.throws(() => save(db, 'story', { ...draft, published: true }), { status: 400 })
  save(db, 'story', { ...draft, published: true, approved: true })
  const listed = publicStories(db)
  assert.deepEqual(Object.keys(listed[0]).sort(), ['city', 'description', 'kind', 'photo', 'side', 'title'])
  assert.equal(JSON.stringify(listed).includes('Confidential'), false)
  assert.equal(JSON.stringify(listed).includes('Contact'), false)
  assert.equal(JSON.stringify(listed).includes('dotloop'), false)
  assert.equal(photoData(db, photo, false).length, 18)
  assert.throws(() => save(db, 'story', { ...draft, published: false }), { status: 409 })
  assert.throws(() => deal(db, { stage: 'Active' }), { status: 409 })
  save(db, 'story', { ...read(db).stories[0], published: false })
  assert.equal(photoData(db, photo, false), undefined)
  assert.deepEqual(publicStories(db), [])
})
test('featured order is a single atomic update and overlapping editors cannot overwrite it', (t) => {
  const db = openStore(':memory:')
  t.after(() => db.close())
  const before = inventory(db)
  const revisions = Object.fromEntries(before.map((p) => [p.id, p.revision]))
  const slots = before
    .slice(1, 4)
    .reverse()
    .map((r) => r.id)
  for (const wrong of [[], [slots[0], slots[0]], ['unavailable'], [...slots, before[0].id]])
    assert.throws(() => change(db, 'Russ', 'featured', { slots: wrong, revisions }), { status: 400 })
  assert.deepEqual(inventory(db), before)
  change(db, 'Russ', 'featured', { slots, revisions })
  assert.deepEqual(
    inventory(db)
      .filter((p) => p.slot)
      .sort((x, y) => x.slot - y.slot)
      .map((p) => p.id),
    slots,
  )
  assert.throws(() => change(db, 'Danny', 'featured', { slots, revisions }), { status: 409 })
})
test('an existing office database gets private loop links without changing deals or losing them on restart', (t) => {
  const dir = mkdtempSync(tmpdir() + '/rr-loop-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = dir + '/clients.sqlite'
  const original = clients(path)
  receive(original, incoming({ intent: 'Seller' }))
  const before = read(original)
  original.exec('DROP TABLE deal_loops') // The original v1 layout, in a temporary test database.
  original.close()
  const migrated = clients(path)
  assert.deepEqual(read(migrated), before)
  const loopUrl = 'https://www.dotloop.com/my/loop/12345'
  deal(migrated, { loopUrl })
  migrated.close()
  const reopened = clients(path)
  assert.equal(deskData(reopened, 'Russ').deals[0].loopUrl, loopUrl)
  assert.equal(read(reopened).deals[0].loopUrl, null)
  assert.deepEqual(reopened.prepare('PRAGMA foreign_key_check').all(), [])
  reopened.close()
})
test('SQLite online backup restores only the real client records to a separate file', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/rr-crm-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const db = clients(dir + '/clients.sqlite')
  receive(db, incoming())
  await backup(db, dir + '/copy.sqlite')
  db.close()
  const restored = clients(dir + '/copy.sqlite')
  assert.equal(read(restored).people.length, 1)
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  restored.close()
})

function subscription() {
  const curve = createECDH('prime256v1')
  return {
    endpoint: 'https://web.push.apple.com/QAFixture',
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: curve.generateKeys().toString('base64url') },
  }
}
test('alerts are opt-in per device. Only dedicated provider endpoints are allowed', async (t) => {
  const db = fixture(t)
  for (const url of [
    'http://fcm.googleapis.com/abc',
    'https://web.push.apple.com.evil.test/fixture',
    'https://127.0.0.1/',
    'https://fcm.googleapis.com:8080/abc',
    'https://user@fcm.googleapis.com/abc',
  ])
    assert.equal(validPush(url), false)
  const push = subscription()
  assert.throws(() => save(db, 'push', { ...push, endpoint: 'https://example.invalid/foo' }), { status: 400 })
  save(db, 'push', push)
  assert.equal(deskData(db, 'Russ').alerts.devices.length, 1)
  assert.equal(read(db).alerts.devices.length, 0)
  receive(db, incoming())
  const messages = []
  const service = transport(
    {},
    { publicKey: 'fixture' },
    () => {
      throw Error('Email unavailable')
    },
    async (_sub, body) => {
      messages.push(body)
    },
  )
  heartbeat(db, service)
  assert.equal(read(db).alerts.worker, true)
  assert.equal(deskData(db, 'Russ').alerts.emailReady, false)
  while (await work(db, service)) {}
  assert.deepEqual(
    db
      .prepare('SELECT state FROM outbox ORDER BY id')
      .all()
      .map((x) => x.state),
    ['accepted', 'unconfigured'],
  )
  assert.equal(messages.length, 1)
  assert.doesNotMatch(messages[0], /Test Contact|example.invalid|555|nixa|Please review/)
  save(db, 'push', { endpoint: push.endpoint, remove: true })
  assert.equal(deskData(db, 'Russ').alerts.devices.length, 0)
  save(db, 'email', { on: false })
  receive(db, incoming())
  assert.equal(db.prepare("SELECT count(*) n FROM outbox WHERE state='waiting'").get().n, 0)
})
test('retryable push failure, expired endpoints and provider outages do not erase the inquiry', async (t) => {
  const db = fixture(t),
    push = subscription()
  save(db, 'push', push)
  save(db, 'email', { on: false })
  receive(db, incoming())
  const now = Date.now()
  await work(
    db,
    {
      send: async () => {
        throw Error('Network failure')
      },
    },
    now,
  )
  assert.equal(await work(db, { send: async () => 'accepted' }, now + 1000), false)
  const expired = transport({}, {}, null, async () => {
    throw { statusCode: 410 }
  })
  assert.equal(await work(db, expired, now + 31000), true)
  assert.equal(deskData(db, 'Russ').alerts.devices.length, 0)
  assert.equal(read(db).people.length, 1)
  assert.equal(read(db).events.length, 1)
})
test('Cloudflare sender handles accepted, suppressed and failed sends without disclosing inquiry details', async (t) => {
  const db = fixture(t)
  const to = 'office-test@example.invalid'
  const env = { CF_EMAIL_ACCOUNT: 'a'.repeat(32), CF_EMAIL_TOKEN: 'fixture', RUSS_ALERT_EMAIL: to }
  let calls = 0
  const service = transport(env, { publicKey: 'fixture' }, async (url, opts) => {
    assert.equal(
      url,
      'https://api.cloudflare.com/client/v4/accounts/' + env.CF_EMAIL_ACCOUNT + '/email/sending/send',
    )
    assert.equal(opts.headers.Authorization, 'Bearer fixture')
    const mail = JSON.parse(opts.body)
    assert.equal(mail.to, to)
    assert.doesNotMatch(mail.text + mail.subject, /Test Contact|inbox@|555|nixa|Please review/)
    assert.match(mail.text, /https:\/\/russrealty417.com\/admin/)
    calls++
    return Response.json({
      success: true,
      result: calls === 1 ? { queued: [to] } : { suppressed_recipients: [to] },
    })
  })
  heartbeat(db, service)
  assert.equal(deskData(db, 'Russ').alerts.emailReady, true)
  assert.equal(read(db).alerts.emailReady, false)
  receive(db, incoming())
  receive(db, incoming())
  while (await work(db, service)) {}
  assert.equal(calls, 2)
  assert.equal(deskData(db, 'Russ').alerts.failed, 1)
  assert.equal(read(db).events.length, 2)
  assert.equal(db.prepare("SELECT count(*) n FROM outbox WHERE state='accepted'").get().n, 1)
})

test('rescheduled tasks reject stale completion and canceled appointments leave the calendar and count', (t) => {
  const db = fixture(t)
  receive(db, incoming())
  const profile = read(db).people[0]
  save(db, 'activity', { kind: 'Appointment', person: profile.id, body: 'Tour', due: today + 'T10:15' })
  const task = read(db).events[0]
  const later = today + 'T14:30'
  save(db, 'reschedule', { id: task.id, original: task.due, due: later })
  assert.equal(agenda(peopleView(read(db)), today).meetings[0].item.due, later)
  assert.throws(() => save(db, 'complete', { id: task.id, original: task.due }), { status: 409 })
  assert.throws(() => save(db, 'forget', profile), { status: 409 })
  save(db, 'cancel', { id: task.id, original: later })
  assert.equal(agenda(peopleView(read(db)), today).meetings.length, 0)
  assert.equal(summarize(read(db), today, today).appointments.length, 0)
})
test('closed sides count twice in volume and only once for contact conversion', (t) => {
  const db = fixture(t)
  receive(db, incoming())
  for (const d of read(db).deals) save(db, 'deal', { ...d, ...closed, paid: today })
  const report = summarize(read(db), monthStart(today), today)
  assert.equal(report.closed.length, 2)
  assert.equal(report.contacts.length, 1)
  assert.equal(report.conversion, 100)
  assert.equal(report.volume, 75000000)
  assert.equal(report.received, 1700050)
})
