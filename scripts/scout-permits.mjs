// Run manually against city PDFs. The optional local GIS check also needs the
// street numbers to exclude permits. Never export applicant or owner details.
// An unfamiliar spelling or a changed report layout needs a review before publication.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import atlas from '../server/scout-data/nixa.json' with { type: 'json' }
const streetNames = new Map(atlas.streets.map((s) => [s.name.toUpperCase(), s.id]))
// Checked against the public Nixa road layer. No fuzzy matching or guessing addresses.
const spellings = new Map([
  ['N DUNMORE CR', 'N DUNMORE CIR'],
  ['N DUNMORE CIRCLE', 'N DUNMORE CIR'],
  ['E KERRY CRT', 'E KERRY CT'],
  ['S WHEATON HILS DR', 'S WHEATON HILLS DR'],
  ['S WHEATON HILLS', 'S WHEATON HILLS DR'],
  ['S BLACK SANDS', 'S BLACK SANDS AVE'],
])
export function readReport(text, ids = new Set()) {
  const counts = new Map(),
    pages = new Map(),
    addresses = []
  let total = 0,
    unmapped = 0
  const pending = new Set()
  for (const [index, page] of text.split('\f').entries()) {
    for (const raw of page.split(/\r?\n/)) {
      const row = raw.trimStart()
      if (!/\bRNC/.test(row)) continue
      const id = row.match(/^RNC\d{2}-\d{4}\b/)?.[0]
      if (!id || ids.has(id) || pending.has(id))
        throw Error('Unexpected or repeated permit on page ' + (index + 1))
      pending.add(id)
      total++
      const match = row.match(/\b(\d{1,6}(?:-\d{1,6})?) +([NEWS] [A-Z -]+?) *(?:\s{2,}|$)/)
      if (!match) {
        if (!/^RNC\d{2}-\d{4}\s+Res New Construction\s{18,}/.test(row))
          throw Error('Review missing or unfamiliar street format on page ' + (index + 1))
        unmapped++
        continue
      }
      const label = match[2].trim()
      const street = streetNames.get(spellings.get(label) || label)
      if (!street) throw Error('Review new street or spelling on page ' + (index + 1))
      const [from, to = from] = match[1].split('-').map(Number)
      if (from > to || to - from > 20) throw Error('Review permit address range.')
      addresses.push({ street, from, to })
      counts.set(street, 1 + (counts.get(street) || 0))
      if (!pages.has(street)) pages.set(street, index + 1)
    }
  }
  if (!total) throw Error('No residential permit rows recognized. Check the source and format.')
  for (const id of pending) ids.add(id)
  return { counts, pages, total, unmapped, addresses }
}
// REN denotes rentals. Only explicit residential alteration/addition permits
// belong here. Keep the neighborhood context, never permit holders or homes.
export function improvements(text, month) {
  const rows = []
  for (const [index, page] of text.split('\f').entries()) {
    for (const raw of page.split(/\r?\n/)) {
      const row = raw.trimStart()
      if (!/^R(?:ALT|ADD)/.test(row)) continue
      const id = row.match(/^R(?:ALT|ADD)\d{2}-\d{4}\b/)?.[0]
      const street = row.match(/\b\d{1,6} +([A-Z]+(?: [A-Z]+)*) *(?:\s{2,}|$)/)?.[1]
      if (!id || !street) throw Error('Check improvement permit on page ' + (index + 1))
      rows.push({ id, street, month, page: index + 1 })
    }
  }
  return rows
}
export function verify(folder, details = false) {
  const ids = new Set()
  const locations = [],
    work = []
  let missing = 0
  const reports = atlas.reports.map((_, i) => {
    const file = join(folder, String(i + 1).padStart(2, '0') + '.pdf')
    const pdf = readFileSync(file)
    if (pdf.subarray(0, 5).toString() !== '%PDF-' || pdf.length > 5000000)
      throw Error('Check the city PDF for month ' + (i + 1))
    const text = execFileSync('pdftotext', ['-layout', '-', '-'], {
      input: pdf,
      encoding: 'utf8',
      timeout: 12000,
      maxBuffer: 2000000,
    })
    const { total, counts, unmapped, pages, addresses } = readReport(text, ids)
    if (details) {
      locations.push(...addresses)
      work.push(...improvements(text, i))
    }
    for (const s of atlas.streets) {
      if (s.months[i] !== (counts.get(s.id) || 0))
        throw Error('Count mismatch for ' + s.name + ' in month ' + (i + 1))
      const ref = s.pages?.[i] || 1
      if (pages.has(s.id) && pages.get(s.id) !== ref)
        throw Error('Check the permit page for ' + s.name + ' in month ' + (i + 1))
    }
    missing += unmapped
    return { month: i + 1, permits: total, unmapped }
  })
  if (missing !== atlas.unmapped) throw Error('Check records with missing addresses.')
  if (new Set(work.map((p) => p.id)).size !== work.length) throw Error('Duplicate improvement permit.')
  return { total: ids.size, unmapped: missing, reports, ...(details ? { locations, work } : {}) }
}

// Manual release check. Do not download or publish a changed report until its
// page structure and the meaning of each column have been checked.
export function reportChanges(html) {
  const links = new Set()
  for (const item of html.matchAll(/<a\b[^>]*\bhref=["']([^"']+\.pdf)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = item[1]
    if (!/^https:\/\/www\.nixa\.com\/wp-content\/uploads\/\d{4}\/\d{2}\/[^/]+\.pdf$/i.test(href)) continue
    const title = item[2].replace(/<[^>]+>/g, '')
    if ((/\b20(?:2[6-9]|[3-9]\d)\b/.test(title) && /permit/i.test(title)) || atlas.reports.includes(href))
      links.add(href)
  }
  if (!links.size || !atlas.reports.some((u) => links.has(u)))
    throw Error('No familiar city reports found. Review the city page before relying on this check.')
  return {
    linked: atlas.reports.filter((url) => links.has(url)).length,
    review: [...links].filter((url) => !atlas.reports.includes(url)),
    missing: atlas.reports.filter((url) => !links.has(url)),
  }
}
if (import.meta.main) {
  if (process.argv[2] === '--check-latest') {
    const res = await fetch('https://www.nixa.com/building-permit-data-reports/', {
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
    if (!res.ok) throw Error('City report index unavailable. Check the city website manually.')
    console.log(reportChanges(await res.text()))
  } else {
    if (!process.argv[2]) throw Error('Give the folder of monthly Nixa PDFs or use --check-latest.')
    const details = process.argv[3] === '--for-map'
    const result = verify(process.argv[2], details)
    console.log(details ? JSON.stringify(result) : result)
  }
}
