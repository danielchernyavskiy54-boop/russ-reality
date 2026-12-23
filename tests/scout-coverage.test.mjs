import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { deflateSync, gunzipSync } from 'node:zlib'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { addressGrid, encodeLayers } from '../scripts/scout-map-tiles.mjs'
import { boundariesAt, lotUnderPin, regionIndex, streetHints } from '../server/scout-region.mjs'
import { propertyAt } from '../server/scout-property.mjs'
import { mapFile } from '../server/scout-map.mjs'
import { inspect, validTile } from '../server/scout-layers.mjs'
import { addressChoice, addressOptions, confirmZip } from '../src/desk/property.ts'
import { bounds, markerPin } from '../src/desk/region.ts'
import { moveCamera } from '../src/desk/mapMotion.ts'

const pin = [-91.871682, 36.754251]
const sampleFlood = (zone = 'AE') => ({
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-91.874, 36.752],
        [-91.869, 36.752],
        [-91.869, 36.756],
        [-91.874, 36.756],
        [-91.874, 36.752],
      ],
    ],
  },
  properties: { FLD_ZONE: zone, SFHA_TF: zone === 'X' ? 'F' : 'T' },
})
const offline = async () => {
  throw Error('Connection reset')
}
const floodRow = async (read, live = offline, p = pin) =>
  (await inspect(p, live, read)).layers.find((l) => l.key === 'flood')

test('a dated FEMA map is used only after a failed live lookup in the matching county', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'scout-nfhl-'))
  const db = new DatabaseSync(join(dir, 'flood.sqlite'))
  db.exec(
    "PRAGMA user_version=1;CREATE TABLE source(county TEXT,edition TEXT,fetched TEXT);CREATE TABLE cell(county TEXT,x INTEGER,y INTEGER,body BLOB);INSERT INTO source VALUES ('Howell','2021-12-15','2023-01-01')",
  )
  db.prepare('INSERT INTO cell VALUES (?,?,?,?)').run(
    'Howell',
    Math.floor(pin[0] * 50),
    Math.floor(pin[1] * 50),
    deflateSync(JSON.stringify({ features: [sampleFlood()] })),
  )
  db.close()
  const index = regionIndex(dir)
  try {
    const load = () => index.floodAt(pin, 'Howell')
    assert.equal(index.floodAt(pin, 'Greene'), undefined)
    assert.equal(index.floodAt(pin, null), undefined)
    assert.equal(index.floodAt([-93, 37], 'Howell'), undefined)
    const saved = await floodRow(load)
    assert.equal(saved.value, 'Zone AE · 2021 map')
    assert.equal(saved.shapes.length, 1)
    assert.match(saved.note, /Live check unavailable.*Dec 15, 2021.*Jan 1, 2023/)
    let reads = 0
    const primary = await floodRow(
      () => {
        reads++
        return load()
      },
      async (url) => (url.includes('NFHL') ? { features: [sampleFlood('X')] } : { features: [] }),
    )
    assert.equal(primary.value, 'Zone X')
    assert.equal(primary.shapes.length, 0)
    assert.equal(reads, 0)
    const uncovered = await floodRow(load, async () => ({ features: [] }))
    assert.equal(uncovered.available, false)
  } finally {
    index.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a multipart river outside the viewport cannot erase the zone under the pin', async () => {
  const zone = sampleFlood('X')
  const river = sampleFlood()
  const away = (shift) => river.geometry.coordinates.map((r) => r.map(([x, y]) => [x + shift, y]))
  const data = {
    features: [
      zone,
      { ...river, geometry: { type: 'MultiPolygon', coordinates: [away(0.009), away(-0.009)] } },
    ],
  }
  const saved = await floodRow(() => ({ data, edition: '2021-12-15', fetched: '2022-01-02' }))
  assert.equal(saved.value, 'Zone X · 2021 map')
  assert.deepEqual(saved.shapes, [])
  const fromFema = await floodRow(undefined, async () => data)
  assert.equal(fromFema.value, 'Zone X')
  data.features[1].geometry.coordinates.push(river.geometry.coordinates)
  const mixed = await floodRow(undefined, async () => data)
  assert.equal(mixed.shapes[0].coordinates.length, 1)
})

test('a pin close to a flood boundary or in overlapping zones gets no definitive zone', async () => {
  const load =
    (...features) =>
    () => ({ data: { features }, edition: '2021-12-15', fetched: '2022-06-30' })
  const close = await floodRow(load(sampleFlood()), offline, [-91.87398, 36.754251])
  assert.equal(close.value, 'Check boundary · 2021 map')
  assert.match((await floodRow(load(sampleFlood(), sampleFlood('X')))).value, /^Check boundary/)
  const outside = await floodRow(load(sampleFlood()), offline, [-91.8741, 36.754251])
  assert.equal(outside.available, false)
  const missing = sampleFlood('X')
  missing.geometry.coordinates.push([
    [-91.872, 36.754],
    [-91.872, 36.755],
    [-91.871, 36.755],
    [-91.871, 36.754],
    [-91.872, 36.754],
  ])
  assert.equal((await floodRow(load(missing))).available, false)
})

