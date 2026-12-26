import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { openStore, change, overview, inventory } from '../server/store.mjs'
import { officeServer } from '../server/office.mjs'
import { saveFeatured, visibleFeatured } from '../server/idx-featured.mjs'
import { approvedImport, gridStore, sync, currentListings, candidate } from '../server/idx.mjs'

test('featured order survives an office upgrade and restart without retaining retired listing details', (t) => {
  const dir = mkdtempSync(tmpdir() + '/office-featured-')
  const path = dir + '/office.sqlite'
  let db = openStore(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  // Simulate the existing version-one office with no featured preferences.
  const original = inventory(db)
  db.exec('DROP TABLE idx_featured')
  db.close()
  db = openStore(path)
  const [a, b, c] = ['a', 'b', 'c'].map((letter) => ({ id: letter.repeat(24) }))
  const items = [a, b, c]
  assert.deepEqual(visibleFeatured(db, items), items)
  saveFeatured(db, 'Russ', items, { revision: 0, order: [c.id, a.id, b.id], hidden: [a.id] })
  db.close()
  db = openStore(path)
  assert.deepEqual(inventory(db), original)
  assert.deepEqual(visibleFeatured(db, items), [c, b])
  assert.deepEqual(visibleFeatured(db, [a, b]), [b])
  assert.deepEqual(visibleFeatured(db, []), [])
  // A failure writing office activity must also roll back the settings write.
  db.exec(
    "CREATE TRIGGER test_abort BEFORE INSERT ON activity BEGIN SELECT RAISE(ABORT, 'test failure'); END",
  )
  assert.throws(
    () => saveFeatured(db, 'Russ', items, { revision: 1, order: [a.id, b.id, c.id], hidden: [] }),
    /test failure/,
  )
  assert.deepEqual(visibleFeatured(db, items), [c, b])
})

test('office roles, separate fields, stale edits, rollback and persistence', () => {
  const path = mkdtempSync(tmpdir() + '/office-test-') + '/office.sqlite'
  let db = openStore(path)
  const practice = { topic: 'Showing', source: 'Preview', home: 'willow-bend' }
  assert.throws(() => change(db, 'Russ', 'check', { item: 'broker', checked: true }), { status: 403 })
  assert.throws(() => change(db, 'Russ', 'sample', { ...practice, phone: 'example' }), { status: 400 })
  const original = change(db, 'Danny', 'sample', practice).inquiries[0]
  assert.throws(() => change(db, 'Russ', 'inquiry', { ...original, followup: '2027-02-30' }), {
    status: 400,
  })
  change(db, 'Russ', 'inquiry', {
    ...original,
    stage: 'Contacted',
    note: 'Test follow-up',
    followup: '2027-03-01',
  })
  assert.throws(() => change(db, 'Danny', 'inquiry', original), { status: 409 })
  const [first, second, third, fourth] = inventory(db)
  change(db, 'Russ', 'property', { ...fourth, slot: 1 })
  assert.throws(() => change(db, 'Danny', 'property', first), { status: 409 })
  change(db, 'Russ', 'property', { ...second, slot: null, visible: false })
  change(db, 'Russ', 'property', { ...third, slot: null, visible: false })
  const remaining = inventory(db).find((row) => row.slot === 1)
  assert.throws(() => change(db, 'Russ', 'property', { ...remaining, slot: null, visible: false }))
  db.close()
  db = openStore(path)
  assert.equal(inventory(db).filter((h) => h.slot).length, 1)
  assert.equal(overview(db, 'Danny').inquiries[0].note, 'Test follow-up')
  assert.equal(overview(db, 'Danny').inquiries[0].stage, 'Contacted')
  db.close()
})
test('office setup is same-origin, rate limited and cannot open or edit the office', async (t) => {
  const db = openStore(':memory:')
  const server = officeServer(db, 'https://russrealty417.com', { Russ: 'fixture-only' })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    server.close()
    db.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/office'
  const post = (action, body, cookie = '', origin = 'https://russrealty417.com') =>
    fetch(base + '/' + action, {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'X-Russ-Office': '1', cookie },
      body: JSON.stringify(body),
    })
  assert.equal((await fetch(base)).status, 401)
  assert.equal((await fetch(base + '/idx-status')).status, 401)
  const protectedMap = await fetch(base + '/scout/counties')
  assert.equal(protectedMap.status, 401)
  assert.equal(protectedMap.headers.get('cache-control'), 'private, no-store')
  assert.equal((await post('setup', { code: 'fixture-only' }, '', 'https://russ.chillyx.com')).status, 403)
  assert.equal((await post('sample', {})).status, 401)
  const logged = await post('setup', { code: 'fixture-only' })
  assert.equal(logged.status, 200)
  const set = logged.headers.get('set-cookie')
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(set.includes(flag))
  const cookie = set.split(';')[0]
  const health = await fetch(base + '/idx-status', { headers: { cookie } })
  assert.equal(health.status, 401)
  assert.equal(health.headers.get('cache-control'), 'private, no-store')
  assert.ok(!(await health.text()).includes('remaining'))
  assert.equal((await fetch(base, { headers: { cookie } })).status, 401)
  const pending = await (await fetch(base + '/session', { headers: { cookie } })).json()
  assert.equal(pending.signedIn, false)
  assert.equal(pending.setup.actor, 'Russ')
  assert.equal((await post('check', { item: 'fees', checked: true }, cookie)).status, 401)
  assert.equal((await post('sample', {}, cookie, 'https://example.com')).status, 403)
  assert.equal((await post('logout', {}, cookie)).status, 200)
  assert.equal((await fetch(base, { headers: { cookie } })).status, 401)
  assert.deepEqual(await (await fetch(base + '/session', { headers: { cookie } })).json(), {
    signedIn: false,
  })
  for (let i = 0; i < 7; i++) assert.equal((await post('setup', { code: 'bad' })).status, 401)
  assert.equal((await post('setup', { code: 'bad' })).status, 429)
})
const fixture = {
  OriginatingSystemName: 'somo',
  ListingKey: 'test',
  ListingId: 'example',
  ListOfficeName: 'Sample office',
  ListOfficePhone: 'sample',
  City: 'Example',
  MlgCanView: true,
  MlgCanUse: ['IDX'],
  InternetEntireListingDisplayYN: true,
  InternetAddressDisplayYN: true,
  StandardStatus: 'Active',
  ListPrice: 200000,
  ModificationTimestamp: '2024-01-01T00:00:00Z',
  PrivateRemarks: 'excluded',
}
test('only eligible public fields pass the staging importer', async () => {
  await assert.rejects(approvedImport(null, {}))
  await assert.rejects(approvedImport(null, {}, { rebuild: true }))
  assert.equal(candidate(fixture).PrivateRemarks, undefined)
  for (const extra of [
    { MlgCanUse: ['VOW'] },
    { MlgCanView: false },
    { StandardStatus: 'Expired' },
    { StandardStatus: 'Withdrawn' },
    { InternetAddressDisplayYN: false },
    { InternetEntireListingDisplayYN: false },
    { ListOfficePhone: '' },
  ])
    assert.equal(candidate({ ...fixture, ...extra }), null)
})
test('incremental sync follows approved pages, removes opt-outs and fails closed', async () => {
  const db = gridStore(':memory:')
  const later = { ...fixture, ListingKey: 'second', ModificationTimestamp: '2024-02-01T00:00:00Z' }
  const first = await sync(db, async (url) =>
    url.searchParams.has('$skip')
      ? { value: [later] }
      : { value: [fixture], '@odata.nextLink': 'https://api.mlsgrid.com/v2/Property?$skip=1' },
  )
  assert.equal(first.pages, 2)
  assert.equal(currentListings(db).length, 2)
  await sync(db, async (url) => {
    assert.ok(!url.searchParams.get('$filter').includes('MlgCanView'))
    const selected = url.searchParams.get('$select').split(',')
    for (const field of ['MlgCanView', 'ListingKey', 'ModificationTimestamp', 'MlgCanUse'])
      assert.ok(selected.includes(field))
    assert.ok(!selected.includes('PrivateRemarks'))
    return {
      value: [
        { ...fixture, MlgCanView: false },
        { ...later, ListPrice: 300000 },
      ],
    }
  })
  assert.deepEqual(
    currentListings(db).map((l) => l.price),
    [300000],
  )
  const last = db.prepare('SELECT * FROM replication').get()
  assert.deepEqual(currentListings(db, last.completed + 12 * 3600000), [])
  await assert.rejects(
    sync(db, async () => ({
      value: [{ ...later, MlgCanView: false }],
      '@odata.nextLink': 'https://example.com/',
    })),
  )
  assert.equal(db.prepare('SELECT cursor FROM replication').get().cursor, last.cursor)
  assert.deepEqual(currentListings(db), [])
  await sync(db, async () => ({ value: [] }))
  assert.equal(currentListings(db).length, 1)
  await sync(db, async () => ({ value: [{ ...later, StandardStatus: 'Withdrawn' }] }))
  assert.deepEqual(currentListings(db), [])
  db.close()
})

