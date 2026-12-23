import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { buildCountyIndex } from '../scripts/scout-counties.mjs'
import { countyAdvice, uniqueAddresses, validCountyIndex } from '../src/desk/county.ts'
import { checkOwner, ownerIndex } from '../src/desk/ownerMatch.ts'
import { emptyOwner, locationFields } from '../src/desk/ownerRecords.ts'

function index(points) {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec(
      "CREATE TABLE info (k,v); INSERT INTO info VALUES ('indexDate','2026-12-20'),('springfield','Notice');CREATE TABLE county(name,shape);CREATE TABLE place(x,y,label,rank,source)",
    )
    const area = (name, l, r) =>
      db.prepare('INSERT INTO county VALUES (?,?)').run(
        name,
        JSON.stringify({
          type: 'Polygon',
          coordinates: [
            [
              [l, 0],
              [r, 0],
              [r, 5],
              [l, 5],
              [l, 0],
            ],
          ],
        }),
      )
    area('Christian', 0, 5)
    area('Greene', 5, 10)
    area('Other', 9, 12)
    const add = db.prepare('INSERT INTO place VALUES (?,?,?,?,?)')
    for (const [label, x, y = 3, src = 'Nixa', rank = 1] of points) add.run(x, y, label, rank, src)
    return JSON.parse(JSON.stringify(buildCountyIndex(db)))
  } finally {
    db.close()
  }
}
const loc = (street, zip = '65714') => street + ', Nixa, MO ' + zip
test('a single mapped address suggests a county, independent of the name and postal town', () => {
  const data = index([
    [loc('15 North Fiction Road'), 2],
    [loc('15 N Fiction Rd'), 2],
    [loc('17 N Fiction Rd'), 7, 3, 'Springfield'],
    [loc('22 Cedar St Apt 1'), 3],
  ])
  assert.equal(data.count, 3)
  assert.equal(validCountyIndex(data), true)
  const q = { ...emptyOwner, ...locationFields('15 N. Fiction Rd, Nixa'), owner: 'Test Name' }
  const idx = ownerIndex([], [])
  const before = checkOwner(idx, q)
  assert.deepEqual(countyAdvice(data, q), { county: 'Christian' })
  assert.deepEqual(countyAdvice(data, locationFields(loc('17 North Fiction Road'))), { county: 'Greene' })
  assert.deepEqual(countyAdvice(data, locationFields('22 Cedar St, Nixa')), {})
  assert.deepEqual(countyAdvice(data, locationFields('22 Cedar St Apt 2, Nixa')), {})
  assert.deepEqual(countyAdvice(data, locationFields('22 Cedar St Apt 1, Nixa')), { county: 'Christian' })
  assert.equal(q.county, '')
  assert.deepEqual(checkOwner(idx, q), before)
  assert.equal(before.status, 'missing')
  assert.doesNotMatch(JSON.stringify(data), /owner|latitude|longitude|parcel|person|phone|email/i)
})
test('shared pins, incomplete pairs, conflicting coordinates or ZIPs, edges and overlaps stay manual', () => {
  const data = index([
    [loc('1 Pine St'), 1],
    [loc('2 Pine St'), 1],
    [loc('3 Pine St'), 2],
    ['Incomplete', 2],
    [loc('4 Pine St'), 3],
    [loc('4 Pine St'), 4],
    [loc('6 Pine St'), 5],
    [loc('7 Pine St'), 9.5],
    [loc('8 Pine St'), 8],
    [loc('8 Pine St', '65804'), 8],
    [loc('9 Pine St'), 11],
    [loc('10 Pine St'), 2, 3, 'Not an address layer'],
    [loc('11 Pine St'), 4, 2, 'Springfield', 0],
  ])
  assert.equal(data.count, 0)
  assert.equal(validCountyIndex(data), false)
  assert.deepEqual(data.streets, {})
})
test('a conflicting county or ZIP is flagged without overwriting the record', () => {
  const data = index([[loc('18 Pine St'), 1]])
  const row = locationFields(loc('18 Pine St'))
  const zip = countyAdvice(data, { ...row, zip: '65804' })
  assert.equal(zip.county, undefined)
  assert.match(zip.issue, /ZIP/)
  const diff = countyAdvice(data, { ...row, county: 'Greene County' })
  assert.equal(diff.county, undefined)
  assert.match(diff.issue, /county/)
  for (const input of [
    '18 Pine St, Springfield',
    '18 Pine St',
    '18 Pine St, Nixa, KS 65714',
    'P.O. Box 18, Nixa',
    '18 N Pine St, Nixa',
    '18 Pine St #2, Nixa',
  ]) {
    assert.deepEqual(countyAdvice(data, locationFields(input)), {})
  }
  assert.deepEqual(countyAdvice(null, row), {})
  assert.deepEqual(countyAdvice(data, { ...row, county: 'Christian County, MO' }), { county: 'Christian' })
})

test('walks merge duplicate addresses while keeping distinct ZIPs, units and named checks', () => {
  const row = { ...emptyOwner, ...locationFields(loc('15 North Fiction Road')) }
  const rows = [
    row,
    { ...row, address: '15 N. Fiction Rd' },
    { ...row, zip: '65804' },
    { ...row, address: '15 N Fiction Road Unit 2' },
    { ...row, owner: 'Test Owner' },
    { ...row, parcel: '01' },
    { ...row, owner: 'Test Owner' },
  ]
  assert.deepEqual(uniqueAddresses(rows), [row, ...rows.slice(2)])
})
