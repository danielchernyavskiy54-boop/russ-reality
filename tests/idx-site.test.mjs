import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unlinkSync, writeFileSync } from 'node:fs'
import { sample, fixture } from './fixtures/idx-site.mjs'
import { sync } from '../server/idx.mjs'
import { mapHomes } from '../src/idxSearch.ts'

test('featured records use the exact primary agent and firm and the same visibility and photo gates as search', async (t) => {
  const russ = (n) => ({
    ...sample(n),
    ListAgentFullName: 'Ruslan Prisyazhnyuk',
    ListOfficeName: 'The Agency Real Estate',
  })
  const f = await fixture([
    russ(5),
    { ...russ(0), ListOfficeName: 'the agency real estate', ListAgentFullName: 'RUSLAN PRISYAZHNYUK' },
    { ...russ(1), ListAgentFullName: 'Ruslan Prisyazhnyuk Jr' },
    { ...russ(2), ListOfficeName: 'The Agency Real Estate West' },
    { ...russ(3), ListAgentFullName: '' },
    { ...russ(4), PropertyType: 'Residential Lease' },
    { ...russ(6), MlgCanView: false },
    { ...russ(7), InternetEntireListingDisplayYN: false },
    { ...russ(8), StandardStatus: 'Pending' },
    { ...russ(9), MlgCanUse: ['VOW'] },
  ])
  t.after(f.close)
  assert.equal((await fetch(f.base + '/api/idx/featured')).status, 403)
  assert.equal((await f.get('featured?staff=1')).status, 404)
  const response = await f.get('featured')
  assert.match(response.headers.get('cache-control'), /no-store/)
  const page = await response.json()
  assert.deepEqual(
    page.items.map((h) => h.number),
    ['10000', '10005'],
  )
  assert.doesNotMatch(JSON.stringify(page), /prisyazhnyuk|listingAgent|isRuss|DO-NOT-PUBLISH|media\.mlsgrid/i)
  const pic = page.items[0].photos[0]
  assert.equal((await fetch(f.base + pic)).status, 200)
  f.db.exec('DELETE FROM gallery')
  assert.deepEqual((await (await f.get('featured')).json()).items[0].photos, [])
  f.db.exec('UPDATE replication SET started=started-43200000')
  assert.equal((await f.get('featured')).status, 503)
  writeFileSync(f.file, JSON.stringify({ ...f.config, enabled: false }))
  assert.equal((await f.get('featured')).status, 503)
})

test('local suggestions include only public sale towns and ZIPs and respect withdrawal and shutdown', async (t) => {
  const rows = [
    sample(0),
    sample(4),
    { ...sample(1), City: 'Spring', PostalCode: '65808' },
    { ...sample(5), City: 'Springford', PostalCode: '65809', MlgCanView: false },
    { ...sample(6), City: 'Springs', PostalCode: '65810', PropertyType: 'Residential Lease' },
  ]
  const f = await fixture(rows, { photos: false })
  t.after(f.close)
  const choices = async (q) => (await (await f.get('locations?q=' + q)).json()).choices
  assert.deepEqual(await choices('spr'), [
    { value: 'Springfield', hint: 'City' },
    { value: 'Spring', hint: 'City' },
  ])
  assert.equal((await choices('spring'))[0].value, 'Spring')
  assert.deepEqual(await choices('658'), [
    { value: '65807', hint: 'Springfield' },
    { value: '65808', hint: 'Spring' },
  ])
  assert.deepEqual(await choices('Example'), [])
  for (const q of ['q=s', 'q=23+Example', 'q=123456', 'q=Spr&q=Ni', 'q=spr&limit=250'])
    assert.equal((await f.get('locations?' + q)).status, 400)
  assert.equal((await fetch(f.base + '/api/idx/locations?q=658')).status, 403)
  await sync(
    f.db,
    async () => ({
      value: [{ ...rows[2], MlgCanView: false, ModificationTimestamp: new Date().toISOString() }],
    }),
    { queuePhotos: true },
  )
  assert.deepEqual(await choices('spr'), [{ value: 'Springfield', hint: 'City' }])
  unlinkSync(f.file)
  assert.equal((await f.get('locations?q=658')).status, 503)
})