test('at seven days even an explicit full import needs a different empty database', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, async () => ({ value: [fixture] }))
  db.prepare('UPDATE replication SET started=?').run(Date.now() - 7 * 86400000)
  const neverFetch = async () => assert.fail('Expired sync must stop before fetching')
  await assert.rejects(sync(db, neverFetch), /removal history/)
  assert.deepEqual(currentListings(db), [])
  await assert.rejects(sync(db, neverFetch, { rebuild: true }), /new, empty private database/)
  assert.equal(db.prepare('SELECT key FROM listings').get().key, 'test')
  assert.deepEqual(currentListings(db), [])
  await assert.rejects(sync(db, neverFetch), /removal history/)
  const clean = gridStore(':memory:')
  t.after(() => clean.close())
  const fresh = { ...fixture, ListingKey: 'new', ListingId: 'new' }
  await sync(clean, async (url) => {
    assert.match(url.searchParams.get('$filter'), /MlgCanView eq true/)
    assert.doesNotMatch(url.searchParams.get('$filter'), /ModificationTimestamp/)
    return { value: [fresh] }
  })
  assert.deepEqual(
    currentListings(clean).map((r) => r.number),
    ['new'],
  )
  assert.deepEqual(currentListings(db), [])
})

test('a checkpoint with no known start time stays private during migration', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/idx-upgrade-')
  const path = dir + '/stage.sqlite'
  const legacy = new DatabaseSync(path)
  legacy.exec('CREATE TABLE replication(id INTEGER PRIMARY KEY, cursor TEXT, completed INTEGER) STRICT')
  legacy.exec('CREATE TABLE listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT')
  legacy
    .prepare('INSERT INTO listings VALUES (?,?)')
    .run(fixture.ListingKey, JSON.stringify(candidate(fixture)))
  legacy.prepare('INSERT INTO replication VALUES (1,?,?)').run(fixture.ModificationTimestamp, Date.now())
  legacy.close()
  const db = gridStore(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(db.prepare('SELECT completed FROM replication').get().completed, null)
  assert.deepEqual(currentListings(db), [])
  await assert.rejects(
    sync(db, async () => ({ value: [] })),
    /removal history/,
  )
  db.exec('UPDATE replication SET cursor=NULL')
  await assert.rejects(
    sync(db, async () => ({ value: [fixture] }), { rebuild: true }),
    /removal history/,
  )
  assert.deepEqual(currentListings(db), [])
})
