import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import {
  contactBlocked,
  countyTaxLookup,
  relatedLeads,
  sameProperty,
  factsFor,
  officePhone,
  siteAddress,
} from '../src/desk/property.ts'
import { directoryAt, directoryIndex, premisesAddress, publicOffice } from '../server/scout-directory.mjs'
import { identify, lookup } from '../server/scout-worker.mjs'
import { jasperMatch, propertyAt } from '../server/scout-property.mjs'

const point = [-93.31, 37.04]
const title = '24 E Example St Ste 9, Nixa MO 65714'
test('the Greene tax link accepts only an official parcel format, never a name, URL or note', () => {
  assert.equal(
    countyTaxLookup('Greene', '881313303009'),
    'https://greenemo.devnetwedge.com/search/quick?q=881313303009',
  )
  for (const input of ['123456789012', '123456', '2 Example Street', '881313303009&x=1', undefined])
    assert.equal(countyTaxLookup('Greene', input), undefined)
  assert.equal(countyTaxLookup('Stone', '881313303009'), undefined)
})
const pin = { title, point, source: 'Nixa' }
const venue = {
  name: 'Example City Hall',
  website: 'www.city.gov',
  phone: '4177253785',
  email: 'info@city.gov',
}

test('a public listing requires the same street, direction and unit in the same city', () => {
  const addr = premisesAddress(title)
  assert.deepEqual(addr, { key: '24 e example st ste 9|nixa', zip: '65714' })
  assert.deepEqual(premisesAddress('24 East Example Street #9, Nixa, MO 65714'), addr)
  assert.notEqual(premisesAddress(title.replace('Ste 9', 'Ste 2')).key, addr.key)
  assert.notEqual(premisesAddress(title.replace(' E ', ' W ')).key, addr.key)
  assert.equal(premisesAddress('24 Example St, Polk County, MO'), undefined)
  assert.equal(premisesAddress('24 Example St'), undefined)
})
test('public directory exposes only display fields and same-domain role inboxes', () => {
  assert.deepEqual(
    publicOffice({ ...venue, providers: 'not for the browser', owner: 'ignored', official: 1 }),
    { ...venue, official: true },
  )
  for (const website of [
    'https://bad.net',
    'a.gov@evil.org',
    '127.0.0.1',
    'localhost',
    'city.gov/redirect',
    'city.gov?query',
    'city.gov:443',
    '<x>.org',
    'gmail.com',
    'xn--pple-43d.net',
  ]) {
    const result = publicOffice({ ...venue, website })
    assert.equal(result.website, undefined)
    assert.equal(result.email, undefined)
  }
  for (const email of [
    'a.person@city.gov',
    'info@city.gov.evil',
    'info@other.gov',
    'info@city.gov?bcc=bad',
    'support@@city.gov',
  ]) {
    assert.equal(publicOffice({ ...venue, email }).email, undefined)
  }
  assert.equal(publicOffice({ ...venue, phone: '4175550110' }).phone, undefined)
  assert.equal(publicOffice({ ...venue, name: 'contact@example.net' }), undefined)
  assert.deepEqual(officePhone('4172766700x3'), {
    href: 'tel:+14172766700;ext=3',
    label: '(417) 276-6700 ext. 3',
  })
})
test('an assessor is a county contact, office occupants require exact indexed coordinates and label', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(
    "CREATE TABLE assessor(county,phone,collector,email);INSERT INTO assessor VALUES('Christian','4175824310','4175824330','assessor@christiancountymo.gov');CREATE TABLE office(label,x,y,name,phone,website,email,official)",
  )
  db.prepare('INSERT INTO office VALUES(?,?,?,?,?,?,?,?)').run(
    title,
    ...point,
    venue.name,
    venue.phone,
    venue.website,
    venue.email,
    0,
  )
  const data = { county: 'Christian', matched: title }
  directoryAt(db, data, pin)
  assert.deepEqual(data.organizations, [venue])
  assert.equal(data.assessor, '4175824310')
  assert.equal(data.collector, '4175824330')
  assert.equal(data.assessorEmail, 'assessor@christiancountymo.gov')
  for (const testPin of [
    undefined,
    { ...pin, title: title + '2' },
    { ...pin, point: [point[0] + 0.00001, point[1]] },
  ]) {
    const wrong = { county: 'Christian', matched: title }
    directoryAt(db, wrong, testPin)
    assert.equal(wrong.organizations, undefined)
    assert.equal(wrong.assessor, data.assessor)
  }
  const other = factsFor({ ...pin, title: title.replace('9', '5') }, { ...data, nixaOwner: 'Example City' })
  assert.equal(other.nixaOwner, undefined)
  assert.equal(other.organizations, undefined)
  assert.equal(other.assessor, data.assessor)
  db.close()
})
test('recorder office details survive an address mismatch, with no personal or malformed emails', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(
    "CREATE TABLE assessor(county,recorder,recorderEmail);INSERT INTO assessor VALUES('Example','4172766700x247','recorder@examplecounty.gov')",
  )
  const data = { county: 'Example', matched: '110 E Main St, Example MO', missing: [] }
  directoryAt(db, data)
  assert.equal(data.recorder, '4172766700x247')
  assert.equal(officePhone(data.recorder).href, 'tel:+14172766700;ext=247')
  assert.equal(data.recorderEmail, 'recorder@examplecounty.gov')
  assert.equal(
    factsFor({ title: '111 E Main St, Example MO', source: 'Joplin' }, data).recorder,
    data.recorder,
  )
  db.exec("UPDATE assessor SET recorder='bad',recorderEmail='person@examplecounty.gov'")
  const wrong = { county: 'Example' }
  directoryAt(db, wrong)
  assert.deepEqual(wrong, { county: 'Example' })
  db.close()
})
test('in-office matching respects city, ZIP, suite, deal status and contact restrictions', () => {
  for (const exact of [
    '24 East Example St Suite 9, Nixa',
    '24 E Example St #9 Nixa, MO 65714',
    '24 E Example Street Ste 9, Nixa MO',
  ])
    assert.equal(sameProperty(title, exact), true)
  for (const wrong of [
    '24 E Example St, Nixa',
    '24 E Example St Ste 9',
    '24 E Example St Ste 8 Nixa',
    '24 E Example St Ste 9, Ozark',
    '24 E Example St Ste 9 Nixa 65715',
    '24 W Example St #9 Nixa',
    '24 E Example St Ste 9, Nixa, AR',
  ])
    assert.equal(sameProperty(title, wrong), false)
  const active = { id: 1, active: [{ property: title }] },
    inactive = { id: 2, active: [], items: [{ property: title }] }
  const saved = { id: 20, title, pin: point, person: 2, study: { doNotContact: false } }
  assert.deepEqual(relatedLeads([active, inactive], [], title), [active])
  assert.deepEqual(relatedLeads([active, inactive], [saved], title, saved), [active, inactive])
  const blocked = { ...saved, study: { doNotContact: true } }
  assert.equal(contactBlocked({ streets: [] }, [blocked], pin, title), true)
  assert.equal(contactBlocked({ streets: [] }, [blocked], { ...pin, point: [-93, 37] }, title), true)
  assert.deepEqual(relatedLeads([active, inactive], [blocked], title, saved), [active])
})
test('an absent or damaged optional directory does not substitute other data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scout-sample-'))
  try {
    assert.equal(directoryIndex(dir), undefined)
    const db = new DatabaseSync(join(dir, 'directory.sqlite'))
    db.exec('CREATE TABLE info(k,v)')
    db.close()
    assert.throws(() => directoryIndex(dir), /directory version/)
  } finally {
    rmSync(dir, { force: true, recursive: true })
  }
})
test('additional Missouri address search, reverse lookup and distinct suite suppression', () => {
  const base = new DatabaseSync(':memory:'),
    db = new DatabaseSync(':memory:')
  for (const d of [base, db])
    d.exec(
      "CREATE TABLE place(source,k,label,x,y,rank);CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid')",
    )
  db.prepare('INSERT INTO place VALUES(?,?,?,?,?,2)').run(
    'Missouri',
    '24 e example st ste 9 nixa mo 65714',
    title,
    ...point,
  )
  db.exec("INSERT INTO search(search) VALUES('rebuild')")
  const row = lookup(db, '24 East Example St Suite 9 Nixa')[0]
  assert.equal(siteAddress(row), title)
  assert.equal(identify(base, [], point, null, db).near.source, 'Missouri')
  base
    .prepare('INSERT INTO place VALUES(?,?,?,?,?,1)')
    .run('Nixa', 'other', title.replace('9', '4'), ...point)
  assert.equal(identify(base, [], point, null, db).near, null)
  db.close()
  base.close()
})
const empty = async () => ({ features: [] })
const stored = {
  OBJECTID: 123,
  PARCEL_ID: '100614002015026000',
  FULL_ADDRE: '24 EAST EXAMPLE STREET SUITE 9',
  POSTAL_COM: 'NIXA',
  ZIP: '65714',
}
const local = (key) =>
  key === 'parcel'
    ? { features: [{ geometry: { type: 'Point', coordinates: point }, properties: stored }] }
    : undefined
