import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resetAccount } from '../scripts/reset-office.mjs'
import { openStore } from '../server/store.mjs'
import { officeServer } from '../server/office.mjs'
import { idxSite } from '../server/idx-site.mjs'
import { sample, fixture } from './fixtures/idx-site.mjs'
import { sync } from '../server/idx.mjs'

const origin = 'https://russrealty417.com'
const rpID = new URL(origin).hostname
const codes = { Danny: 'owner-fixture', Russ: 'staff-fixture' }
const hash = (data) => createHash('sha256').update(data).digest()
const b64 = (data) => Buffer.from(data).toString('base64url')

// Disposable, local ES256 fixture. Exercise the actual WebAuthn verifier without a device.
function device() {
  const id = randomBytes(32)
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const { x, y } = publicKey.export({ format: 'jwk' })
  const cose = isoCBOR.encode(
    new Map([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(x, 'base64url')],
      [-3, Buffer.from(y, 'base64url')],
    ]),
  )
  const identity = { id: b64(id), rawId: b64(id), type: 'public-key', clientExtensionResults: {} }
  let userHandle
  let count = 0
  function packet(type, challenge, overrides) {
    const client = Buffer.from(JSON.stringify({ type, challenge, origin, ...overrides }))
    const counter = Buffer.alloc(4)
    if (type === 'webauthn.get') counter.writeUInt32BE(++count)
    const flags = (type === 'webauthn.create' ? 64 : 0) | (overrides.uv === false ? 1 : 5)
    const data = Buffer.concat([hash(overrides.rp || rpID), Buffer.from([flags]), counter])
    return { client, data }
  }
  return {
    register(options, overrides = {}) {
      userHandle = options.user.id
      const { client, data } = packet('webauthn.create', options.challenge, overrides)
      const auth = Buffer.concat([data, Buffer.alloc(16), Buffer.from([0, id.length]), id, cose])
      const object = new Map([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', auth],
      ])
      return {
        ...identity,
        response: { clientDataJSON: b64(client), attestationObject: b64(isoCBOR.encode(object)) },
      }
    },
    assert(options, overrides = {}) {
      const { client, data } = packet('webauthn.get', options.challenge, overrides)
      const signature = sign('sha256', Buffer.concat([data, hash(client)]), privateKey)
      return {
        ...identity,
        response: {
          clientDataJSON: b64(client),
          authenticatorData: b64(data),
          signature: b64(signature),
          userHandle,
        },
      }
    },
  }
}
async function setup(t, path = ':memory:', idxFile) {
  const db = openStore(path)
  const servers = []
  let base
  async function start(activeCodes = codes) {
    servers.at(-1)?.close()
    const server = officeServer(
      db,
      origin,
      activeCodes,
      undefined,
      undefined,
      undefined,
      undefined,
      idxSite(idxFile),
    )
    servers.push(server)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = 'http://127.0.0.1:' + server.address().port + '/api/office'
  }
  await start()
  t.after(() => {
    servers.at(-1).close()
    db.close()
  })
  let serial = 0
  function browser() {
    const cookies = new Map()
    const ip = 'fixture-' + ++serial
    async function post(action, data = {}, expected = 200, from = origin) {
      const response = await fetch(base + '/' + action, {
        method: 'POST',
        headers: {
          Origin: from,
          'X-Russ-Office': '1',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
          Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
        },
        body: JSON.stringify(data),
      })
      const result = await response.json()
      assert.ok(
        [expected].flat().includes(response.status),
        action + ' ' + response.status + ' ' + (result.error || ''),
      )
      assert.match(response.headers.get('cache-control'), /no-store/)
      for (const header of response.headers.getSetCookie()) {
        for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/'])
          assert.ok(header.includes(flag))
        const [name, value] = header.split(';')[0].split('=')
        assert.match(name, /^__Host-russ/)
        if (value) cookies.set(name, value)
        else cookies.delete(name)
      }
      return result
    }
    return {
      post,
      cookies,
      async get(path = '', expected = 200) {
        const response = await fetch(base + path, {
          headers: { Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; ') },
        })
        assert.equal(response.status, expected)
        return response.json()
      },
      async enroll(actor) {
        const key = device()
        if (actor) await post('setup', { code: codes[actor] })
        const options = await post('passkey/register-options')
        assert.equal(options.rp.id, rpID)
        assert.equal(options.authenticatorSelection.userVerification, 'required')
        assert.equal(options.authenticatorSelection.residentKey, 'required')
        const response = await post('passkey/register', key.register(options))
        if (actor) assert.equal(response.signedIn, false)
        return key
      },
      async login(key, expected = 200) {
        const challenge = await post('passkey/login-options')
        assert.equal(challenge.userVerification, 'required')
        assert.equal(challenge.rpId, rpID)
        assert.equal(challenge.allowCredentials?.length || 0, 0)
        return post('passkey/login', key.assert(challenge), expected)
      },
    }
  }
  return { browser, start, db, endpoint: base }
}
test('featured preferences are office-only, reject conflicting edits and never alter search or MLS facts', async (t) => {
  const russ = (n) => ({
    ...sample(n),
    ListAgentFullName: 'Ruslan Prisyazhnyuk',
    ListOfficeName: 'The Agency Real Estate',
  })
  const f = await fixture([russ(0), russ(1), russ(5), sample(2)])
  t.after(f.close)
  const { browser, endpoint, db } = await setup(t, undefined, f.file)
  const staff = browser()
  const path = 'idx-featured'
  const publicGet = async (route = 'featured') => {
    const res = await fetch(endpoint.replace('/office', '/idx/') + route, {
      headers: { 'X-Russ-Search': '1' },
    })
    assert.equal(res.status, 200)
    return res.json()
  }
  await staff.get('/' + path, 401)
  await staff.post(path, {}, 401)
  await staff.login(await staff.enroll('Russ'))
  const original = await staff.get('/' + path)
  const ids = (data) => data.items.map((h) => h.id)
  const [a, b, c] = ids(original)
  assert.equal(original.items.length, 3)
  const other = ids(await publicGet('search')).find((id) => !ids(original).includes(id))
  assert.ok(other)
  const edit = { revision: 0, order: [c, a, b], hidden: [a] }
  await staff.post(path, edit, 403, 'https://example.invalid')
  await staff.post(path, { ...edit, price: 1 }, 400)
  await staff.post(path, { ...edit, order: [a, a, b] }, 400)
  await staff.post(path, { ...edit, order: [c, other, b] }, 409)
  await staff.post(path, { ...edit, hidden: [other] }, 400)
  const saved = await staff.post(path, edit)
  assert.equal(saved.revision, 1)
  assert.deepEqual(ids(saved), edit.order)
  await staff.post(path, edit, 409)
  const visible = await publicGet()
  assert.deepEqual(ids(visible), [c, b])
  assert.ok(!('hidden' in visible || 'revision' in visible))
  assert.deepEqual((await staff.get('/' + path)).hidden, [a])
  assert.equal((await publicGet('search')).items.length, 4)
  assert.equal((await publicGet('listing/' + a)).item.price, russ(0).ListPrice)
  const prefs = db.prepare('SELECT preferences FROM idx_featured').get().preferences
  assert.deepEqual(JSON.parse(prefs), { order: edit.order, hidden: [a] })
  await staff.post(path, { ...edit, revision: 1, hidden: [a, b, c] })
  assert.deepEqual(ids(await publicGet()), [])
  await staff.post(path, { ...edit, revision: 2, hidden: [] })
  const changes = [{ ...russ(5), MlgCanView: false }, { ...russ(0), ListPrice: 240000 }, russ(8)]
  await sync(
    f.db,
    async () => ({
      value: changes.map((item, i) => ({
        ...item,
        ModificationTimestamp: new Date(Date.UTC(2025, 2, 1) + i * 1000).toISOString(),
      })),
    }),
    { queuePhotos: true },
  )
  const updated = await publicGet()
  assert.deepEqual(ids(updated).slice(0, 2), [a, b])
  assert.equal(updated.items[0].price, 240000)
  assert.equal(updated.items.length, 3)
  assert.ok(!ids(updated).includes(c))
  await staff.post(path, { ...edit, revision: 3 }, 409)
  f.db.exec("UPDATE replication SET state='reseed'")
  await staff.get('/' + path, 503)
  await staff.post(path, { ...edit, revision: 3 }, 503)
  assert.equal(db.prepare('SELECT revision FROM idx_featured').get().revision, 3)
})

test('testimonial writes require the office session and origin, public reads omit drafts and approval details', async (t) => {
  const { browser, endpoint } = await setup(t)
  const guest = browser()
  const russ = browser()
  const read = async () => {
    const response = await fetch(new URL('/api/testimonials', endpoint))
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    return response.json()
  }
  const quote = { quote: 'Test fixture', byline: 'Fixture', role: 'Seller', city: 'Nixa' }
  const draft = { ...quote, publish: false }
  assert.deepEqual(await read(), { quotes: [], examples: false })
  await guest.post('crm/testimonial', draft, 401)
  await russ.login(await russ.enroll('Russ'))
  await russ.post('crm/testimonial', draft, 403, 'https://example.invalid')
  const {
    testimonials: [row],
  } = await russ.post('crm/testimonial', draft)
  assert.deepEqual(await read(), { quotes: [], examples: false })
  await russ.post('crm/testimonial', { ...row, publish: true }, 400)
  const {
    testimonials: [live],
  } = await russ.post('crm/testimonial', { ...row, publish: true, approved: true })
  assert.deepEqual(await read(), { quotes: [quote], examples: false })
  for (const route of ['hide-testimonial', 'remove-testimonial', 'move-testimonial'])
    await guest.post('crm/' + route, live, 401)
  const edit = {
    id: live.id,
    revision: live.revision,
    byline: 'Test B.',
    quote: 'Edited review',
    publish: true,
    approved: true,
  }
  await guest.post('crm/testimonial', edit, 401)
  await russ.post('crm/testimonial', edit, 403, 'https://example.invalid')
  const {
    testimonials: [updated],
  } = await russ.post('crm/testimonial', edit)
  assert.deepEqual(await read(), {
    quotes: [{ ...quote, quote: edit.quote, byline: edit.byline }],
    examples: false,
  })
  await russ.post('crm/testimonial', edit, 409)
  await russ.post('crm/hide-testimonial', updated)
  assert.deepEqual(await read(), { quotes: [], examples: false })
})
test('only the signed-in owner sees their dotloop link on a shared deal', async (t) => {
  const { browser } = await setup(t)
  const russ = browser()
  const danny = browser()
  const guest = browser()
  await russ.login(await russ.enroll('Russ'))
  await danny.login(await danny.enroll('Danny'))
  const { deals } = await russ.post('crm/person', {
    name: 'Local fixture',
    phone: '4175550101',
    intent: 'Seller',
    source: 'Phone',
  })
  const loopUrl = 'https://www.dotloop.com/m/loop?viewId=12345'
  const payload = { ...deals[0], loopUrl, actor: 'Danny' }
  await guest.post('crm/deal', payload, 401)
  await russ.post('crm/deal', payload, 403, 'https://example.invalid')
  const updated = await russ.post('crm/deal', payload)
  assert.equal(updated.deals[0].loopUrl, loopUrl)
  assert.equal((await russ.get()).deals[0].loopUrl, loopUrl)
  assert.ok(!JSON.stringify(await danny.get()).includes('dotloop.com'))
  assert.ok(!JSON.stringify(await guest.get('/session')).includes('dotloop.com'))
  await guest.get('', 401)
})
test('a code is consumed immediately, even before registration, and setup resumes only in its browser', async (t) => {
  const { browser, start, db } = await setup(t)
  const russ = browser(),
    other = browser(),
    admin = browser()
  await other.post('setup', { code: codes.Russ }, 403, 'https://russ.chillyx.com')
  await other.post('login', { code: codes.Russ }, 401)
  await other.post('pair/request', {}, 401)
  const pending = await russ.post('setup', { code: ' ' + codes.Russ + ' ', actor: 'Danny' })
  assert.deepEqual(Object.keys(pending).sort(), ['actor', 'until'])
  assert.equal(pending.actor, 'Russ')
  assert.ok(pending.until > Date.now())
  await other.post('setup', { code: codes.Russ }, 401)
  await russ.post('setup', { code: codes.Russ }, 401)
  await russ.get('', 401)
  await russ.post('sample', {}, 401)
  await russ.post('passkey/remove', { number: 1 }, 401)
  await other.post('passkey/register-options', {}, 401)
  assert.deepEqual(await other.get('/session'), { signedIn: false })
  await russ.post('passkey/register-options') // Canceled native prompt
  await start()
  assert.deepEqual(await russ.get('/session'), { signedIn: false, setup: pending })
  await other.post('setup', { code: codes.Russ }, 401)
  const rk = await russ.enroll()
  assert.ok(!russ.cookies.has('__Host-russ'))
  await russ.get('', 401)
  await russ.post('setup', { code: codes.Russ }, 401)
  const dk = await admin.enroll('Danny')
  const state = await admin.login(dk)
  assert.equal(state.canReview, true)
  assert.equal((await admin.get()).actor, 'Danny')
  const office = await russ.login(rk)
  assert.equal(office.actor, 'Russ')
  assert.equal(office.canReview, false)
  assert.equal(office.security.keys.length, 1)
  assert.equal(office.security.keys[0].current, true)
  assert.equal(office.security.russSetup, undefined)
  for (const field of ['publicKey', 'userHandle', 'counter', codes.Russ])
    assert.ok(!JSON.stringify(office).includes(field))
  await russ.post('check', { item: 'fees', checked: true }, 403)
  await russ.post('passkey/remove', { number: state.security.keys[0].number }, 404)
  assert.equal(db.prepare('SELECT count(*) AS n FROM office_keys').get().n, 2)
  assert.equal(db.prepare('SELECT count(*) AS n FROM office_setup').get().n, 0)
  await start()
  assert.equal((await admin.login(dk)).actor, 'Danny')
  assert.equal((await russ.login(rk)).actor, 'Russ')
  await other.post('setup', { code: codes.Danny }, 401)
  await other.post('setup', { code: codes.Russ }, 401)
})

test('simultaneous redemptions grant exactly one setup and first registration closes every remaining challenge', async (t) => {
  const { browser } = await setup(t)
  const devices = Array.from({ length: 5 }, () => browser())
  await Promise.all(devices.map((b) => b.post('setup', { code: codes.Russ }, [200, 401])))
  const winners = devices.filter((b) => b.cookies.has('__Host-russ'))
  assert.equal(winners.length, 1)
  const first = winners[0],
    otherTab = browser()
  otherTab.cookies.set('__Host-russ', first.cookies.get('__Host-russ'))
  const oldResponse = device().register(await otherTab.post('passkey/register-options'))
  const key = await first.enroll()
  await otherTab.post('passkey/register', oldResponse, 401)
  await otherTab.get('', 401)
  assert.equal((await first.login(key)).security.keys.length, 1)
})
test('old sessions, wrong origin, wrong relying party, missing verification, replay and tampering are rejected', async (t) => {
  const { browser } = await setup(t)
  const owner = browser()
  await owner.post('setup', { code: codes.Danny })
  for (const fail of [{ uv: false }, { origin: 'https://www.russrealty417.com' }, { rp: 'example.org' }]) {
    const options = await owner.post('passkey/register-options')
    await owner.post('passkey/register', device().register(options, fail), 401)
  }
  const key = await owner.enroll()
  const login = browser()
  for (const fail of [
    { uv: false },
    { origin: 'https://other.example' },
    { rp: 'russ.chillyx.com' },
    { challenge: 'wrong' },
  ]) {
    const options = await login.post('passkey/login-options')
    await login.post('passkey/login', key.assert(options, fail), 401)
  }
  for (const field of ['signature', 'userHandle']) {
    const response = key.assert(await login.post('passkey/login-options'))
    response.response[field] = b64(randomBytes(64))
    await login.post('passkey/login', response, 401)
  }
  const proof = key.assert(await login.post('passkey/login-options'))
  await browser().post('passkey/login', proof, 410)
  const snapshot = new Map(login.cookies)
  await login.post('passkey/login', proof)
  const replay = browser()
  for (const [name, value] of snapshot) replay.cookies.set(name, value)
  await replay.post('passkey/login', proof, 410)
  await login.post('logout')
  await login.post('passkey/register-options', {}, 401)
})

test('an expired code or setup window cannot be restored by a restart or a pending prompt', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { browser, start } = await setup(t)
  const phone = browser()
  await phone.post('setup', { code: codes.Russ })
  t.mock.timers.tick(9 * 60000)
  const last = device().register(await phone.post('passkey/register-options'))
  t.mock.timers.tick(60001)
  await phone.post('passkey/register', last, 401)
  assert.deepEqual(await phone.get('/session'), { signedIn: false })
  await start()
  await phone.post('setup', { code: codes.Russ }, 401)
  await phone.post('passkey/register-options', {}, 401)
  t.mock.timers.tick(7 * 24 * 3600000)
  await start()
  await phone.post('setup', { code: codes.Danny }, 401)
})
test('changing account keys needs a recent sign-in and challenges cannot outlive a session', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { browser } = await setup(t)
  const admin = browser()
  const key = await admin.enroll('Danny')
  const oldProof = key.assert(await admin.post('passkey/login-options'))
  t.mock.timers.tick(120001)
  await admin.post('passkey/login', oldProof, 410)
  await admin.login(key)
  const result = device().register(await admin.post('passkey/register-options'))
  await admin.post('logout')
  await admin.post('passkey/register', result, 410)
  await admin.login(key)
  t.mock.timers.tick(300001)
  await admin.post('passkey/register-options', {}, 403)
  t.mock.timers.tick(3600001)
  await admin.get('', 401)
})
test('removing an alternate passkey ends its sessions and never unlocks old codes', async (t) => {
  const { browser } = await setup(t)
  const primary = browser(),
    spare = browser()
  const key = await primary.enroll('Russ')
  const { security } = await primary.login(key)
  const backup = await primary.enroll()
  const other = await spare.login(backup)
  const originalNumber = security.keys[0].number
  const spareNumber = other.security.keys.find((k) => k.current).number
  await primary.post('passkey/remove', { number: originalNumber }, 403)
  const state = await primary.post('passkey/remove', { number: spareNumber })
  assert.equal(state.security.keys.length, 1)
  await spare.post('sample', {}, 401)
  await spare.login(backup, 401)
  await spare.post('setup', { code: codes.Russ }, 401)
  assert.equal((await primary.login(key)).actor, 'Russ')
})
test('registration belongs to its specific session and rejects other sessions, blind requests and repeated client attempts', async (t) => {
  const { browser } = await setup(t)
  const a = browser(),
    b = browser(),
    other = browser()
  await a.post('setup', { code: codes.Danny })
  await b.post('setup', { code: codes.Russ })
  const response = device().register(await a.post('passkey/register-options'))
  b.cookies.set('__Host-russ-challenge', a.cookies.get('__Host-russ-challenge'))
  await b.post('passkey/register', response, 410)
  await a.post('passkey/register', response, 410)
  await other.post('passkey/login-options', {}, 403, 'https://example.org')
  for (let i = 0; i < 12; i++) await other.post('passkey/login-options')
  await other.post('passkey/login-options', {}, 429)
})

