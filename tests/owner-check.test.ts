import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ownerFile,
  locationFields,
  emptyOwner,
  maxOwnerBytes,
  type OwnerRow,
} from '../src/desk/ownerRecords.ts'
import { checkOwner, ownerIndex } from '../src/desk/ownerMatch.ts'
import { draftFor, type Site } from '../src/desk/scouting.ts'
import { emptyNotes } from '../src/desk/research.ts'

// Synthetic records. No sign-in, vendor requests or production records.
const record = {
  ...emptyOwner,
  owner: 'Lane, Robin A.',
  address: '111 North Sample Street',
  city: 'Nixa',
  county: 'Christian',
  parcel: '00-44.003',
}
const question = { ...emptyOwner, owner: 'Robin A Lane', address: '111 N Sample St', city: 'Nixa' }
const ask = (q: Partial<OwnerRow>, rows: OwnerRow[] = [record]) =>
  checkOwner(ownerIndex([], rows), { ...emptyOwner, ...q })
const saved: Site = {
  ...draftFor(),
  title: '111 N Sample Street, Nixa',
  id: 2,
  revision: 1,
  updated: '',
  actor: 'Russ',
  study: {
    ...emptyNotes,
    county: 'Christian',
    owner: record.owner,
    parcel: record.parcel,
    record: 'Recorded deed',
    checked: '2026-12-01',
  },
}

test('reads owner, site, unit, county, parcel and as-of date without retaining contact columns', () => {
  const [parsed] = ownerFile(
    '\uFEFFOwner Name,Property Address,Unit,County,APN,State,As of,Mailing Address,Phone,Email,Comment\r\n"Lane, Robin A.","111 North Sample Street, Nixa, MO 65714",3B,Christian County,00-44.003,MO,2026-01-02,Discard,this,contact,"two\nlines"\r\n',
    'records',
  )
  assert.deepEqual(parsed, {
    ...record,
    address: record.address + ' Unit 3B',
    zip: '65714',
    asOf: '2026-01-02',
  })
  const [pasted] = ownerFile(
    'First Name\tLast Name\tParcel ID\tCounty\tAddress\tCity\nChris\tNorth\t0044\tGreene County, Missouri\t\t',
    'records',
  )
  assert.deepEqual(pasted, { ...emptyOwner, owner: 'Chris North', parcel: '0044', county: 'Greene' })
  assert.deepEqual(locationFields('101 Example Street, Apt 1C, Nixa, MO 65714-0101'), {
    address: '101 Example Street Apt 1C',
    city: 'Nixa',
    zip: '65714',
  })
})

test('disallows invalid inputs rather than silently assigning fields to the wrong property', () => {
  for (const [file, error] of [
    ['Owner,Mailing Address\nCasey Lane,100 Demo St', /Mailing/],
    ['Owner,Address,City\nLane, Robin,111 Demo Ave,Nixa', /column count/],
    ['Owner,Address,State\nCasey Lane,111 Test St,IL', /Missouri/],
    ['Owner,Address\n"L,111 Demo St', /quotation/],
    ['Owner,Address,Unit\nCasey Lane,10 Demo St #20,30', /conflicting unit/],
    ['Owner,Address,City\nCasey Lane,"10 Demo St, Ozark",Nixa', /conflicting cities/],
    ['Owner,Address,ZIP\nCasey Lane,10 Demo St,65714abc', /ZIP/],
    ['Owner,Address\n=FORMULA(),10 Demo St', /plain text/],
    ['Owner,Owner Name,Address\nChris,North,111 A St', /one owner/],
    ['Owner,Address\nCasey Lane,', /needs a street/],
    ['Name,County,APN\nLane,Christian,', /needs a street/],
    ['Owner,Address\n', /at least one/],
    ['Owner,Address\n\u0000A,111 Test St', /UTF-8/],
    ['A'.repeat(maxOwnerBytes + 1), /5 MB/],
  ] as const)
    assert.throws(() => ownerFile(file, 'records'), error)
})

