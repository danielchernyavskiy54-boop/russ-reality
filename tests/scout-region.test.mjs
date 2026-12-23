import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { clients, changeClients, deskData, publicStories } from '../server/clients.mjs'
import { openStore } from '../server/store.mjs'
import { officeServer } from '../server/office.mjs'
import { mapInput, mapFile } from '../server/scout-map.mjs'
import { validTile, photoUrl, inspect, ground, distance } from '../server/scout-layers.mjs'
import { agenda, projects, meetings } from '../server/scout-planning.mjs'
import { driving, lookup, identify } from '../server/scout-worker.mjs'
import {
  parseLocation,
  regionalPoint,
  pinOf,
  parcelPin,
  parcelRing,
  lotDraft,
  pinKey,
  rentalMath,
} from '../src/desk/region.ts'
import { draftFor } from '../src/desk/scouting.ts'
import atlas from '../server/scout-data/nixa.json' with { type: 'json' }
import research from '../server/scout-data/research.json' with { type: 'json' }

const a = [-93.2974, 37.0434],
  b = [-93.291, 37.208],
  c = [-93.2, 37.02]
const box = (p) => ({
  type: 'Polygon',
  coordinates: [
    [
      [p[0] - 0.001, p[1] - 0.001],
      [p[0] + 0.001, p[1] - 0.001],
      [p[0] + 0.001, p[1] + 0.001],
      [p[0] - 0.001, p[1] + 0.001],
      [p[0] - 0.001, p[1] - 0.001],
    ],
  ],
})

test('regional coordinates accept either order, reject distant pins and preserve the existing local lots', () => {
  assert.deepEqual(parseLocation('37.0434, -93.2974'), a)
  assert.deepEqual(parseLocation('-93.29740 37.04340'), a)
  assert.deepEqual(parseLocation('38.1,-92.3'), [-92.3, 38.1])
  assert.deepEqual(parseLocation('36.729,-91.852'), [-91.852, 36.729])
  for (const v of ['0,0', '-93.3,37.2Z', '38.51,-92.3', '-93', 'n/a']) assert.equal(parseLocation(v), null)
  for (const v of [null, {}, [0, 0], [37, -93], ['-93', '37'], [-93, NaN], [-93, 37, 1]])
    assert.equal(regionalPoint(v), false)
  const keys = new Set()
  for (const lot of research.land) {
    const p = parcelPin(atlas, lot)
    assert.ok(regionalPoint(p.point))
    assert.deepEqual(pinOf(atlas, lotDraft(lot, p.street)), p.point)
    const ring = parcelRing(atlas, p)
    assert.ok(ring.length >= 4)
    assert.deepEqual(ring.at(-1), ring[0])
    keys.add(pinKey(p.point))
  }
  assert.equal(keys.size, research.land.length)
})

test('area pins are stored privately, unique, immovable, versioned and removed along with a site', (t) => {
  const db = clients()
  t.after(() => db.close())
  const write = (o) => changeClients(db, 'Russ', 'site', o)
  const read = () => deskData(db, 'Danny').sites
  const base = { ...draftFor(), title: 'Private field test', pin: [a[0] + 0.000001, a[1]] }
  write(base)
  const first = read()[0]
  assert.deepEqual(first.pin, a)
  assert.throws(() => write({ ...base, pin: a }), { status: 409 })
  assert.throws(() => write({ ...first, pin: b }), { status: 400 })
  assert.throws(() => write({ ...draftFor(atlas.streets[0], [1, 2]), pin: c }), { status: 400 })
  assert.throws(() => write({ ...base, pin: [-72, 22] }), { status: 400 })
  assert.equal(read().length, 1)
  const { pin, ...oldClient } = first
  write({ ...oldClient, notes: 'older client' })
  assert.deepEqual(read()[0].pin, a)
  assert.throws(() => write(first), { status: 409 })
  assert.equal(JSON.stringify(publicStories(db)).includes('Private field test'), false)
  changeClients(db, 'Danny', 'remove-site', read()[0])
  assert.equal(db.prepare('SELECT count(*) n FROM scout_pins').get().n, 0)
  write(base)
  assert.equal(read().length, 1)
})

