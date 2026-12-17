import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { openStore, change, overview, inventory } from '../server/store.mjs'
import { officeServer } from '../server/office.mjs'
import { approvedImport, gridStore, sync, currentListings, candidate } from '../server/idx.mjs'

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
test('office sessions require authentication, same-origin actions, and respect sign-out', async (t) => {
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
  assert.equal((await post('login', { code: 'fixture-only' }, '', 'https://russ.chillyx.com')).status, 403)
  assert.equal((await post('sample', {})).status, 401)
  const logged = await post('login', { code: 'fixture-only' })
  assert.equal(logged.status, 200)
  const set = logged.headers.get('set-cookie')
  for (const flag of ['Secure', 'HttpOnly', 'SameSite=Strict', 'Path=/']) assert.ok(set.includes(flag))
  const cookie = set.split(';')[0]
  assert.equal((await fetch(base, { headers: { cookie } })).status, 200)
  assert.equal((await post('check', { item: 'fees', checked: true }, cookie)).status, 403)
  assert.equal((await post('sample', {}, cookie, 'https://example.com')).status, 403)
  assert.equal((await post('logout', {}, cookie)).status, 200)
  assert.equal((await fetch(base, { headers: { cookie } })).status, 401)
  for (let i = 0; i < 7; i++) assert.equal((await post('login', { code: 'bad' })).status, 401)
  assert.equal((await post('login', { code: 'bad' })).status, 429)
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