test('name-only searches stay unconfirmed, even for a single matching record', () => {
  assert.equal(ask({ owner: 'Robin A Lane' }).status, 'review')
  assert.equal(ask({ owner: 'Robin Lane' }).rows[0], record)
  assert.equal(ask({ owner: 'Robin Lane' }, [{ ...record, owner: 'LANE ROBIN A' }]).status, 'review')
  assert.equal(ask({ owner: 'Robin Lane', county: 'Greene' }).status, 'missing')
  assert.equal(
    ask({ owner: 'Robin Lane' }, [record, { ...record, address: '112 Test Ave', parcel: '041' }]).rows.length,
    2,
  )
  assert.equal(ask({ owner: 'Robin Lane Jr.' }).status, 'review')
  assert.equal(ask({ owner: 'Unknown Person' }).status, 'missing')
  assert.equal(ask({ ...question, owner: '' }).status, 'found')
  assert.equal(ask(question, []).status, 'missing')
})

test('qualifies name agreement by full physical location or scoped parcel, never by name alone', () => {
  assert.equal(ask(question).status, 'agree')
  assert.equal(ask({ ...question, owner: 'Robin B Lane' }).status, 'review')
  assert.equal(ask({ ...question, owner: 'Robin A Lane Jr.' }).status, 'review')
  assert.equal(ask({ ...question, owner: 'Pat West' }).status, 'different')
  assert.equal(ask({ ...question, city: '' }).status, 'review')
  assert.equal(ask({ ...question, city: 'Ozark' }).status, 'missing')
  assert.equal(ask({ ...question, parcel: '44444' }).status, 'review')
  assert.equal(ask({ owner: question.owner, parcel: '0044003', county: 'Christian County' }).status, 'agree')
  assert.equal(ask({ owner: question.owner, parcel: '0044003' }).status, 'review')
  assert.equal(ask({ owner: question.owner, parcel: '44003', county: 'Christian' }).status, 'missing')
  assert.equal(ask({ owner: question.owner, parcel: '0044003', county: 'Greene' }).status, 'missing')
  assert.equal(ask({ ...question, zip: '00000' }, [{ ...record, zip: '65714' }]).status, 'review')
  assert.equal(
    ask({ ...question, address: '111 N Sample St, Unit 5', parcel: record.parcel, county: record.county })
      .status,
    'review',
  )
  assert.equal(
    ask({ ...question, address: '111 N Sample St #1' }, [{ ...record, address: record.address + ' Apt 1' }])
      .status,
    'agree',
  )
  assert.equal(
    ask({ ...question, address: '111 N Sample St #1' }, [{ ...record, address: record.address + ' Unit 2' }])
      .status,
    'review',
  )
})

test('keeps estates, title holders, trusts and competing claims distinct', () => {
  const estate = { ...record, owner: 'Estate of Robin A Lane' }
  const agency = { ...record, owner: 'Example Real Estate' }
  const company = { ...record, owner: 'Example Real Estate LLC' }
  assert.deepEqual(ownerIndex([], [record, estate, agency, company, estate]).estates, [estate])
  assert.match(ask(question, [estate]).reason, /estate/)
  assert.equal(ask({ ...question, owner: company.owner }, [company]).status, 'review')
  assert.equal(ask(question, [{ ...record, joint: true }]).status, 'review')
  assert.equal(ask(question, [{ ...record, owner: 'Robin A Lane & Pat Lane' }]).status, 'review')
  assert.equal(ask(question, [record, estate]).status, 'review')
  assert.equal(ask(question, [record, { ...record, owner: 'Pat West' }]).status, 'review')
  assert.equal(ask(question, [record, record]).status, 'agree')
})

test('saved checked records appear automatically and contact restrictions apply to file copies', () => {
  const idx = ownerIndex([saved], [record])
  assert.equal(idx.count, 1)
  assert.equal(idx.checked, 1)
  assert.equal(idx.duplicates, 1)
  assert.equal(checkOwner(idx, question).rows[0].siteId, 2)
  const blocked = ownerIndex(
    [{ ...saved, study: { ...saved.study!, doNotContact: true } }],
    [record, { ...record, address: '101 Other St' }, { ...record, parcel: '00' }],
  )
  assert.equal(blocked.count, 0)
  assert.equal(blocked.skipped, 3)
  assert.equal(ownerIndex([{ ...saved, study: { ...saved.study!, checked: '' } }], []).count, 0)
})

