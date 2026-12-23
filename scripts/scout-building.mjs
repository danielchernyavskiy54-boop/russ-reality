// Build an address-only index of the reviewed Nixa monthly permit reports.
// Never store an applicant, payment, project narrative or an owner. Rows with
// a range, ambiguous unit, missing address or uncertain columns are left out.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { addressWords } from '../src/desk/address.ts'
import { verify } from './scout-permits.mjs'
import atlas from '../server/scout-data/nixa.json' with { type: 'json' }

const types = {
  AS: 'Accessory structure',
  CALT: 'Commercial alteration',
  CADD: 'Commercial addition',
  CI: 'Commercial interior work',
  CNC: 'New commercial building',
  DEMO: 'Demolition',
  DECK: 'Deck',
  DK: 'Deck',
  M: 'Mechanical',
  SS: 'Storm shelter',
  E: 'Electrical',
  F: 'Fence',
  P: 'Plumbing',
  RADD: 'Home addition',
  RALT: 'Home alteration',
  RNC: 'New home',
  SLR: 'Solar',
  SP: 'Pool',
  SW: 'Sewer and water',
  REN: 'Rental permit',
}
export function permitLines(text, month) {
  const records = []
  for (const [page, sheet] of text.split('\f').entries()) {
    let column = 0,
      end = 0
    for (const line of sheet.split(/\r?\n/)) {
      if (/^\s*Permit\s+(?:Type|#)\s+/.test(line) && line.includes('Address')) {
        column = line.indexOf('Address')
        end = Math.min(
          ...['Applicant', 'Fee Total', 'Issued'].map((key) => line.indexOf(key)).filter((i) => i > column),
        )
        continue
      }
      if (column < 30 || column > 55 || end - column < 14 || end - column > 42) continue
      const id = line.trimStart().match(/^([A-Z]+)(?:23|24|25|26)-\d{4}\b/)
      if (!id || !Object.hasOwn(types, id[1])) continue
      // Some reports centre the Applicant heading two columns to the right.
      // Only consider the address before a full column gap.
      const raw = line.slice(column - 2, end).replace(/(\S) {3,}\S{1,2}$/, '$1 ')
      if (!/^\s+[1-9]\d{0,5}\s+[A-Z0-9.' -]+\s+$/i.test(raw)) continue
      const street = addressWords(raw).join(' ')
      if (street.length < 6) continue
      records.push({
        street,
        month,
        page: page + 1,
        id: id[0],
        type: types[id[1]],
      })
    }
  }
  return records
}
if (import.meta.main) {
  const [folder, index, output] = process.argv.slice(2)
  if (!output) throw Error('Give the folder of reviewed Nixa PDFs, map database and new output path.')
  verify(folder, true)
  const db = new DatabaseSync(index, { readOnly: true })
  const canonical = new Map()
  for (const { label } of db
    .prepare("SELECT label FROM place WHERE source='Nixa' AND label LIKE '%, Nixa MO %'")
    .iterate()) {
    const street = addressWords(label.split(',')[0]).join(' ')
    canonical.set(street, canonical.has(street) ? null : label)
  }
  db.close()
  const results = new Map(),
    ids = new Set()
  for (const [month, url] of atlas.reports.entries()) {
    if (!url.startsWith('https://www.nixa.com/wp-content/uploads/2026/')) throw Error('Review city sources')
    const file = join(folder, String(month + 1).padStart(2, '0') + '.pdf')
    const text = execFileSync('pdftotext', ['-layout', file, '-'], {
      encoding: 'utf8',
      timeout: 12000,
      maxBuffer: 2000000,
    })
    for (const { street, ...permit } of permitLines(text, month)) {
      const target = canonical.get(street)
      if (!target) continue
      if (ids.has(permit.id)) throw Error('Review duplicate permit')
      ids.add(permit.id)
      results.set(target, [...(results.get(target) || []), permit])
    }
  }
  if (ids.size === 0) throw Error('No permits matched')
  writeFileSync(output, JSON.stringify([...results]), {
    flag: 'wx',
    mode: 0o600,
  })
  console.log(ids.size + ' permits on ' + results.size + ' distinct addresses')
}
