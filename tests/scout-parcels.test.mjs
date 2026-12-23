import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { deflateSync } from 'node:zlib'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parcelIndex } from '../server/scout-parcels.mjs'
import { propertyAt, taneyMatch } from '../server/scout-property.mjs'
import { factsFor } from '../src/desk/property.ts'

const point = [-93.22, 36.64]
const shape = (p, props, off = 0) => {
  const x = p[0] + off,
    y = p[1],
    r = 0.0004
  return {
    properties: props,
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x - r, y - r],
          [x + r, y - r],
          [x + r, y + r],
          [x - r, y + r],
          [x - r, y - r],
        ],
      ],
    },
  }
}
const full = '500 West Example Street, Branson, MO 65616'
const nearby = { county: 'Taney', near: { source: 'US DOT', title: full, feet: 0, point } }
const parcel = '00-0.0-01-011-001-001.005'
const p = {
  OBJECTID: 125,
  PropertyNumber: parcel,
  uniformparcel_key: parcel,
  SitusAddress: '500 W EXAMPLE ST',
  AssessedTotal: 19000,
  DateRecord: '2023-10-09',
  subdivision: 'Example',
  acres: 0.65,
}
const official = { ...p, OwnerName: 'Example City', MAddress1: 'Ignored', phone: 'Ignored' }
const blank = async () => ({ features: [] })
const at =
  (...items) =>
  (k) =>
    k === 'taney' ? { features: items } : undefined