test('indexes 25,000 records and checks a separate list of 1,000 properties locally', () => {
  const sheet = (n: number, abbr = false) =>
    'Owner,Address,City,State\n' +
    Array.from(
      { length: n },
      (_, i) => 'Robin Lane,' + (i + 1) + ' Test ' + (abbr ? 'Ct' : 'Court') + ',Nixa,MO',
    ).join('\n')
  const index = ownerIndex([], ownerFile(sheet(25000), 'records'))
  assert.equal(index.count, 25000)
  const intake = ownerFile(sheet(1000, true), 'checks')
  assert.ok(intake.every((q) => checkOwner(index, q).status === 'agree'))
  assert.throws(() => ownerFile(sheet(1001), 'checks'), /1,000/)
  assert.throws(() => ownerFile(sheet(25001), 'records'), /25,000/)
})

test('recognizes address-only walk lists without contacting a provider', () => {
  const rows = ownerFile(
    '111 North Sample Street, Nixa, MO 65714\n112 Sample Ave, Ozark\n113 Other Lane,Nixa,MO,65714',
    'checks',
  )
  const idx = ownerIndex([], [record])
  assert.deepEqual(
    rows.map((q) => checkOwner(idx, q).status),
    ['found', 'missing', 'missing'],
  )
  assert.deepEqual(
    rows.map((q) => q.zip),
    ['65714', '', '65714'],
  )
  const typed = ownerFile('Street\tCity\tState\tZIP\n111 N Sample St\tNixa\tMO\t65714', 'checks')
  assert.equal(checkOwner(idx, typed[0]).status, 'found')
  assert.throws(() => ownerFile('111 Main Dr, Nixa, KS', 'checks'), /Missouri/)
  assert.throws(() => ownerFile('111 Main Dr', 'checks'), /city/)
  assert.throws(() => ownerFile('111 Main Dr,Nixa,MO', 'records'), /Owner/)
})

test('an address list can start empty and re-open an unchecked site without promoting a name', () => {
  const fresh = checkOwner(ownerIndex([], []), question)
  assert.equal(fresh.status, 'missing')
  assert.equal(fresh.reviewSite, undefined)
  const open = { ...saved, study: undefined }
  const pending = checkOwner(ownerIndex([open], []), question)
  assert.equal(pending.status, 'missing')
  assert.equal(pending.reviewSite, open.id)
  assert.equal(pending.rows.length, 0)
  const multiple = checkOwner(ownerIndex([open, { ...open, id: 3 }], []), question)
  assert.equal(multiple.status, 'review')
  assert.equal(multiple.reviewSite, undefined)
  const byId = checkOwner(ownerIndex([{ ...saved, study: { ...saved.study!, checked: '' } }], []), {
    ...emptyOwner,
    county: 'Christian',
    parcel: '0044003',
  })
  assert.equal(byId.reviewSite, saved.id)
  assert.equal(checkOwner(ownerIndex([saved], []), question).status, 'agree')
})

test('no review button target for restricted addresses or parcels even with zero checked owners', () => {
  const restrict = { ...saved, study: { ...saved.study!, doNotContact: true } }
  const blocked = ownerIndex([restrict], [])
  assert.equal(blocked.count, 0)
  for (const input of [question, { ...emptyOwner, county: 'Christian', parcel: '0044003' }]) {
    const result = checkOwner(blocked, input)
    assert.equal(result.status, 'withheld')
    assert.equal(result.reviewSite, undefined)
    assert.deepEqual(result.rows, [])
  }
})

test('walk lists keep the unit and ZIP from phone address formats and still reject other states', () => {
  const rows = ownerFile(
    '11 Example Street, Nixa, MO 65714, USA\n12 Example Lane, Apt 3, Springfield MO 65804-1234\n"13 Sample Ave, Nixa, MO 65714"\n14 Sample Road, Ozark, 65721',
    'checks',
  )
  assert.deepEqual(
    rows.map(({ address, city, zip }) => [address, city, zip]),
    [
      ['11 Example Street', 'Nixa', '65714'],
      ['12 Example Lane Apt 3', 'Springfield', '65804'],
      ['13 Sample Ave', 'Nixa', '65714'],
      ['14 Sample Road', 'Ozark', '65721'],
    ],
  )
  assert.equal(locationFields('15 Demo Rd, Nixa, MO 65714, United States').zip, '65714')
  assert.throws(() => ownerFile('11 Example St, Nixa KS 65714, USA', 'checks'), /Missouri/)
  assert.throws(() => ownerFile('11 Example St, MO 65714, USA', 'checks'), /city/)
})
