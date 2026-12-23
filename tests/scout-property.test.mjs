import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { addressWords, matchesAddress } from '../src/desk/address.ts'
import {
  addressChoice,
  factsFor,
  savedAt,
  siteAddress,
  zoneName,
  webAddress,
  dateLabel,
} from '../src/desk/property.ts'
import { distinctPlaces, lookup, identify, searchTerms } from '../server/scout-worker.mjs'
import { mappedFeet, propertyAt } from '../server/scout-property.mjs'
import { permitLines } from '../scripts/scout-building.mjs'

const point = [-93.30314, 37.04254]
const title = '41 W Mt Vernon St, Nixa MO 65714'
const place = { title, point, source: 'Nixa', zoom: 17 }
const vicinity = { county: 'Christian', near: { ...place, feet: 0 } }
const rectangle = ([x, y], r = 0.00025) => [
  [x - r, y - r],
  [x + r, y - r],
  [x + r, y + r],
  [x - r, y + r],
  [x - r, y - r],
]
const box = (point, extra = []) => ({ type: 'Polygon', coordinates: [rectangle(point), ...extra] })
const shape = (properties, geometry = box(point)) => ({ properties, geometry })
const dot = (properties, p = point) => shape(properties, { type: 'Point', coordinates: p })
const reply = (...features) => ({ features })
const lot = shape({ LOT_NUMBER: '23', SUBDIVISION: 'Example' })
const municipal = {
  FULL_ADDRE: '41 W MT VERNON ST',
  POSTAL_COM: 'NIXA',
  ZIP: '65714',
  PARCEL_ID: '001122334455',
}
const snapshot =
  (override = {}) =>
  async (u) => {
    const url = new URL(u)
    const data = {
      School: reply({ attributes: { NAME: 'Example School District' } }),
      Zoning_2026: reply(lot),
      Residential_Structures: reply(shape({ ...municipal, Struc_Type: 'Single Family', Number_Of_Units: 1 })),
      Residential_Building_Permits_2025: reply(
        dot({ Address: '41 West Mount Vernon Street', Date: Date.UTC(2025, 9, 27) }),
      ),
      Lots_and_addresses_Hosted_WFL1: reply(dot(municipal)),
      ...override,
    }
    const item = Object.keys(data).find((k) => url.pathname.includes('/' + k + '/'))
    return item ? data[item] : reply()
  }