test('only signed-in staff can use the map, aerials, glyphs and search', async (t) => {
  const db = openStore(':memory:'),
    crm = clients()
  let work = 0
  const server = officeServer(db, 'https://scout.invalid', {}, crm, undefined, {
    call() {
      work++
      throw Error()
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    db.close()
    crm.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/office/scout/map'
  for (const suffix of [
    '/base/15/7891/12750',
    '/recent/16/15784/25500',
    '/prior/16/15784/25500',
    '/font/Noto/0-255',
    '',
  ]) {
    const r = await fetch(
      url + suffix,
      suffix
        ? {}
        : {
            method: 'POST',
            body: JSON.stringify({ kind: 'info' }),
            headers: {
              Origin: 'https://scout.invalid',
              'X-Russ-Office': '1',
              'Content-Type': 'application/json',
            },
          },
    )
    assert.equal(r.status, 401)
    assert.match(r.headers.get('cache-control'), /no-store/)
    await r.text()
  }
  assert.equal(work, 0)
})

test('map calls only pass whitelisted data, tile ranges and selected project IDs', () => {
  assert.deepEqual(mapInput({ kind: 'inspect', point: a, name: 'ignored', url: 'ignored' }), {
    kind: 'inspect',
    point: a,
  })
  assert.deepEqual(mapInput({ kind: 'nearby', point: b, email: 'ignored' }), { kind: 'nearby', point: b })
  assert.deepEqual(mapInput({ kind: 'search', text: '  Nixa  ', contact: 'ignored' }), {
    kind: 'search',
    text: 'Nixa',
  })
  assert.deepEqual(mapInput({ kind: 'trip', points: [a, b], loop: false }), {
    kind: 'trip',
    points: [a, b],
    loop: false,
  })
  for (const item of [
    { kind: 'file' },
    { kind: 'search', text: '  ' },
    { kind: 'project', id: 'https://example.com' },
    { kind: 'inspect', point: [1, 2] },
    { kind: 'trip', loop: true, points: [a, a] },
    { kind: 'trip', loop: true, points: Array(11).fill(b) },
    { kind: 'trip', loop: 1, points: [a, b] },
  ])
    assert.throws(() => mapInput(item), { status: 400 })
  const prefix = '/api/office/scout/map/'
  assert.deepEqual(mapFile(prefix + 'font/Noto/0-255'), { kind: 'file', file: 'font/0-255' })
  for (const path of [
    '../foo',
    'font/Noto/../secret',
    'http://example.com',
    'base/-10/0/1',
    'recent/1/2/3?param=test',
    'prior/18/1/2/3',
  ])
    assert.equal(mapFile(prefix + path), null)
  assert.equal(validTile(13, 1972, 3187, true), true)
  assert.equal(validTile(18, 1, 1, true), false)
  assert.equal(validTile(5, 6, 3), false)
  assert.throws(() => photoUrl('external', 13, 1972, 3187))
  assert.match(photoUrl('recent', 13, 1972, 3187), /^https:\/\/stateimagery\.msdis\.missouri\.edu\//)
  assert.match(photoUrl('prior', 13, 1972, 3187), /NAIP2020/)
})

test('local address match needs a nearby record and does not claim one of several units', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(
    "CREATE TABLE place(source TEXT,k TEXT,label TEXT,x REAL,y REAL,rank INTEGER);CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid')",
  )
  const add = (name, x, y) =>
    db.prepare('INSERT INTO place VALUES(?,?,?,?,?,1)').run('Test', name.toLowerCase(), name, x, y)
  add('10 N Main St', ...a)
  add('11 S Main St', ...c)
  db.exec("INSERT INTO search(search) VALUES('rebuild')")
  assert.equal(lookup(db, '10 north main street')[0].title, '10 N Main St')
  assert.deepEqual(lookup(db, '"*'), [])
  const records = [{ name: 'Christian', shape: box(a) }]
  const single = identify(db, records, a)
  assert.equal(single.county, 'Christian')
  assert.equal(single.near.feet, 0)
  assert.deepEqual(identify(db, records, b), { county: null, near: null })
  add('10 N Main St Unit B', ...a)
  assert.equal(identify(db, records, a).near, null)
})

test('no coverage, truncated layers and no nearby features have distinct results', async () => {
  const empty = await inspect(a, async () => ({ features: [] }))
  const key = (rows, k) => rows.layers.find((r) => r.key === k)
  assert.equal(key(empty, 'wet').value, 'None mapped within 400 ft')
  assert.equal(key(empty, 'flood').available, false)
  assert.equal(key(empty, 'zone').available, false)
  const broken = await inspect(a, async () => ({ features: [], exceededTransferLimit: true }))
  assert.equal(key(broken, 'wet').available, false)
  assert.equal(key(broken, 'sink').value, 'Unavailable')
  assert.equal(broken.terrain, null)
  const data = await inspect(a, async (url) => {
    if (url.includes('NFHL'))
      return { features: [{ geometry: box(a), properties: { FLD_ZONE: 'AE', SFHA_TF: 'T' } }] }
    if (url.includes('Zoning_2026'))
      return { features: [{ geometry: box(a), properties: { ZONING: 'R-1', LOT_NUMBER: '12' } }] }
    if (url.includes('sinkholes'))
      return { features: [{ geometry: { type: 'Point', coordinates: a }, properties: { HACCURACY: 12 } }] }
    throw Error('source unavailable')
  })
  assert.equal(key(data, 'flood').value, 'Zone AE')
  assert.equal(key(data, 'flood').shapes.length, 1)
  assert.equal(key(data, 'wet').available, false)
  assert.equal(key(data, 'sink').value, 'Near a mapped point')
  assert.match(key(data, 'sink').note, /40 ft/)
  assert.equal(key(data, 'zone').value, 'R-1')
  assert.equal(key(data, 'lots').value, 'Lot 12')
})

test('ground uses physical spacing and sample IDs and rejects partial samples', async () => {
  const samples = [300, 300, 303.048, 300, 300]
    .map((value, locationId) => ({ value: String(value), locationId }))
    .reverse()
  const actual = await ground(a, async () => ({ samples }))
  assert.equal(actual.grade, 10)
  assert.equal(actual.rise, 10)
  assert.equal(await ground(a, async () => ({ samples: samples.slice(0, 4) })), null)
  assert.equal(await ground(a, async () => ({ samples: Array(5).fill(samples[0]) })), null)
  const shape = box(a)
  assert.equal(distance(a, shape), 0)
  shape.coordinates.push(
    box(a)
      .coordinates[0].map((p) => [a[0] + (p[0] - a[0]) / 2, a[1] + (p[1] - a[1]) / 2])
      .reverse(),
  )
  assert.ok(distance(a, shape) > 40)
  assert.ok(
    distance(a, {
      type: 'LineString',
      coordinates: [
        [a[0] - 0.1, a[1] + 0.001],
        [a[0] + 0.1, a[1] + 0.001],
      ],
    }) > 110,
  )
})

test('routes return actual stop order, travel time and road offsets and handle disconnected stops', async () => {
  const source = {
    trips: [
      {
        geometry: { coordinates: [a, c, b, a] },
        distance: 1609.344,
        duration: 180,
        legs: [1, 2, 3].map(() => ({ distance: 536, duration: 60 })),
      },
    ],
    waypoints: [0, 2, 1].map((waypoint_index, i) => ({ trips_index: 0, distance: i * 10, waypoint_index })),
  }
  const engine = { trip: (_, done) => done(null, source) }
  const val = await driving(engine, [a, b, c], true)
  assert.deepEqual(val.stops, [0, 2, 1])
  assert.equal(val.miles, 1)
  assert.equal(val.minutes, 3)
  assert.deepEqual(val.offsets, [0, 66, 33])
  assert.throws(() => driving(engine, [b, b], true))
  await assert.rejects(driving(engine, [a, b, c], false), { status: 400 })
  source.waypoints[1].distance = 501
  await assert.rejects(driving(engine, [a, b, c], true), { status: 400 })
  await assert.rejects(driving({ trip: (_, cb) => cb(Error()) }, [a, b], true), { status: 400 })
})

test('Nixa reader only follows city projects and matches actual land items rather than meeting headers', () => {
  const html =
    '<div class="marker mark-p" data-lat="37.04" data-lng="-93.297"><h4 class="project-title">Town &amp; Park</h4><a href="https://www.nixa.com/project/park/">Info</a></div>'
  assert.equal(projects(html)[0].title, 'Town & Park')
  assert.deepEqual(projects(html.replace('www.nixa.com', 'example.org')), [])
  assert.deepEqual(projects(html.replace('37.04', '29.0')), [])
  const xml = '<loc>https://www.nixa.com/events/pz-commission-meeting-3/</loc><lastmod>2026-12-19'
  assert.equal(meetings(xml).length, 1)
  assert.deepEqual(meetings(xml.replace('pz-commission', 'unrelated')), [])
  const text =
    '<h1>Tuesday, December 15, 2026</h1><p>Approval of the meeting minutes for Planning and Zoning</p><p>(Public Hearing, Comments Limited to 5 Minutes)</p><p>Review a proposed subdivision on Main Street</p><footer><p>Later zoning proposals</p>'
  assert.deepEqual(agenda(text).lines, ['Review a proposed subdivision on Main Street'])
})
test('rental cash flow accounts for financing separately from yield', () => {
  const c = { price: 200000, repairs: 30000, closing: 10000, rent: 2000, expenses: 500, loan: 1000 }
  assert.deepEqual(rentalMath(c), { basis: 240000, net: 1500, monthly: 500, annual: 6000, yieldPct: 7.5 })
  assert.equal(rentalMath({ ...c, loan: 2500 }).annual, -12000)
  assert.equal(rentalMath({ ...c, loan: 2500 }).yieldPct, 7.5)
  for (const invalid of [
    { rent: NaN },
    { price: 0 },
    { rent: -1 },
    { loan: Infinity },
    { closing: undefined },
  ])
    assert.equal(rentalMath({ ...c, ...invalid }), null)
})
