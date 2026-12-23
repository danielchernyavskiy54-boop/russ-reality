import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { deflateSync } from 'node:zlib'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { civicLayers, filingAt, lotSuggestions, recordsIndex } from '../server/scout-records.mjs'
import { addressChoice, factsFor, siteAddress } from '../src/desk/property.ts'
import { lotUnderPin, regionIndex } from '../server/scout-region.mjs'
import { distinctPlaces } from '../server/scout-worker.mjs'
import { olderPermits, matchPermits } from '../scripts/scout-permit-history.mjs'
import { permitLines } from '../scripts/scout-building.mjs'

const pin = [-93, 37],
  boundary = [-93.001, 37]
const box = {
  type: 'Polygon',
  coordinates: [
    [
      [-93.001, 36.999],
      [-92.999, 36.999],
      [-92.999, 37.001],
      [-93.001, 37.001],
      [-93.001, 36.999],
    ],
  ],
}
const packed = (g) => deflateSync(JSON.stringify(g))
const area = { limits: 'inside', municipality: 'Republic' }
const zone = {
  source: 'republic-zone',
  kind: 'zone',
  info: JSON.stringify({ city: 'Republic', code: 'R1-M', description: 'Single family' }),
  exact: packed(box),
  outline: packed(box),
}
const water = {
  ...zone,
  source: 'epa',
  kind: 'water',
  info: JSON.stringify({ name: 'Sample water system', estimated: true }),
}

test('An exact street ranks above a similar federal match, without hiding another full match', () => {
  const other = { title: '100 W Test St, Example, MO 65536', source: 'US DOT', point: pin, zoom: 17 }
  const city = {
    ...other,
    title: '100 Test St, Example, MO 65536',
    source: 'Lebanon GIS',
    point: [-93.022, 37],
  }
  const second = { ...city, point: [-93.012, 37] }
  const query = '100 Test Street Example MO 65536'
  const results = distinctPlaces([other, city, second], query)
  assert.deepEqual(results, [city, second, other])
  assert.equal(addressChoice(query, results), undefined)
  assert.deepEqual(distinctPlaces([other, city], '100'), [other, city])
})

test('The Monett map separates Barry and Lawrence, preserves IDs and ignores unverified editions', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'scout-county-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const db = new DatabaseSync(join(directory, 'lots.sqlite'))
  db.exec(
    'PRAGMA user_version=1; CREATE TABLE source(layer,edition,count); CREATE TABLE area(id,west,east,south,north,layer,feature); CREATE TABLE building_check(id,inside,edge)',
  )
  const ids = { barry: '01-1.0-01-000-001-0001.000', lawrence: '011001000001001000' }
  for (const [n, [key, parcel]] of Object.entries(ids).entries()) {
    db.prepare('INSERT INTO source VALUES(?,?,1)').run(key, 1796218160938)
    db.prepare('INSERT INTO area VALUES(?,-94,-92,36,38,?,?)').run(
      n + 1,
      key,
      packed({ properties: { parcel, assessed: 2000 }, geometry: box }),
    )
  }
  db.prepare('INSERT INTO source VALUES(?,?,1)').run('newton', 1)
  db.close()
  const finder = regionIndex(directory)
  try {
    for (const county of ['Barry', 'Lawrence']) {
      const lot = finder.at(pin, county, null)
      assert.equal(lot.layer, county.toLowerCase())
      assert.equal(lot.parcel, ids[lot.layer])
      assert.equal(lot.filing, undefined)
      assert.equal(finder.at(boundary, county), undefined)
    }
    assert.equal(finder.at(pin, 'Newton'), undefined)
    assert.equal(finder.at(pin, 'Christian'), undefined)
  } finally {
    finder.close()
  }
})

test('Local zoning requires the right town and conflicting plats are withheld', () => {
  for (const [key, city] of [
    ['monett', 'Monett'],
    ['grove', 'Mountain Grove'],
    ['battlefield', 'Battlefield'],
    ['lebanon', 'Lebanon'],
    ['nevada', 'Nevada'],
  ]) {
    const layer = { ...zone, source: key + '-zone', info: JSON.stringify({ city, code: 'R-1' }) }
    const town = { limits: 'inside', municipality: city }
    assert.equal(civicLayers(pin, [layer], town)[0].available, true)
    assert.equal(civicLayers(pin, [layer], area)[0].available, false)
  }
  const one = {
    ...zone,
    source: 'joplin-plat',
    kind: 'plat',
    info: JSON.stringify({ city: 'Joplin', name: 'Example', year: 1909 }),
  }
  const two = {
    ...one,
    source: 'jasper-plat',
    info: JSON.stringify({ city: 'Jasper County', name: 'Different plat' }),
  }
  assert.equal(civicLayers(pin, [one], area)[0].year, 1909)
  assert.equal(civicLayers(pin, [one, two], area)[0].available, false)
})

