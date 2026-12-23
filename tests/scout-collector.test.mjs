import test from 'node:test'
import assert from 'node:assert/strict'
import { greeneTax } from '../server/scout-property.mjs'
import { collectorSearch } from '../server/scout-layers.mjs'
import { factsFor } from '../src/desk/property.ts'

const today = new Date('2026-12-21')
const parcel = '880123000001'
const selected = {
  county: 'Greene',
  matched: '14 N Example Street, Springfield, MO 65802',
  history: { parcel },
  missing: [],
}
const href =
  '/search/ViewQuickSearchResult?row=1&amp;property_key=' + parcel + '&amp;year=2026&amp;property_type=Parcel'
const row =
  '<span>1-1 of 1</span><tbody> <tr data-url="' +
  href +
  '" class=""> <td>2026</td> <td> <a href="' +
  href +
  '" class="link">' +
  parcel +
  '</a> </td> <td> <ul class="single"> <li>EXAMPLE &amp; CO</li> </ul> </td> <td> <ul class="single"> <li>14 N EXAMPLE ST SPRINGFIELD</li> </ul> </td> <td>Parcel</td> </tr> </tbody>'

test('one public real estate record must match the property, city, and year', async () => {
  const result = await greeneTax(
    selected,
    async (url) => {
      assert.equal(url, 'https://greenemo.devnetwedge.com/search/quick?q=' + parcel)
      return row
    },
    today,
  )
  assert.deepEqual(result, { year: 2026, name: 'EXAMPLE & CO' })
  assert.deepEqual(await greeneTax(selected, async () => row.replaceAll('2026', '2025'), today), {
    year: 2025,
    name: 'EXAMPLE & CO',
  })
  const facts = { ...selected, greeneTax: result }
  assert.equal(
    factsFor({ title: '14 N Example St Apt B, Springfield MO', source: 'Springfield' }, facts).greeneTax,
    undefined,
  )
})
test('ambiguous, redirected, masked, old, mismatched and personal property results are omitted', async () => {
  for (const invalid of [
    row + row,
    row.replace('1-1 of 1', '1-1 of 2'),
    row.replace('14 N', '14 S'),
    row.replace('SPRINGFIELD', 'OTHER'),
    row.replace(parcel, '880000111999'),
    row.replace('>' + parcel + '<', '>880000111999<'),
    row.replaceAll('2026', '2024'),
    row.replaceAll('2026', '2027'),
    row.replaceAll('Parcel', 'PersonalProperty'),
    row.replace('EXAMPLE &amp; CO', 'REDACTED'),
    row.replace('EXAMPLE &amp; CO', '<i>EXAMPLE</i>'),
    row.replace('EXAMPLE &amp; CO', '&lt;name&gt;'),
    row.replace('14 N', '14 B N'),
    row.replace('class="single"', 'class="plural"'),
    row.replace('href="/', 'href="https://example.org/'),
    row + ' '.repeat(52000),
    null,
  ])
    assert.equal(await greeneTax(selected, async () => invalid, today), undefined)
})
test('a tax check requires a local parcel and a matched street, with a fixed collector endpoint', async () => {
  for (const changed of [
    { county: 'Taney' },
    { history: {} },
    { matched: undefined },
    { matched: 'Example St, Springfield MO' },
    { history: { parcel: parcel + '&name=bad' } },
  ]) {
    assert.equal(
      await greeneTax({ ...selected, ...changed }, () => assert.fail('unexpected request'), today),
      undefined,
    )
  }
  await assert.rejects(collectorSearch('https://example.org/search/quick?q=' + parcel), /Invalid record/)
})