test('offline recovery rotates only the selected bootstrap code and revokes its old passkeys', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/rr-reset-')
  mkdirSync(dir + '/private', { mode: 0o700 })
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { browser, db, start } = await setup(t, dir + '/private/office.sqlite')
  const admin = browser(),
    russ = browser()
  const k = await admin.enroll('Danny')
  const r = await russ.enroll('Russ')
  assert.throws(() => resetAccount(dir, 'Other'))
  const access = dir + '/private/russ-access.txt'
  resetAccount(dir, 'Russ')
  const first = readFileSync(access, 'utf8')
  assert.match(first, /^[A-Za-z0-9_-]{32}\n$/)
  assert.equal(statSync(access).mode & 0o777, 0o600)
  resetAccount(dir, 'Russ')
  assert.notEqual(readFileSync(access, 'utf8'), first)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM office_keys').get().n, 1)
  await russ.login(r, 401)
  const replacement = readFileSync(access, 'utf8').trim()
  await start({ ...codes, Russ: replacement })
  await russ.post('setup', { code: codes.Russ }, 401)
  await russ.post('setup', { code: first }, 401)
  assert.equal((await russ.post('setup', { code: replacement })).actor, 'Russ')
  await browser().post('setup', { code: replacement }, 401)
  assert.equal((await admin.login(k)).actor, 'Danny')
})