test('missing, damaged and future FEMA files cannot turn into a low-risk result', async () => {
  for (const read of [
    () => undefined,
    () => {
      throw Error('damaged file')
    },
    () => ({ edition: '2020-02-29', fetched: '2022-02-30', data: { features: [sampleFlood()] } }),
    () => ({ edition: '2090-02-01', fetched: '2091-03-02', data: { features: [sampleFlood()] } }),
    () => ({
      edition: '2021-01-01',
      fetched: '2022-01-01',
      data: { features: [sampleFlood('AREA NOT INCLUDED')] },
    }),
    () => ({
      edition: '2021-01-01',
      fetched: '2022-01-01',
      data: { features: [sampleFlood()], exceededTransferLimit: true },
    }),
  ]) {
    const flood = await floodRow(read)
    assert.equal(flood.available, false)
    assert.equal(flood.value, 'Unavailable')
    assert.deepEqual(flood.shapes, [])
  }
})

test('private regional tiles accept only numeric tile paths and drawn scales', () => {
  const root = '/api/office/scout/map/'
  const good = 'region/15/7781/12744'
  assert.deepEqual(mapFile(root + good), { kind: 'file', file: good })
  assert.equal(validTile(15, 7781, 12744), true)
  assert.equal(validTile(16, 7781, 12744), false)
  assert.equal(validTile(15, 1, 1), false)
  for (const bad of [good + '.sqlite', good + '/data', 'region/../6/1', '/region/7/1/1', 'region/7/1/-1'])
    assert.equal(mapFile(root + bad), null)
})

test('a regional overview counts each record once at every zoom, including shared locations', () => {
  const index = addressGrid()
  const locations = [
    [-94.51, 37.08],
    [-94.51, 37.08],
    [-91.85, 36.729],
    [-93.29, 37.2],
    [-93.29, 37.201],
  ]
  for (const coords of locations) index.add(...coords)
  const totals = new Map()
  index.write((z, x, y, raw) => {
    assert.ok(validTile(z, x, y))
    const tile = new VectorTile(new PbfReader(gunzipSync(encodeLayers(raw))))
    assert.deepEqual(Object.keys(tile.layers), ['districts'])
    const layer = tile.layers.districts
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i)
      assert.deepEqual(Object.keys(f.properties).sort(), ['count', 'text'])
      assert.equal(f.type, 1)
      totals.set(z, (totals.get(z) || 0) + f.properties.count)
    }
  })
  assert.equal(totals.size, 9)
  for (let z = 6; z < 15; z++) assert.equal(totals.get(z), locations.length)
})

test('a matching street range keeps a ZIP-free street address available for manual confirmation', async () => {
  const text = '602 S Main St, Joplin MO 64801'
  const range = { title: 'S Main St, Joplin, MO 64801', source: 'Census street', zoom: 16 }
  const address = { title: '602 South Main Street, Joplin MO', source: 'OpenStreetMap', zoom: 17 }
  const other = { ...address, title: address.title + ' 64804' }
  const rows = await addressOptions(text, async (s) => (s === text ? [range] : [other, address]))
  assert.deepEqual(rows, [address, range])
  assert.equal(confirmZip(text, address), true)
  assert.equal(confirmZip(text, range), false)
  assert.equal(addressChoice(text, rows), undefined)
})

test('a shared marker never selects an arbitrary unit and invalid locations cannot be opened', () => {
  const one = { x: -94513784, y: 37085188, title: 'Unit A', count: 1, source: 'OpenStreetMap' }
  assert.deepEqual(markerPin(one), {
    title: one.title,
    source: one.source,
    zoom: 17,
    point: [-94.513784, 37.085188],
  })
  assert.deepEqual(markerPin({ ...one, count: 2 }), {
    point: [-94.513784, 37.085188],
    source: 'Map',
    title: 'Shared address point',
    zoom: 18,
  })
  assert.equal(markerPin({ ...one, y: 99 }), undefined)
  assert.equal(markerPin({ ...one, x: '-94513784' }), undefined)
  assert.equal(markerPin({ ...one, title: '' }), undefined)
})