test('canonical address search preserves city, ZIP and unit, with an explicit choice for partial input', () => {
  assert.deepEqual(
    addressWords('41 West Mount Vernon Street, Nixa, Missouri 65714-3310, United States'),
    addressWords(title),
  )
  assert.deepEqual(searchTerms('north foo 1 #b'), ['n', 'foo', '1', 'b'])
  assert.deepEqual(searchTerms('a '.repeat(19)), [])
  assert.ok(matchesAddress('41 west mount vernon street nixa', title))
  assert.equal(matchesAddress('41 West Mount Vernon Street Nixa 65444', title), false)
  assert.equal(matchesAddress('41 West Mount Vernon Street', title.replace('St,', 'St Apt A,')), false)
  assert.equal(addressChoice('41 W Mt Vernon', [place]), undefined)
  assert.equal(
    addressChoice('41 W Mt Vernon St', [place, { ...place, title: title.replace('Nixa', 'Springfield') }]),
    undefined,
  )
  assert.equal(
    addressChoice('41 W Mt Vernon St', [place, { ...place, title: title.replace('St,', 'St Apt A,') }]),
    undefined,
  )
  assert.equal(addressChoice('41 W Mt Vernon St Nixa', [place]), place)
})
test('full-text lookup finds full spellings and separate apartments even at one coordinate', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(
    "CREATE TABLE place(source TEXT,k TEXT,label TEXT,x REAL,y REAL,rank INTEGER);CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid')",
  )
  for (const s of [
    '41 W Mt Vernon St Apt A Nixa MO 65714',
    '41 W Mt Vernon St Apt B Nixa MO 65714',
    '41 W Mount Vernon St Apt C Nixa MO 65714',
    '2 W Mt Vernon St Apt 41 Nixa MO 65714',
  ]) {
    db.prepare("INSERT INTO place VALUES('Nixa',?,?,?,?,1)").run(s.toLowerCase(), s, ...point)
  }
  db.exec("INSERT INTO search(search) VALUES('rebuild')")
  assert.equal(lookup(db, '41 West Mount Vernon Street, Nixa Missouri').length, 3)
  assert.equal(
    lookup(db, '41 W Mt Vernon St Unit B, Nixa MO')[0].title,
    '41 W Mt Vernon St Apt B Nixa MO 65714',
  )
  assert.equal(identify(db, [], point).near, null)
  assert.deepEqual(lookup(db, '41 W Mount Vernon St Nixa 65011'), [])
})
test('duplicate map sources collapse only at consistent nearby addresses', () => {
  const osm = { ...place, title: '41 West Mount Vernon Street, Nixa MO', source: 'OpenStreetMap' }
  const unit = { ...place, title: title.replace('St,', 'St Apt 3,') }
  const zip = { ...place, title: title.replace('65714', '65712') }
  const far = { ...place, point: [-93.31, 37] }
  assert.deepEqual(distinctPlaces([place, osm, unit, zip, far]), [place, unit, zip, far])
})
test('only fixed government endpoints receive a coarse box and an allowed set of property fields', async () => {
  const calls = []
  const result = await propertyAt(point, vicinity, async (url) => {
    calls.push(new URL(url))
    return snapshot()(url)
  })
  assert.equal(calls.length, 5)
  for (const u of calls) {
    assert.ok(['services6.arcgis.com', 'tigerweb.geo.census.gov'].includes(u.hostname))
    assert.equal(u.searchParams.get('geometryType'), 'esriGeometryEnvelope')
    assert.equal(u.searchParams.get('where'), '1=1')
    assert.doesNotMatch(u.href, /vernon|65714|93\.30314|37\.04254/i)
    assert.doesNotMatch(u.searchParams.get('outFields'), /\*|own|email|phone|contact|user|mail/i)
  }
  assert.equal(result.parcel, '001122334455')
  assert.equal(result.district, 'Example School District')
  assert.equal(result.permit, '2025-10-27')
  assert.equal(result.lot.number, '23')
  assert.equal(result.building.type, 'Single Family')
  assert.equal(result.building.units, 1)
})
test('a loose pin, nearby property, or ambiguous address cannot inherit parcel or permit fields', async () => {
  for (const near of [
    null,
    { ...vicinity.near, feet: 4 },
    { ...vicinity.near, point: [point[0] + 0.0005, point[1]] },
    { ...vicinity.near, title: '41 E Mt Vernon St, Nixa MO 65714' },
  ]) {
    const r = await propertyAt(point, { county: 'Christian', near }, snapshot())
    assert.equal(r.parcel, undefined)
    assert.equal(r.building, undefined)
    assert.equal(r.permit, undefined)
    assert.equal(r.lot.number, '23')
  }
  const r = await propertyAt(
    point,
    vicinity,
    snapshot({
      Lots_and_addresses_Hosted_WFL1: reply(dot(municipal), dot({ ...municipal, PARCEL_ID: '1122222' })),
      Residential_Structures: reply(
        shape({ ...municipal, Struc_Type: 'House' }),
        shape({ ...municipal, Struc_Type: 'Duplex' }),
      ),
      Residential_Building_Permits_2025: reply(
        dot({ Address: '41 W Mt Vernon St', Date: Date.UTC(2025, 0, 2) }, [point[0] + 0.0003, point[1]]),
      ),
    }),
  )
  assert.equal(r.parcel, undefined)
  assert.equal(r.building, undefined)
  assert.equal(r.permit, undefined)
})
test('partial records stay missing and failed calls leave independent sources available', async () => {
  const result = await propertyAt(point, vicinity, async (url) => {
    if (url.includes('/School/')) throw Error('source interrupted')
    if (url.includes('Residential_Structures')) return { features: [null] }
    if (url.includes('Lots_and_addresses'))
      return { features: [dot(municipal)], properties: { exceededTransferLimit: true } }
    return snapshot()(url)
  })
  assert.equal(result.parcel, undefined)
  assert.equal(result.permit, '2025-10-27')
  assert.deepEqual(result.missing, ['building', 'parcel', 'school'])
  await assert.rejects(propertyAt([0, 0], vicinity, snapshot()), /Outside/)
})
test('area uses full polygons, subtracts holes, handles multipolygons and refuses invalid rings', () => {
  const full = mappedFeet(point, box(point))
  assert.ok(full > 25000 && full < 28000)
  const small = rectangle(point, 0.000125)
  assert.ok(Math.abs(mappedFeet(point, box(point, [small])) - full * 0.75) < 12)
  assert.ok(
    Math.abs(
      mappedFeet(point, {
        type: 'MultiPolygon',
        coordinates: [[rectangle(point)], [rectangle([point[0] + 0.001, point[1]])]],
      }) -
        full * 2,
    ) < 12,
  )
  assert.equal(mappedFeet(point, { type: 'Polygon', coordinates: [small.slice(1)] }), undefined)
})
test('the old Springfield file must agree on street and polygon and cannot supply fabricated zero values', async () => {
  const p = [-93.28, 37.2]
  const where = {
    county: 'Greene',
    near: { title: '18 E Example Rd, Springfield, MO 65802', source: 'Springfield', feet: 0, point: p },
  }
  const attrs = {
    PROPADR: '18 E EXAMPLE ROAD',
    PIN: '012345678900',
    ACRES: 0.223999998,
    YRBLT: 1902,
    YRREMOD: 2025,
    STORIES: 1.5,
    RMBED: 0,
    SFLA: 1320,
    FIXBATH: 1,
    SALEDT: Date.UTC(2025, 1, 4),
    OWN1: 'forbidden',
  }
  const data = (...features) => snapshot({ City_of_Springfield_Parcels___Existing: reply(...features) })
  const r = await propertyAt(p, where, data(shape(attrs, box(p))))
  assert.equal(r.history.acres, 0.224)
  assert.equal(r.history.living, 1320)
  assert.equal(r.history.built, 1902)
  assert.equal(r.history.sale, undefined)
  assert.equal(r.history.beds, undefined)
  assert.equal(r.history.remodeled, undefined)
  assert.doesNotMatch(JSON.stringify(r), /forbidden|OWN1/)
  for (const rows of [
    [shape({ ...attrs, PROPADR: '19 E EXAMPLE RD' }, box(p))],
    [shape(attrs, box(point))],
    [shape(attrs, box(p)), shape(attrs, box(p))],
  ]) {
    assert.equal((await propertyAt(p, where, data(...rows))).history, undefined)
  }
})
test('saved units and private notes never become third-party links or another unit’s report', () => {
  const a = { id: 3, title: '1 E St Apt A, Nixa MO', pin: point, notes: 'Private' }
  const b = { ...a, title: '1 E St Apt B, Nixa MO', id: 4 }
  const selected = { ...place, title: b.title }
  assert.equal(savedAt({}, [a], selected), undefined)
  assert.equal(savedAt({}, [a, b], selected), b)
  const facts = {
    matched: a.title,
    county: 'Christian',
    district: 'West',
    parcel: '900',
    permits: [{}],
    building: { type: 'House' },
    missing: [],
  }
  const trimmed = factsFor(selected, facts)
  assert.equal(trimmed.district, 'West')
  assert.equal(trimmed.parcel, undefined)
  assert.equal(trimmed.permits, undefined)
  assert.equal(trimmed.building, undefined)
  assert.equal(siteAddress({ ...place, title: 'Private note', saved: a }), undefined)
  assert.equal(new URL(webAddress(title)).hostname, 'www.google.com')
  assert.equal(dateLabel('2026-01-01'), 'Jan 1, 2026')
  assert.equal(zoneName('CC', 'Nixa'), 'City center (CC)')
  assert.equal(zoneName('CC', 'Springfield'), 'Center city (CC)')
  assert.equal(zoneName('CC', 'Other'), 'CC')
})
test('Nixa monthly reports retain only building permit references, never applicants or loose ranges', () => {
  const header =
    'Permit        Type                   Address                  Applicant               Issued'
  const row =
    'RNC26-0011    Res New Construction   405 W TEST ST            Sample Applicant        03/27/2026'
  const raw = [
    header,
    row,
    row.replace('405 W TEST ST  ', '405-408 W TEST ST'),
    row.replace('405 W TEST ST', '             '),
    row.replace('RNC', 'XYZ'),
  ].join('\n')
  assert.deepEqual(permitLines(raw, 2), [
    { street: '405 w test st', id: 'RNC26-0011', month: 2, type: 'New home', page: 1 },
  ])
})

test('a building measurement requires one outline around the point with room at the edges', async (t) => {
  const { buildingAt } = await import('../server/scout-property.mjs')
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE VIRTUAL TABLE outline USING rtree(id,west,east,south,north,+source TEXT,+shape TEXT)')
  const add = (p, shape) =>
    db
      .prepare('INSERT INTO outline VALUES(NULL,?,?,?,?,?,?)')
      .run(p[0] - 0.002, p[0] + 0.002, p[1] - 0.002, p[1] + 0.002, 'OpenStreetMap', JSON.stringify(shape))
  assert.equal(buildingAt(point, db), undefined)
  add(point, box(point))
  const r = buildingAt(point, db)
  assert.ok(r.sqft >= 26000 && r.sqft <= 27000)
  assert.equal(r.source, 'OpenStreetMap')
  assert.equal(buildingAt([point[0] + 0.000249, point[1]], db), undefined)
  assert.equal(buildingAt([point[0] + 0.0003, point[1]], db), undefined)
  add(point, box(point))
  assert.equal(buildingAt(point, db), undefined)
})