test('a website POST reaches both authenticated staff accounts. Public requests never receive private deals, contacts or uploaded files', async (t) => {
  const { browser, endpoint } = await setup(t)
  const russ = browser(),
    admin = browser(),
    guest = browser()
  const url = endpoint.slice(0, -'/office'.length)
  const payload = {
    name: 'Local Test',
    email: 'test@example.invalid',
    topic: 'Buying',
    intent: 'Buyer',
    message: 'Question for the agent',
    consent: 'contact-v1',
    requestId: crypto.randomUUID(),
    sharePlan: false,
    shareNumbers: false,
  }
  const submit = (data, from = origin, marker = '1') =>
    fetch(url + '/inquiries', {
      method: 'POST',
      headers: {
        Origin: from,
        'X-Russ-Inquiry': marker,
        'Content-Type': 'application/json',
        'CF-Connecting-IP': crypto.randomUUID(),
      },
      body: JSON.stringify(data),
    })
  assert.equal((await submit(payload, 'https://example.invalid')).status, 403)
  assert.equal((await submit(payload, origin, '')).status, 403)
  assert.equal((await submit({ ...payload, message: 'X'.repeat(8200) })).status, 413)
  await guest.get('', 401)
  await guest.post('crm/person', payload, 401)
  const results = await Promise.all([submit(payload), submit(payload)])
  for (const r of results) {
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { received: true })
  }
  const staff = await russ.login(await russ.enroll('Russ'))
  const owner = await admin.login(await admin.enroll('Danny'))
  assert.equal(staff.people.length, 1)
  assert.deepEqual(owner.people, staff.people)
  assert.equal(staff.events.length, 1)
  assert.equal(staff.inquiries.length, 0)
  assert.deepEqual(await guest.get('/session'), { signedIn: false })
  const deal = owner.deals[0]
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' })
  await admin.post('crm/deal', {
    ...deal,
    stage: 'Closed',
    value: 20000000,
    gross: 200000,
    closeDate: today,
    paid: today,
  })
  assert.equal((await russ.get()).deals[0].stage, 'Closed')
  const jpeg = (await import('jpeg-js')).default
  const image = jpeg.encode({
    data: Buffer.alloc(16 * 16 * 4, 180),
    width: 16,
    height: 16,
    comments: ['Private fixture'],
  }).data
  const sendFile = (bytes, browserSession) =>
    fetch(endpoint + '/photo', {
      method: 'POST',
      headers: {
        Origin: origin,
        'X-Russ-Office': '1',
        'Content-Type': 'image/jpeg',
        Cookie: [...browserSession.cookies].map(([k, v]) => k + '=' + v).join('; '),
      },
      body: bytes,
    })
  assert.equal((await sendFile(image, guest)).status, 401)
  assert.equal((await sendFile(Buffer.from('<svg></svg>'), russ)).status, 400)
  const uploaded = await sendFile(image, russ)
  assert.equal(uploaded.status, 200)
  const { photo } = await uploaded.json()
  const photoUrl = url + '/portfolio/photo/' + photo
  assert.equal((await fetch(photoUrl)).status, 404)
  const story = {
    deal: deal.id,
    city: 'Nixa',
    title: 'Only approved content',
    kind: 'Home',
    description: 'Sold story',
    photo,
    published: true,
  }
  await admin.post('crm/story', story, 400)
  const result = await admin.post('crm/story', { ...story, approved: true })
  const publicList = await fetch(url + '/portfolio')
  assert.deepEqual(await publicList.json(), [
    { title: story.title, city: 'Nixa', kind: 'Home', description: 'Sold story', photo, side: 'Buyer' },
  ])
  const served = await fetch(photoUrl)
  assert.equal(served.headers.get('content-type'), 'image/jpeg')
  assert.match(served.headers.get('cache-control'), /no-store/)
  const file = Buffer.from(await served.arrayBuffer())
  assert.equal(file.includes('Private fixture'), false)
  assert.equal(jpeg.decode(file).width, 16)
  await russ.post('crm/story', { ...result.stories[0], published: false })
  assert.equal((await fetch(photoUrl)).status, 404)
  assert.deepEqual(await (await fetch(url + '/portfolio')).json(), [])
  await guest.get('/photo/' + photo, 401)
})