test('an isolated coordinate cannot shrink a town to one marker or remove it from results', async (t) => {
  const rows = Array.from({ length: 40 }, (_, i) => sample(i * 4))
  Object.assign(rows[39], { Longitude: -90.2, Latitude: 39.66 })
  const f = await fixture(rows, { photos: false })
  t.after(f.close)
  const find = async (q) => (await f.get('search?' + q)).json()
  const totalPins = (d) => d.pins.reduce((n, p) => n + p.count, 0)
  for (const q of ['q=Springfield+MO', 'city=Springfield', 'q=65807&compact=1']) {
    const center = await find(q)
    const full = await find(q + '&fit=all')
    assert.equal(center.count, 40)
    assert.equal(center.withLocation, 40)
    assert.equal(center.distant, 1)
    assert.equal(totalPins(center), 39)
    assert.ok(center.pins.length > 4)
    assert.ok(center.box[2] - center.box[0] < 0.12)
    assert.ok(full.box[2] - full.box[0] > 2)
    assert.equal(totalPins(full), 40)
    assert.deepEqual(center.items, full.items)
  }
  for (const q of ['', 'q=Springfield&box=-95,36,-90,40', 'q=Example']) {
    const neutral = await find(q)
    assert.equal(neutral.distant, 0)
    assert.equal(totalPins(neutral), 40)
  }
  assert.equal((await f.get('search?fit=bad')).status, 400)
})