test('A city point can identify an address. A parcel or street guess cannot.', () => {
  for (const source of ['Lebanon GIS', 'Monett GIS']) {
    const title = '100 Test Street, Example, MO 65536'
    assert.equal(siteAddress({ title, source, point: pin }), title)
    assert.equal(siteAddress({ title, source: 'Parcel map', point: pin }), undefined)
    assert.equal(siteAddress({ title, source: 'Census street', point: pin }), undefined)
  }
})

test('Zoning requires agreement with the city boundary and any live result, including holes', () => {
  const z = civicLayers(pin, [zone], area)
  assert.equal(z[0].value, 'R1-M')
  assert.equal(z[0].shapes.length, 1)
  for (const rows of [[zone, zone], [zone]]) {
    const row = civicLayers(pin, rows, rows.length === 1 ? { ...area, municipality: 'Nixa' } : area)[0]
    assert.equal(row.available, false)
    assert.deepEqual(row.shapes, [])
  }
  assert.equal(civicLayers(boundary, [zone], area)[0].available, false)
  assert.equal(
    civicLayers(pin, [zone], area, { available: true, value: 'Another', note: 'Republic zoning' })[0]
      .available,
    false,
  )
  assert.equal(civicLayers(pin, [zone], { limits: 'check' })[0].available, false)
  const hole = {
    ...box,
    coordinates: [...box.coordinates, box.coordinates[0].map(([x, y]) => [(x - 93) / 2, (y + 37) / 2])],
  }
  assert.deepEqual(civicLayers(pin, [{ ...zone, exact: packed(hole) }], area), [])
})
test('A simplified display shape never determines water service or zoning', () => {
  const other = { ...box, coordinates: [box.coordinates[0].map(([x, y]) => [x + 0.05, y])] }
  assert.deepEqual(civicLayers(pin, [{ ...water, exact: packed(other) }], area), [])
  const [result] = civicLayers(pin, [{ ...water, outline: packed(other) }], area)
  assert.equal(result.estimated, true)
  assert.deepEqual(result.shapes, [])
  assert.match(result.note, /estimated/)
  assert.equal(civicLayers([-93.0009, 37], [water], area)[0].available, false)
  assert.equal(civicLayers(pin, [water, water], area)[0].available, false)
  assert.equal(
    civicLayers(pin, [{ ...water, info: JSON.stringify({ name: 'Test', estimated: false }) }], area)[0]
      .estimated,
    false,
  )
  assert.deepEqual(civicLayers(pin, [{ ...water, source: 'unknown' }], area), [])
})
test('Only one lot with a valid ID may supply details. Never expose its raw fields', () => {
  const p = {
    parcel: '10001000',
    acres: 0.48,
    assessed: 13000,
    situs: '123 N TEST ST',
    acquired: '2021-07-21',
    book: '0101',
    page: '13',
    name: 'not a field',
    phone: 'hidden',
  }
  const row = { geometry: box, properties: p }
  const addr = '123 North Test Street, Neosho MO 64850'
  assert.deepEqual(lotUnderPin('newton', pin, [row], addr).filing, {
    assessed: 13000,
    acquired: '2021-07-21',
    acres: 0.48,
    deed: 'Book 0101, page 13',
    match: 'address',
  })
  assert.equal(lotUnderPin('newton', pin, [row], null).filing.match, 'pin')
  assert.equal(lotUnderPin('newton', pin, [row]).filing, undefined)
  assert.deepEqual(lotUnderPin('newton', pin, [row], '123 S TEST ST').filing, { match: 'street' })
  assert.deepEqual(lotUnderPin('newton', [-93.00099, 37], [row], addr).filing, { match: 'edge' })
  assert.equal(lotUnderPin('newton', pin, [row, row], addr), undefined)
  assert.equal(lotUnderPin('newton', pin, [{ ...row, properties: { assessed: 13 } }], null).filing, undefined)
  assert.equal(filingAt('mcdonald', pin, box, { acquired: '2024-11-02', assessed: -5 }, null), undefined)
  assert.equal(
    filingAt('newton', pin, box, { acquired: '2022-02-30', book: '0000', page: '0000' }, null),
    undefined,
  )
  assert.deepEqual(
    filingAt('jasper', pin, box, { saleLabel: '01-JUL-02', taxDistrict: 72, price: 71 }, null),
    { match: 'pin', saleLabel: '01-JUL-02', taxDistrict: 72 },
  )
})

