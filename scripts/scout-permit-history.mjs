// Build private permit history from reviewed, city-published reports. Include only
// property work. Never include contractors, applicants, descriptions or fee amounts.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { addressWords } from '../src/desk/address.ts'
import { permitLines } from './scout-building.mjs'

const categories = {
  'BLD-NRC': 'New home',
  'BLD-REMR': 'Home alteration',
  'BLD-REMC': 'Commercial alteration',
  'BLD-NCC': 'Commercial building',
  'INFILL-WC': 'Commercial interior work',
  DEM: 'Demolition',
  FENCE: 'Fence',
  SOLAR: 'Solar',
  SHED: 'Shed',
  'PORCH/DECK': 'Porch or deck',
  POOL: 'Pool',
  STORM: 'Storm shelter',
}
export function olderPermits(text) {
  const rows = []
  for (const [page, sheet] of text.split('\f').entries()) {
    for (const block of sheet.split(/^\s*PROJECT: +/m).slice(1)) {
      const header = block.match(/^(\d{6}) +-[^\n]*?\bTYPE: +([-A-Z/]+)\b/)
      const property = block.match(/^ *PROPERTY: +([1-9]\d{0,5} [\w.' -]+)$/m)
      const issued = block.match(/^\s*APPLIED DATE:[^\n]*\bISSUED DATE: +(\d{1,2})\/(\d{1,2})\/(202[23])\s/m)
      if (!header || !property || !issued || !Object.hasOwn(categories, header[2])) continue
      const month = issued[3] + '-' + issued[1].padStart(2, '0')
      const date = month + '-' + issued[2].padStart(2, '0')
      if (
        month > '2023-06' ||
        Number.isNaN(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        continue
      rows.push({
        street: addressWords(property[1]).join(' '),
        month,
        id: header[1],
        page: page + 1,
        type: categories[header[2]],
      })
    }
  }
  return rows
}

export function matchPermits(input, labels) {
  const unique = new Map(),
    records = new Map()
  for (const label of labels) {
    const street = addressWords(label.split(',')[0]).join(' ')
    unique.set(street, unique.has(street) ? null : label)
  }
  for (const row of input) {
    const old = records.get(row.id)
    if (old === null) continue
    if (old && (old.street !== row.street || old.type !== row.type || old.month !== row.month)) {
      records.set(row.id, null)
      continue
    }
    if (!old || row.month === row.file) records.set(row.id, row)
  }
  return Array.from(records.values())
    .filter((r) => r && unique.get(r.street))
    .map(({ street, ...data }) => ({ label: unique.get(street), ...data }))
}

if (import.meta.main) {
  const [dir, map, output] = process.argv.slice(2)
  const db = new DatabaseSync(map, { readOnly: true })
  const labels = db
    .prepare("SELECT label FROM place WHERE source='Nixa' AND label LIKE '%, Nixa MO %'")
    .all()
    .map((r) => r.label)
  db.close()
  const files = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))
  if (Object.keys(files).length !== 58) throw new Error('Review edition.')
  const rows = []
  for (const [month, meta] of Object.entries(files).sort()) {
    if (
      !/^202[2-6]-(0[1-9]|1[0-2])$/.test(month) ||
      !/^https:\/\/www\.nixa\.com\/wp-content\/uploads\/202[2-6]\/\d\d\/[\w.-]+\.pdf$/i.test(meta.url)
    )
      throw new Error('Review report ' + month)
    const path = join(dir, month + '.pdf')
    if (createHash('sha256').update(readFileSync(path)).digest('hex') !== meta.sha256)
      throw new Error('File changed ' + month)
    const text = execFileSync('pdftotext', ['-layout', path, '-'], {
      encoding: 'utf8',
      timeout: 12000,
      maxBuffer: 2000000,
    })
    if (
      text.split('\f').length - 1 !== meta.pages ||
      month < '2023-07' !== text.includes('PROJECT MASTER REPORT')
    )
      throw new Error('Report layout ' + month)
    const batch = month < '2023-07' ? olderPermits(text) : permitLines(text, month)
    if (!batch.length) throw new Error('No rows ' + month)
    for (const row of batch) {
      if (row.month !== month && !(month === '2022-01' && row.month === '2022-02'))
        throw new Error('Review period ' + month)
      rows.push({ ...row, file: month })
    }
  }
  const matches = matchPermits(rows, labels)
  writeFileSync(output, JSON.stringify(matches), { mode: 0o600, flag: 'wx' })
  console.log(
    'Eligible rows',
    rows.length,
    'matched permits',
    matches.length,
    'addresses',
    new Set(matches.map((r) => r.label)).size,
  )
}