test('public search shows approved facts only and preserves filters, map bounds, saved IDs and detail photos', async (t) => {
  const rows = [
    sample(0),
    sample(1),
    sample(2),
    { ...sample(3), Latitude: null },
    { ...sample(4), InternetAddressDisplayYN: false },
    { ...sample(5), MlgCanUse: ['VOW'] },
  ]
  const f = await fixture(rows)
  t.after(f.close)
  const res = await f.get('search')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.equal(res.headers.get('cloudflare-cdn-cache-control'), 'no-store')
  const result = await res.json()
  assert.equal(result.count, 4)
  assert.equal(result.withLocation, 3)
  assert.deepEqual(f.status(), {
    state: 'ready',
    updated: result.refresh.lastComplete,
    cutoff: result.refresh.refreshBefore,
    listings: 4,
    located: 3,
    photos: 12,
    remaining: 0,
  })
  assert.equal(
    result.pins.reduce((sum, p) => sum + p.count, 0),
    3,
  )
  assert.doesNotMatch(
    JSON.stringify(result),
    /DO-NOT|rawtest|media\.mlsgrid|never|not permitted|Not in responses|idx\.sqlite|SOM10000|Fictional example/,
  )
  const id = result.items[0].id
  const full = await (await f.get('listing/' + id)).json()
  assert.equal(full.item.photos.length, 3)
  assert.match(full.item.remarks, /Fictional example/)
  assert.equal(full.item.number, '10000')
  const path = full.item.photos[0]
  const photo = await fetch(f.base + path)
  assert.equal(photo.headers.get('content-type'), 'image/jpeg')
  assert.match(photo.headers.get('cache-control'), /no-store/)
  assert.ok((await photo.arrayBuffer()).byteLength > 20)
  assert.equal((await fetch(f.base + path + 'f')).status, 404)
  const search = async (q) => (await f.get('search?' + q)).json()
  assert.equal((await search('q=65807&min=190000&max=190000')).items[0].id, id)
  assert.equal((await search('q=MLS+%2310002')).items[0].city, 'Nixa')
  assert.equal((await search('q=100+Example')).count, 1)
  assert.equal((await search('saved=' + id)).count, 1)
  assert.equal((await search('saved=')).count, 0)
  assert.equal((await search('garage=4')).count, 0)
  assert.equal((await search('box=-93.36,37.10,-93.20,37.30')).count, 1)
  assert.equal((await search('sort=Highest+price')).items[0].city, 'Branson')
  assert.equal((await search('type=House&baths=2.5&beds=4')).count, 2)
  assert.equal((await search('q=Fictional+Homes')).count, 0)
  for (const q of [
    'q=%23',
    'page=90',
    'limit=5000',
    'saved=bad',
    'min=-100',
    'box=0,0,1',
    'area=',
    'area=bad',
    'area=-93,37;-94,37;-95,37',
    'area=-96,37;-93,37;-93,38&area=-94,37;-93,37;-93,38',
    'sort=broker',
    'max=2&max=3',
    'firm=company',
  ])
    assert.equal((await f.get('search?' + q)).status, 400, q)
  assert.equal((await f.get('search', { origin: 'https://bad.invalid' })).status, 403)
  assert.equal((await fetch(f.base + '/api/idx/search')).status, 403)
  assert.equal((await f.get('streets/12/0/0')).status, 200)
  assert.equal((await f.get('streets/22/0/0')).status, 404)
  assert.equal((await f.get('streets/owners')).status, 404)
  assert.equal((await f.get('font/license')).status, 200)
  assert.equal((await f.get('search?type=Farm')).status, 200)
})
test('outlines filter the entire active set before cards, price samples, paging or viewport cropping', async (t) => {
  const rows = Array.from({ length: 176 }, (_, i) => ({
    ...sample(i),
    Latitude: 37.01 + i / 10000,
    Longitude: -93.31 + i / 1e5,
  }))
  rows[0].Latitude = 37.08
  rows[1].Longitude = -93.315
  rows[2].InternetAddressDisplayYN = false
  const f = await fixture(rows, { photos: false })
  t.after(f.close)
  const search = async (extra = '') =>
    (
      await f.get(
        'search?area=' +
          encodeURIComponent('-93.32,37;-93.29,37;-93.29,37.1;-93.305,37.1;-93.305,37.05;-93.32,37.05') +
          extra,
      )
    ).json()
  const first = await search()
  assert.equal(first.count, 174)
  assert.equal(first.withLocation, 174)
  assert.equal(first.items.length, 12)
  assert.equal(
    first.pins.reduce((n, p) => n + p.count, 0),
    174,
  )
  assert.ok(mapHomes(first.pins).length <= 81)
  assert.equal((await search('&page=15')).items.length, 6)
  assert.equal((await search('&box=-93.32,37,-93.313,37.1')).count, 1)
  assert.equal((await search('&max=191500')).count, 2)
  assert.equal((await search('&box=-93.32,37.06,-93.29,37.1')).count, 0)
})
test('per-search cap, stable pages and bounded map summaries on large inventories', async (t) => {
  const f = await fixture(
    Array.from({ length: 558 }, (_, i) => sample(i)),
    { photos: false },
  )
  t.after(f.close)
  const data = await (await f.get('search')).json()
  assert.equal(data.items.length, 12)
  assert.equal(data.available, 500)
  assert.equal(data.count, 558)
  assert.ok(data.pins.length <= 81)
  assert.equal(
    data.pins.reduce((acc, pin) => acc + pin.count, 0),
    558,
  )
  assert.ok(data.pins.some((pin) => pin.count > 1 && !pin.id && !pin.price))
  const homes = mapHomes(data.pins)
  assert.ok(homes.length <= 81)
  for (const pin of data.pins)
    for (const h of pin.homes ?? []) assert.deepEqual(Object.keys(h).sort(), ['id', 'point', 'price'])
  for (const card of data.items) assert.equal(homes.find((h) => h.id === card.id)?.price, card.price)
  const next = await (await f.get('search?page=2')).json()
  assert.ok(!data.items.some((a) => next.items.find((b) => a.id === b.id)))
  assert.equal((await (await f.get('search?page=42')).json()).items.length, 8)
})
test('revocation, reused positions, stale clock, failure and the release switch protect every direct URL', async (t) => {
  const f = await fixture([sample(), sample(1)])
  t.after(f.close)
  const { db } = f
  const { items } = await (await f.get('search')).json()
  const pic = items[0].photos[0]
  const detail = 'listing/' + items[0].id
  const old = db.prepare('SELECT started,completed FROM replication').get()
  db.prepare('UPDATE replication SET started=started-43200000').run()
  assert.equal((await f.get('search')).status, 503)
  assert.equal((await f.get(detail)).status, 503)
  assert.equal((await fetch(f.base + pic)).status, 503)
  db.prepare('UPDATE replication SET started=?').run(old.started)
  db.exec('UPDATE gallery SET position=4 WHERE position=0')
  assert.equal((await fetch(f.base + pic)).status, 404)
  db.prepare('DELETE FROM listings WHERE key=?').run(sample().ListingKey)
  assert.equal((await f.get(detail)).status, 404)
  assert.equal((await (await f.get('search')).json()).count, 1)
  db.exec("UPDATE replication SET state='syncing'")
  assert.equal((await f.get('search')).status, 503)
  db.exec("UPDATE replication SET state='ready'")
  writeFileSync(f.file, JSON.stringify({ ...f.config, enabled: false }))
  assert.equal((await f.get('search')).status, 503)
  unlinkSync(f.file)
  assert.equal((await f.get('search')).status, 503)
})
test('failed page and same-price withdrawal remove cached listings and photos from every public read', async (t) => {
  const f = await fixture([sample()])
  t.after(f.close)
  const { items } = await (await f.get('search')).json()
  const photo = items[0].photos[0]
  await assert.rejects(
    sync(
      f.db,
      async () => {
        throw Error('offline')
      },
      { queuePhotos: true },
    ),
    /offline/,
  )
  assert.equal((await f.get('search')).status, 503)
  await sync(f.db, async () => ({ value: [{ ...sample(), MlgCanView: false }] }), { queuePhotos: true })
  assert.equal((await (await f.get('search')).json()).count, 0)
  assert.equal((await f.get('listing/' + items[0].id)).status, 404)
  assert.equal((await fetch(f.base + photo)).status, 404)
})