test('Permit history keeps only a unique exact address and the issue month, including a mislabeled PDF', () => {
  const block =
    'PROJECT: 123456 - EXAMPLE       TYPE: DEM DEMOLITION\nPROPERTY:        415 W SAMPLE ST\nAPPLIED DATE: 1/20/2022 ISSUED DATE:  2/18/2022   EXPIRATION DATE:  6/18/2022\nCONTRACTOR: Unlisted\n'
  const permit = olderPermits(block)
  assert.deepEqual(permit, [
    { street: '415 w sample st', month: '2022-02', id: '123456', page: 1, type: 'Demolition' },
  ])
  assert.deepEqual(olderPermits(block.replace('2/18/2022', '2/31/2022')), [])
  const labels = ['415 West Sample St, Nixa MO 65714']
  const r = { ...permit[0], file: '2022-01' }
  assert.equal(matchPermits([r, { ...r, file: '2022-02' }], labels)[0].file, '2022-02')
  assert.deepEqual(matchPermits([r], labels.concat(labels)), [])
  assert.deepEqual(matchPermits([r, { ...r, street: '88 e test st' }], labels), [])
  const header =
    'Permit        Type                   Address                    Applicant              Issued'
  const line = 'RALT24-0001   Res Alteration         415 W SAMPLE ST          PERSON'
  assert.equal(permitLines(header + '\n' + line, '2024-11')[0].street, '415 w sample st')
  assert.equal(
    permitLines(header + '\n' + line.replace('415 W SAMPLE ST', '415-418 SAMPLE '), '2024-11').length,
    0,
  )
})

test('Parcel lookup preserves leading zeros, lists counties and never chooses a person or an address', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(
    "CREATE TABLE lot(number,code,county,x,y);CREATE TABLE road(house,k,street,city,county,zip,x,y);INSERT INTO lot VALUES ('00112233','00-112233','Newton',-93,37),('00112233','00-112233','Jasper',-93.5,37);INSERT INTO road VALUES ('123','n test st','N Test St','Neosho','Newton','64850',-93,37)",
  )
  const byID = lotSuggestions(db, '00-112233')
  assert.deepEqual(
    byID.map((p) => p.title),
    ['00-112233, Jasper County MO', '00-112233, Newton County MO'],
  )
  assert.deepEqual(lotSuggestions(db, '112233'), [])
  assert.deepEqual(lotSuggestions(db, '123 South Test Street'), [])
  assert.deepEqual(lotSuggestions(db, '123 N Test St 64851'), [])
  const [p] = lotSuggestions(db, '123 N Test Street Neosho')
  assert.equal(p.source, 'Parcel map')
  assert.equal(addressChoice(p.title, [p]), undefined)
  const facts = factsFor(p, {
    county: 'Newton',
    matched: p.title,
    nixaOwner: 'do not attach',
    organizations: [{ name: 'not here' }],
    missing: [],
    reference: { layer: 'newton', parcel: '321321321' },
  })
  assert.equal(siteAddress(p, facts), undefined)
  assert.equal(facts.nixaOwner, undefined)
  assert.equal(facts.organizations, undefined)
  assert.equal(facts.reference.parcel, '321321321')
})
test('A private offline inspection can show an outline and Nixa reports only at a verified address', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rr-civic-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.equal(recordsIndex(dir), undefined)
  const db = new DatabaseSync(join(dir, 'records.sqlite'))
  db.exec(
    'PRAGMA user_version=1;CREATE TABLE area(west,east,south,north,id,source,kind,info,exact,outline);CREATE TABLE report(label,items)',
  )
  const label = '101 Example St, Nixa MO 65714'
  const item = {
    url: 'https://www.nixa.com/wp-content/uploads/2025/01/December-2024-Report.pdf#page=4',
    type: 'Solar',
    period: '2024-12',
    id: 'SLR24-0011',
  }
  db.prepare('INSERT INTO report VALUES (?,?)').run(label, JSON.stringify([item]))
  db.close()
  const index = recordsIndex(dir)
  t.after(() => index.close())
  const get = (county, source, feet = 0) => {
    const report = { layers: [{ key: 'lots', value: 'Unavailable', available: false, shapes: [] }] }
    const facts = { matched: label, reference: { layer: 'nixa', outline: box.coordinates }, permits: [{}] }
    index.add(pin, { county, near: { source, feet, title: label } }, report, facts)
    return { facts, report }
  }
  const { facts, report } = get('Christian', 'Nixa')
  assert.deepEqual(facts.permitHistory, [item])
  assert.equal(facts.permits, undefined)
  assert.equal(report.layers.length, 1)
  assert.equal(report.layers[0].available, true)
  assert.equal(get('Greene', 'Nixa').facts.permitHistory, undefined)
  assert.equal(get('Christian', 'Nixa', 10).facts.permitHistory, undefined)
  assert.equal(get('Christian', 'US DOT').facts.permitHistory, undefined)
})