const sample = {
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-94, 37],
        [-93.999, 37],
        [-93.999, 37.001],
        [-94, 37.001],
        [-94, 37],
      ],
    ],
  },
  properties: { parcel: '12-34-56', owner: 'Unverified', address: 'Unverified', phone: 'Do not include' },
  buildingCheck: { inside: 0, edge: 0 },
}
const center = [-93.9995, 37.0005]
test('a lot requires exactly one interior hit and returns no ownership or contact fields', () => {
  const result = lotUnderPin('newton', center, [sample])
  assert.equal(result.parcel, '12-34-56')
  assert.ok(result.sqft > 0)
  assert.deepEqual(Object.keys(result).sort(), ['buildings', 'edge', 'layer', 'outline', 'parcel', 'sqft'])
  assert.equal(lotUnderPin('newton', center, [sample, sample]), undefined)
  assert.equal(lotUnderPin('newton', [-94, 37], [sample]), undefined)
  assert.equal(lotUnderPin('newton', [-94.01, 37], [sample]), undefined)
  assert.equal(
    lotUnderPin('jasper', center, [{ ...sample, properties: { pin: '111', fullpin: '11-2' } }]),
    undefined,
  )
  assert.equal(
    lotUnderPin('taney', center, [
      { ...sample, properties: { PropertyNumber: '111', uniformparcel_key: '112' } },
    ]),
    undefined,
  )
})
test('a missing comparison, a nearby roof and an interior building remain distinguishable', () => {
  const info = (buildingCheck) => lotUnderPin('newton', center, [{ ...sample, buildingCheck }])
  assert.equal(info(undefined).buildings, undefined)
  assert.equal(info({ inside: null, edge: 0 }).buildings, undefined)
  assert.equal(info({ inside: 0, edge: 1 }).edge, true)
  assert.equal(info({ inside: 2, edge: 0 }).buildings, 2)
  assert.equal(info({ inside: 0, edge: 0 }).edge, false)
  assert.equal(info({ inside: 0, edge: 0 }).buildings, 0)
})

test('street ranges require matching name, place, number and side, and never create a house match', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE block(k,street,city,county,zip,lo,hi,parity,x,y,line)')
    const line = [
      [-94.36, 36.87],
      [-94.36, 36.86],
    ]
    const sql = db.prepare('INSERT INTO block VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    for (let i = 0; i < 2; i++)
      sql.run(
        's main st',
        'S Main St',
        'Neosho',
        'Newton',
        '64850',
        100,
        198,
        'E',
        -94.36,
        36.865,
        JSON.stringify(line),
      )
    for (const q of [
      '102 S Main St Neosho',
      '102 South Main Street, Neosho, MO 64850',
      '102 S Main St 64850',
      '102 S Main St Newton County',
    ]) {
      const rows = streetHints(db, q)
      assert.equal(rows.length, 1, q)
      assert.equal(rows[0].source, 'Census street')
      assert.deepEqual(rows[0].roadLine, line)
      assert.equal(rows[0].range, '100–198')
      assert.equal(addressChoice(q, rows), undefined)
    }
    for (const q of [
      '103 S Main St Neosho',
      '102 Main St Neosho',
      '200 S Main St Neosho',
      '102 S Main St',
      '102 S Main St Ozark',
      '102 S Main St Neosho 65714',
      '102 S Main St Apt 2 Neosho',
    ])
      assert.deepEqual(streetHints(db, q), [], q)
  } finally {
    db.close()
  }
})

test('missing regional files leave the other Scout tools accessible', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scout-coverage-'))
  try {
    const index = regionIndex(dir)
    assert.equal(index.stats, undefined)
    assert.equal(index.at(center, 'Newton'), undefined)
    assert.equal(index.body(15, 7781, 12744), undefined)
    assert.deepEqual(index.hints('102 South Main St Neosho'), [])
    index.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('street view can zoom out to the whole region on devices without WebGL', () => {
  const view = { center: [-93.1, 37.32], zoom: 7 }
  const from = { x: 0, y: 0, span: 200 }
  assert.equal(moveCamera(view, from, { ...from, span: 50 }, bounds, 6).zoom, 6)
  assert.equal(moveCamera(view, from, { ...from, span: 50 }, bounds, 10).zoom, 10)
})

test('city limits and schools come from polygons with uncertain edges and no duplicate network request', async () => {
  const shape = JSON.stringify(sample.geometry)
  const township = { kind: 'cousub', status: 'N', name: 'Creek', shape }
  const city = { kind: 'place', status: 'A', name: 'Example', shape }
  const school = { kind: 'unsd', status: 'E', name: 'Example School District', shape }
  const rows = [township, city, school]
  const boundaries = boundariesAt(center, rows)
  assert.equal(boundaries.limits, 'inside')
  assert.equal(boundaries.municipality, 'Example')
  assert.equal(boundaries.township, 'Creek')
  assert.equal(boundaries.district, school.name)
  assert.equal(boundariesAt(center, [township]).limits, 'outside')
  assert.equal(boundariesAt(center, [city, school]), undefined)
  assert.equal(boundariesAt(center, [...rows, { ...city, name: 'Other' }]).limits, 'check')
  const edge = boundariesAt([-93.99995, 37.00045], rows)
  assert.equal(edge.limits, 'check')
  assert.equal(edge.districtEdge, true)
  assert.equal(edge.district, undefined)
  let requests = 0
  const report = await propertyAt(center, { county: 'Newton', boundaries }, async () => {
    requests++
    return { features: [] }
  })
  assert.equal(requests, 0)
  assert.equal(report.district, school.name)
})
