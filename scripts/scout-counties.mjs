// Run against a finished, private Scout map index. Never read the office DB.
// The client receives just enough to check a list locally. No pins or owners.
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { locationFields } from '../src/desk/ownerRecords.ts'
import { countyKey, validCountyIndex } from '../src/desk/county.ts'

function polygon({ name, shape }) {
  const geometry = JSON.parse(shape)
  const limits = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of geometry.coordinates.flat(geometry.type === 'Polygon' ? 1 : 2)) {
    limits[0] = Math.min(x, limits[0])
    limits[1] = Math.min(y, limits[1])
    limits[2] = Math.max(x, limits[2])
    limits[3] = Math.max(y, limits[3])
  }
  return { name, geometry, limits }
}

export function buildCountyIndex(db) {
  const meta = Object.fromEntries(
    db
      .prepare("SELECT k,v FROM info WHERE k IN ('indexDate','springfield')")
      .all()
      .map(({ k, v }) => [k, v]),
  )
  const bounds = db.prepare('SELECT name,shape FROM county').all().map(polygon)
  const pins = new Map(),
    addresses = new Map()
  for (const { x, y, label } of db
    .prepare("SELECT x,y,label FROM place WHERE rank=1 AND source IN ('Springfield','Nixa')")
    .iterate()) {
    const point = x + ',' + y
    const loc = locationFields(label)
    const k = countyKey(loc)
    const id = k && k.street + '|' + k.number
    const stamp = id && /^\d{5}$/.test(loc.zip) ? id + '|' + loc.zip : null
    // Any ambiguity disqualifies the pin, even if the other row is incomplete.
    if (!pins.has(point)) pins.set(point, stamp)
    else if (pins.get(point) !== stamp) pins.set(point, null)
    if (!id) continue
    if (!addresses.has(id)) addresses.set(id, { point, x, y, ...k, zip: loc.zip })
    else if (addresses.get(id)?.point !== point) addresses.set(id, null)
  }
  const streets = Object.create(null)
  let count = 0
  for (const entry of addresses.values()) {
    if (!entry || !pins.get(entry.point)) continue
    const { street, number, x, y, zip } = entry
    const found = bounds.filter(
      ({ geometry, limits: [a, b, c, d] }) =>
        x >= a &&
        x <= c &&
        y >= b &&
        y <= d &&
        booleanPointInPolygon([x, y], geometry, { ignoreBoundary: true }),
    )
    if (found.length !== 1 || !['Christian', 'Greene'].includes(found[0].name)) continue
    streets[street] ??= Object.create(null)
    streets[street][number] = found[0].name[0] + zip
    count++
  }
  return { version: 1, asOf: meta.indexDate, notice: meta.springfield, count, streets }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , input, output] = process.argv
  if (!input || !output?.endsWith('.json.gz'))
    throw Error('Pass index.sqlite and a new private .json.gz path.')
  const db = new DatabaseSync(input, { readOnly: true })
  try {
    const data = buildCountyIndex(db)
    if (!validCountyIndex(data) || !data.notice.includes('springfieldmo.gov'))
      throw Error('Check county coverage, date and source notice.')
    const bytes = gzipSync(JSON.stringify(data), { level: 9 })
    if (bytes.length > 1500000) throw Error('County file exceeds the dashboard limit.')
    writeFileSync(output, bytes, { flag: 'wx', mode: 0o600 })
    console.log(
      data.asOf,
      data.count,
      'matched addresses,',
      Object.keys(data.streets).length,
      'streets,',
      bytes.length,
      'compressed bytes',
    )
  } finally {
    db.close()
  }
}