const report = (request, near = pin) =>
  propertyAt(point, { near: { feet: 0, ...near }, county: 'Christian' }, empty, local, request)
test('a single Nixa map reference verifies the object, parcel and full address without sending a customer name or address', async () => {
  let requests = 0
  const read = await report(async (url) => {
    const u = new URL(url)
    assert.equal(u.hostname, 'services6.arcgis.com')
    assert.equal(u.searchParams.get('objectIds'), '123')
    assert.equal(u.searchParams.get('returnGeometry'), 'false')
    assert.equal(u.searchParams.get('outFields'), 'OBJECTID,FULL_ADDRE,POSTAL_COM,ZIP,PARCEL_ID,PARCEL_OWN')
    assert.doesNotMatch(u.search, /Example|65714|100614002015026000|EMAIL|MAIL_ADDRE/i)
    requests++
    return { features: [{ attributes: { ...stored, PARCEL_OWN: 'Example City', EMAIL: 'not saved' } }] }
  })
  assert.equal(requests, 1)
  assert.equal(read.nixaOwner, 'Example City')
  assert.doesNotMatch(JSON.stringify(read), /not saved|EMAIL/)
})
test('stale, ambiguous or private city reference fields never replace verified property fields', async () => {
  for (const update of [
    { PARCEL_OWN: 'Withheld' },
    { PARCEL_OWN: 'PRIVATE - REDACTED' },
    { PARCEL_OWN: 'someone@example.org' },
    { OBJECTID: 124 },
    { ZIP: '65715' },
    { FULL_ADDRE: '24 W Example Street Ste 9' },
    { PARCEL_ID: '11111111' },
  ]) {
    const r = await report(async () => ({
      features: [{ attributes: { ...stored, PARCEL_OWN: 'Example City', ...update } }],
    }))
    assert.equal(r.nixaOwner, undefined)
    assert.equal(r.parcel, stored.PARCEL_ID)
  }
  const unavailable = await report(async () => {
    throw Error('test')
  })
  assert.ok(unavailable.missing.includes('nixaName'))
  assert.equal(unavailable.parcel, stored.PARCEL_ID)
  const other = await report(() => assert.fail('wrong unit should make no request'), {
    ...pin,
    title: title.replace('9', '7'),
  })
  assert.equal(other.parcel, undefined)
  assert.equal(other.nixaOwner, undefined)
})
test('Jasper records require matching parcel IDs, house number, street and direction', () => {
  const record = {
    fullpin: '12-3.0-01-01-010-002.000',
    pin: '12300101010002000',
    legal_ac: 0.2544,
    address: '123 E EXAMPLE ST',
  }
  const address = '123 East Example Street'
  assert.deepEqual(jasperMatch(record, address), { parcel: record.fullpin, acres: 0.254 })
  for (const other of [
    { pin: '123' },
    { address: '123 E Example St Unit 3' },
    { address: '123 W Example Street' },
    { address: '123 Example Ave' },
    { address: '124 Example' },
    { address: '123 E' },
    { fullpin: '12-3.0-01' },
  ])
    assert.equal(jasperMatch({ ...record, ...other }, address), undefined)
  for (const label of ['123 E Example', '123 Example', '123 Example Street']) {
    assert.equal(jasperMatch({ ...record, address: label }, address).mapStreet, label)
    assert.equal(jasperMatch({ ...record, address: label }, address + ' Unit 1'), undefined)
  }
})