test('only an opted-in search or detail can wake the independent writer, once in fifteen minutes', async (t) => {
  const { demandRefresh } = await import('../server/idx-demand.mjs')
  let calls = 0,
    when = Date.now()
  const run = demandRefresh(
    (...args) => {
      calls++
      assert.equal(args.length, 0)
    },
    () => when,
  )
  const f = await fixture([sample(0)], { requestRefresh: run })
  t.after(f.close)
  const start = f.db.prepare('SELECT started FROM replication').get().started
  const query = () => f.get('search?q=Example')
  when = start + 15 * 60000
  const data = await (await query()).json()
  assert.equal(calls, 0, 'disabled by default')
  writeFileSync(f.file, JSON.stringify({ ...f.config, refreshOnSearch: true }))
  when = start + 15 * 60000 - 1
  assert.equal((await query()).status, 200)
  when++
  await f.get('streets/5/0/0')
  await f.get(data.items[0].photos[0].slice('/api/idx/'.length))
  assert.equal((await f.get('search', { origin: 'https://bad.invalid' })).status, 403)
  assert.equal(calls, 0)
  await Promise.all([f.get('featured'), query(), query(), f.get('listing/' + data.items[0].id)])
  assert.equal(calls, 1)
  when += 15 * 60000
  await f.get('listing/' + data.items[0].id)
  assert.equal(calls, 2)
  when = start + 7 * 86400000
  run(f.db)
  assert.equal(calls, 2, 'will never launch on expired history')
  when = start + 86400000
  f.db.exec("UPDATE replication SET state='reseed'")
  run(f.db)
  assert.equal(calls, 2)
  assert.equal(f.status().state, 'reseed')
})

test('towns, ZIP codes and MLS IDs win over misleading street names, abbreviations match, leases stay out', async (t) => {
  const f = await fixture(
    [
      { ...sample(0), UnparsedAddress: '10002 South Nixa Boulevard' },
      { ...sample(1), UnparsedAddress: '65714 North Office Street' },
      sample(2),
      { ...sample(4), PropertyType: 'Commercial Lease' },
      { ...sample(3), PropertyType: 'Residential Rental' },
    ],
    { photos: false },
  )
  t.after(f.close)
  const result = async (q) => (await f.get('search?q=' + encodeURIComponent(q))).json()
  assert.equal((await result('')).count, 3)
  for (const q of ['Nixa', 'Nixa, MO', '65714', 'MLS #10002', 'SOM10002']) {
    const data = await result(q)
    assert.equal(data.count, 1, q)
    assert.equal(data.items[0].city, 'Nixa')
  }
  assert.equal((await result('10002 S Nixa Blvd')).items[0].city, 'Springfield')
  assert.equal((await result('102 Example Ln')).count, 1)
})
