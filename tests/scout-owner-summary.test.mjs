import { test } from 'node:test'
import assert from 'node:assert/strict'
import { factsFor, propertyRecord, savedOwnerFor } from '../src/desk/property.ts'

const address = '101 Fictional Street, Example MO 65000'
const at = (county, fields) => ({ matched: address, county, missing: [], ...fields })

test('Scout gives the selected parcel and the map name together for each supported ownership source', () => {
  for (const [county, fields, label] of [
    ['Christian', { parcel: 'X1', nixaOwner: 'City Hall Trust' }, 'Owner on Nixa map'],
    ['Taney', { taney: { parcel: 'X1', owner: 'City Hall Trust' } }, 'Owner on Taney County map'],
    ['Jasper', { jasperMap: { parcel: 'X1', owner: 'City Hall Trust' } }, 'Owner on Jasper County map'],
  ]) {
    const facts = at(county, { ...fields, missing: ['school', 'building', 'directory'] })
    assert.deepEqual(propertyRecord(facts), { status: 'owner', name: 'City Hall Trust', label, parcel: 'X1' })
    assert.equal(propertyRecord({ ...facts, matched: undefined }).name, undefined)
  }
})

test('The Greene County result identifies the taxpayer and tax year without assigning ownership', () => {
  const data = at('Greene', {
    history: { parcel: '880000000001' },
    greeneTax: { year: 2026, name: 'Example payee' },
  })
  const record = propertyRecord(data)
  assert.equal(record.status, 'tax')
  assert.equal(record.label, 'Name on 2026 tax record')
  assert.equal(record.name, data.greeneTax.name)
  assert.match(record.note, /Ownership may differ/)
  for (const history of [undefined, {}, { parcel: 'INVALID' }]) {
    assert.equal(propertyRecord({ ...data, history }).name, undefined)
  }
})

test('Neither a tenant, the wrong unit, the wrong county nor a shortened street can supply an owner', () => {
  const facts = at('Jasper', {
    jasperMap: { parcel: 'A1', owner: 'Other unit' },
    organizations: [{ name: 'Tenant' }],
  })
  const wrongUnit = factsFor(
    { title: '101 Fictional Street Unit 2, Example MO 65000', source: 'Joplin' },
    facts,
  )
  const partial = propertyRecord({ ...facts, jasperMap: { ...facts.jasperMap, mapStreet: '101 FICTIONAL' } })
  assert.equal(partial.status, 'partial')
  assert.equal(partial.parcel, 'A1')
  assert.equal(partial.name, undefined)
  for (const result of [
    wrongUnit,
    { ...facts, county: 'Taney' },
    { ...facts, county: 'Other' },
    { ...facts, jasperMap: { parcel: 'A1' } },
    { ...facts, jasperMap: undefined },
    undefined,
  ]) {
    assert.equal(propertyRecord(result).name, undefined)
    assert.equal(
      propertyRecord(result).parcel,
      result?.jasperMap?.owner ? undefined : result?.jasperMap?.parcel,
    )
  }
})

test('Failed record lookups can be retried and are distinct from an empty response', () => {
  const facts = at('Christian', { parcel: 'N1' })
  const retry = propertyRecord({ ...facts, missing: ['nixaName'] })
  assert.equal(retry.status, 'retry')
  assert.equal(retry.parcel, 'N1')
  assert.equal(propertyRecord(facts).status, 'missing')
  assert.equal(propertyRecord({ ...facts, missing: ['outline'] }).status, 'missing')
})

test('An owner saved by the team stays a note with its own source, never a competing parcel', () => {
  const study = {
    owner: '  Example Trust ',
    record: 'Recorded deed',
    parcel: '01-234.5',
    checked: '2026-09-10',
  }
  const expected = { name: 'Example Trust', source: study.record, date: study.checked }
  assert.deepEqual(savedOwnerFor({ study }, '012345'), expected)
  assert.deepEqual(savedOwnerFor({ study }), expected)
  assert.equal(savedOwnerFor({ study }, '012346'), undefined)
  assert.equal(savedOwnerFor({ study: { ...study, owner: ' ' } }), undefined)
  assert.equal(savedOwnerFor(undefined, study.parcel), undefined)
})