test('Jasper shows the map label only for a shortened street and keeps remote owner checks separate', async () => {
  const p = [-94.51, 37.09]
  const ring = [
    [-94.52, 37.08],
    [-94.5, 37.08],
    [-94.5, 37.1],
    [-94.52, 37.1],
    [-94.52, 37.08],
  ]
  const input = {
    county: 'Jasper',
    near: { title: '123 S Example St, Joplin, MO', source: 'Joplin', feet: 0, point: p },
  }
  const attributes = {
    fid: 12,
    pin: '12300101010002000',
    fullpin: '12-3.0-01-01-010-002.000',
    address: '123 S EXAMPLE ST',
    legal_ac: 0.25,
  }
  const run = (street, read, overlap = false) => {
    const single = {
      properties: { ...attributes, address: street },
      geometry: { type: 'Polygon', coordinates: [ring] },
    }
    return propertyAt(
      p,
      input,
      async () => ({ features: [] }),
      (k) => (k === 'jasper' ? { features: overlap ? [single, single] : [single] } : undefined),
      read,
    )
  }
  const never = () => assert.fail('unexpected query')
  const short = await run('123 EXAMPLE', never)
  assert.deepEqual(short.jasperMap, { parcel: attributes.fullpin, acres: 0.25, mapStreet: '123 EXAMPLE' })
  assert.deepEqual(short.missing, [])
  assert.equal((await run('123 EXAMPLE', never, true)).jasperMap, undefined)
  assert.equal((await run('123 N EXAMPLE', never)).jasperMap, undefined)
  const returned = async (patch = {}) =>
    run(attributes.address, async (url) => {
      const u = new URL(url)
      assert.equal(u.hostname, 'www.joplingis.org')
      assert.deepEqual(Object.fromEntries(u.searchParams), {
        f: 'json',
        objectIds: '12',
        returnGeometry: 'false',
        outFields: 'fid,address,pin,fullpin,own_name',
      })
      return { features: [{ attributes: { ...attributes, own_name: 'EXAMPLE CITY', ...patch } }] }
    })
  assert.equal((await returned()).jasperMap.owner, 'EXAMPLE CITY')
  for (const patch of [
    { address: '123 N EXAMPLE ST' },
    { fid: 11 },
    { pin: '0' },
    { fullpin: undefined },
    { own_name: 'REDACTED' },
  ]) {
    assert.equal((await returned(patch)).jasperMap.owner, undefined)
  }
  const down = await run(attributes.address, async () => {
    throw Error('offline')
  })
  assert.deepEqual(down.missing, ['jasperName'])
  assert.equal(down.jasperMap.parcel, attributes.fullpin)
})