const row = (a) => async () => ({ features: [{ attributes: a }] })
test('one map reference uses only a fixed public layer and one verified ID', async () => {
  let hits = 0
  const data = await propertyAt(point, nearby, blank, at(shape(point, p)), async (url) => {
    hits++
    const q = new URL(url)
    assert.equal(q.host, 'services2.arcgis.com')
    assert.equal(q.searchParams.get('objectIds'), '125')
    assert.equal(q.searchParams.get('returnGeometry'), 'false')
    assert.equal(q.searchParams.get('outFields'), 'OBJECTID,PropertyNumber,SitusAddress,OwnerName')
    assert.ok(!url.includes('Example') && !url.includes('500') && !url.includes('Branson'))
    return row(official)()
  })
  assert.equal(hits, 1)
  assert.deepEqual(data.taney, {
    parcel,
    assessed: 19000,
    owner: 'Example City',
    acres: 0.65,
    recorded: '2023-10-09',
    subdivision: 'Example',
  })
  assert.equal(data.parcelOutline.length, 1)
  assert.doesNotMatch(JSON.stringify(data), /Ignored|MAddress1/)
  assert.equal(factsFor({ title: '500 W Example St Unit 2', source: 'US DOT' }, data).taney, undefined)
})
test('no lookup for neighboring parcels, wrong side, missing unit, doubtful pin or conflicting IDs', async () => {
  let calls = 0
  for (const [v, layer] of [
    [nearby, at(shape(point, p), shape(point, p))],
    [nearby, at(shape(point, p, 0.005))],
    [nearby, at(shape(point, { ...p, SitusAddress: '500 E EXAMPLE ST' }))],
    [nearby, at(shape(point, { ...p, SitusAddress: '500 W EXAMPLE ST APT 2' }))],
    [nearby, at(shape(point, { ...p, uniformparcel_key: '0000' }))],
    [{ ...nearby, near: { ...nearby.near, feet: 4 } }, at(shape(point, p))],
    [{ ...nearby, near: null }, at(shape(point, p))],
    [{ ...nearby, county: 'Stone' }, at(shape(point, p))],
  ]) {
    const d = await propertyAt(point, v, blank, layer, async () => {
      calls++
      return row(official)()
    })
    assert.equal(d.taney, undefined)
    assert.equal(d.parcelOutline, undefined)
  }
  assert.equal(calls, 0)
})
test('changed or suppressed owner fields never replace the locally matched data', async () => {
  for (const update of [
    { OBJECTID: 42 },
    { PropertyNumber: parcel + '9' },
    { SitusAddress: '500 E Example St' },
    { OwnerName: 'CONFIDENTIAL' },
    { OwnerName: 'Name Withheld' },
    { OwnerName: '***' },
    { OwnerName: 'someone@example.net' },
  ]) {
    const d = await propertyAt(point, nearby, blank, at(shape(point, p)), row({ ...official, ...update }))
    assert.equal(d.taney.parcel, parcel)
    assert.equal(d.taney.owner, undefined)
  }
  const failure = await propertyAt(point, nearby, blank, at(shape(point, p)), async () => {
    throw Error('Unavailable')
  })
  assert.equal(failure.taney.assessed, 19000)
  assert.deepEqual(failure.missing, ['taneyName'])
  assert.equal((await propertyAt(point, nearby, blank)).taney, undefined)
})
test('use valid reference dates, never invent prices, zero acre areas or future transfers', () => {
  for (const v of ['2025-02-29', '0000-00-00', '2099-10-01', '2026-12-04', null]) {
    const result = taneyMatch({ ...p, AssessedTotal: 0, DateRecord: v, acres: -1 }, p.SitusAddress)
    assert.equal(result.recorded, undefined)
    assert.equal(result.acres, undefined)
    assert.equal(result.assessed, undefined)
  }
})
test('historical Springfield values are consistent with totals and never include the historical owner', async () => {
  const pt = [-93.3, 37.22]
  const vicinity = {
    county: 'Greene',
    near: { source: 'Springfield', point: pt, title: '150 East Example Avenue, Springfield MO', feet: 0 },
  }
  const props = {
    PIN: '012345678901',
    PROPADR: '150 E Example Ave',
    OWN1: 'Old Name',
    P_VALASM3: 19000,
    P_VALAPR3: 100000,
    TOTASDLAND: 3800,
    TOTASDBLDG: 15200,
    TOTLAND: 20000,
    TOTBLDG: 80000,
  }
  const read = async (change) => {
    const result = await propertyAt(
      pt,
      vicinity,
      async (url) => {
        assert.ok(!url.includes('City_of_Springfield_Parcels'))
        return blank()
      },
      (k) => (k === 'history' ? { features: [shape(pt, { ...props, ...change })] } : undefined),
    )
    assert.doesNotMatch(JSON.stringify(result), /Old Name/)
    return result.history
  }
  const first = await read({})
  assert.equal(first.assessed, 19000)
  assert.equal(first.appraised, 100000)
  const changed = await read({ P_VALASM3: 9999, TOTBLDG: null })
  assert.equal(changed.assessed, undefined)
  assert.equal(changed.appraised, undefined)
})
test('read-only spatial file rejects unreviewed versions and only returns nearby layers', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'scout-db-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.equal(parcelIndex(dir), undefined)
  const db = new DatabaseSync(join(dir, 'parcels.sqlite'))
  db.exec(
    "PRAGMA user_version=1;CREATE VIRTUAL TABLE area USING rtree(id,west,east,south,north,+layer TEXT,+feature BLOB);CREATE TABLE source(layer,edition,rows,indexed);INSERT INTO source VALUES('sgf',1689776707640,1,1),('nixa',1792681613701,1,1),('taney',1,1,1)",
  )
  assert.throws(() => parcelIndex(dir), /editions/)
  db.exec("UPDATE source SET edition=1796337473515 WHERE layer='taney'")
  const item = shape(point, p)
  db.prepare("INSERT INTO area VALUES(NULL,-93.221,-93.219,36.639,36.641,'taney',?)").run(
    deflateSync(JSON.stringify(item)),
  )
  db.close()
  const layer = parcelIndex(dir)
  try {
    assert.deepEqual(layer.at('taney', point), { features: [item] })
    assert.deepEqual(layer.at('taney', [-93.3, 37.22]), { features: [] })
    assert.deepEqual(layer.at('parcel', point), { features: [] })
    assert.equal(layer.at('school', point), undefined)
    assert.throws(() => layer.at('taney', [0, 0]), /Outside/)
  } finally {
    layer.close()
  }
})