test('map records, aerials and saved sites require a valid office session', async (t) => {
  const { browser, endpoint } = await setup(t)
  const guest = browser(),
    russ = browser(),
    danny = browser()
  await guest.get('/scout', 401)
  await guest.get('/scout/city-2024.jpg', 401)
  await guest.post('scout/review', {}, 401)
  const site = {
    title: 'Test location',
    street: 'turtle',
    x: 280,
    y: 520,
    person: null,
    due: '2026-12-16',
    done: false,
    step: 'Check zoning',
    notes: 'Office only',
  }
  await guest.post('crm/site', site, 401)
  await russ.login(await russ.enroll('Russ'))
  const atlas = await russ.get('/scout')
  assert.equal(atlas.streets.length, 28)
  assert.equal(atlas.research.land.length, 142)
  assert.equal(atlas.research.work.length, 14)
  await russ.post('scout/review', {}, 403, 'https://other.invalid')
  await russ.post('scout/review', {}, 415)
  await russ.get('/scout/not-an-area-2024.jpg', 404)
  await russ.get('/scout/turtle-2024.jpg?x=1', 404)
  const response = await fetch(endpoint + '/scout/turtle-2024.jpg', {
    headers: { Cookie: [...russ.cookies].map(([k, v]) => k + '=' + v).join('; ') },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.match(response.headers.get('cache-control'), /private, no-store/)
  assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
  assert.equal(new Uint8Array(await response.arrayBuffer())[0], 255)
  await russ.post('crm/site', site, 403, 'https://other.invalid')
  const { sites } = await russ.post('crm/site', site)
  const state = await danny.login(await danny.enroll('Danny'))
  assert.equal(state.sites.length, 1)
  assert.equal(state.people.length, 0)
  assert.equal(state.sites[0].notes, 'Office only')
  await danny.post('crm/site', { ...sites[0], done: true })
  await russ.post('crm/site', sites[0], 409)
  for (const path of ['/api/preview', '/api/portfolio', '/api/testimonials', '/api/office/session']) {
    const r = await fetch(new URL(path, endpoint))
    assert.equal(r.status, 200)
    assert.doesNotMatch(
      await r.text(),
      /Office only|Test location|Turtle Rock|Riverton Park Phase 2|RALT26-0001/,
    )
  }
  await russ.post('logout')
  await russ.get('/scout', 401)
  await russ.get('/scout/turtle-2020.jpg', 401)
})

test('Partners requires a passkey, keeps drafts per writer and cannot send through the alert channel', async (t) => {
  const { browser } = await setup(t)
  const danny = browser(),
    russ = browser()
  const action = 'partners/add'
  const entry = { name: 'Fixture office', email: 'example@example.invalid', guide: 'buy-and-sell' }
  await danny.post(action, entry, 401)
  await danny.get('/partners/1', 401)
  await danny.post('partners/send', { id: 1 }, 401)
  const key = await danny.enroll('Danny')
  await danny.login(key)
  await danny.post(action, entry, 403, 'https://other.invalid')
  const created = await danny.post(action, entry)
  assert.equal(created.partnerMailbox.enabled, false)
  assert.equal(created.people.length, 0)
  const first = created.partners[0]
  const draft = await danny.post('partners/draft', {
    id: first.id,
    revision: first.revision,
    subject: 'For review',
    body: 'Draft body',
  })
  const current = { id: first.id, revision: draft.partners[0].revision }
  assert.equal((await danny.get('/partners/' + first.id)).draft.body, 'Draft body')
  await danny.post('partners/review', current, 409)
  await danny.post('partners/send', { ...current, token: 'no-review' }, 409)
  await danny.post('partners/authorize', { code: 'invalid', state: 'invalid' }, 409)
  await russ.login(await russ.enroll('Russ'))
  const other = await russ.get('/partners/' + first.id)
  assert.equal(other.draft, null)
  assert.ok(!JSON.stringify(await russ.get()).includes('Draft body'))
  assert.equal((await russ.get()).partners[0].sent, 0)
})

test('Calendar dates stay behind passkeys, with no live Google connection or calendar data on the public routes', async (t) => {
  const { browser } = await setup(t)
  const staff = browser(),
    other = browser()
  const entry = {
    title: 'Private renewal',
    kind: 'Subscription',
    day: '2027-02-01',
    time: '',
    duration: 0,
    repeat: 'Monthly',
    until: '',
    reminder: 900,
    notes: 'private',
    location: '',
    amount: 5000,
    person: null,
    partner: null,
  }
  await staff.post('calendar/add', entry, 401)
  await staff.post('calendar/connect', {}, 401)
  await staff.post('calendar/sync', {}, 401)
  const key = await staff.enroll('Danny')
  await staff.login(key)
  await staff.post('calendar/add', entry, 403, 'https://other.invalid')
  await staff.post('calendar/connect', {}, 409)
  const result = await staff.post('calendar/add', entry)
  assert.equal(result.calendarConnection.configured, false)
  assert.equal(result.schedule.entries.length, 1)
  assert.equal(result.spend.length, 0)
  const visitor = await other.get('/session')
  assert.equal('schedule' in visitor || 'calendarConnection' in visitor, false)
  await other.get('', 401)
  await other.login(await other.enroll('Russ'))
  assert.equal((await other.get()).schedule.entries[0].title, entry.title)
  await staff.post('calendar/remove', result.schedule.entries[0])
  assert.equal((await other.get()).schedule.entries.length, 0)
})
