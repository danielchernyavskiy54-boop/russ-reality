// Private records are served only through the existing, authenticated site inspection.
// No search by owner, history export, map tiles with attributes or web directory.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { mapEditions, regionalPoint } from '../src/desk/region.ts'
import { addressWords } from '../src/desk/address.ts'
import { distance } from './scout-layers.mjs'

const editions = {
  'springfield-zone': 'July 2026',
  'springfield-plat': 'July 2026',
  'springfield-sewer': 'July 2026',
  'nixa-zone': 'November 2026',
  'joplin-zone': 'December 2026',
  'joplin-plat': 'December 2026',
  'jasper-plat': 'June 2019',
  'grove-zone': 'March 2024',
  'lebanon-zone': 'October 2026',
  'battlefield-zone': 'December 2025',
  'monett-zone': 'December 2026',
  'monett-plat': 'December 2026',
  'nevada-zone': 'December 2026',
  'branson-zone': 'accessed December 2026',
  'branson-plat': 'accessed December 2026',
  'republic-zone': 'December 2026',
  'republic-plat': 'September 2026',
  'carthage-zone': 'June 2019',
  'pineville-residential': 'November 2024',
  'pineville-commercial': 'November 2024',
  'pineville-mixed': 'November 2024',
  'pineville-historic': 'November 2024',
  'pineville-agricultural': 'November 2024',
  epa: 'EPA community water map v3',
}
function border(point, shape) {
  const lines = shape.type === 'MultiPolygon' ? shape.coordinates.flat() : shape.coordinates
  return distance(point, { type: 'MultiLineString', coordinates: lines })
}
function day(s, latest) {
  if (
    typeof s !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(s) ||
    s < '1800-01-01' ||
    s > latest ||
    !Number.isFinite(Date.parse(s))
  )
    return
  if (new Date(s).toISOString().slice(0, 10) === s) return s
}

// The polygon and the ID have already been checked. Withhold parcel-specific
// numbers near edges, and when the selected street and recorded street conflict.
export function filingAt(key, point, shape, p, matched) {
  if (!['newton', 'mcdonald', 'jasper'].includes(key)) return
  if (border(point, shape) < 3) return { match: 'edge' }
  const street = key === 'jasper' ? p.address : p.situs
  if (street && matched && addressWords(street).join(' ') !== addressWords(matched.split(',')[0]).join(' '))
    return { match: 'street' }
  const item = { match: matched && street ? 'address' : 'pin' }
  if (key === 'jasper') {
    if (Number.isInteger(p.taxDistrict) && p.taxDistrict > 0 && p.taxDistrict < 10000)
      item.taxDistrict = p.taxDistrict
    if (
      typeof p.saleLabel === 'string' &&
      /^(?:0[1-9]|[12]\d|3[01])-(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)-\d{2}$/.test(p.saleLabel)
    )
      item.saleLabel = p.saleLabel
  } else {
    if (Number.isSafeInteger(p.assessed) && p.assessed > 0 && p.assessed < 1e10) item.assessed = p.assessed
    if (Number.isFinite(p.acres) && p.acres > 0 && p.acres < 10000) item.acres = p.acres
    const date = day(p.acquired, key === 'newton' ? '2026-09-21' : '2024-11-01')
    if (date) item.acquired = date
  }
  if ([p.book, p.page].every((s) => typeof s === 'string' && /^\d{1,6}$/.test(s) && Number(s) > 0))
    item.deed = 'Book ' + p.book + ', page ' + p.page
  return Object.keys(item).length > 1 ? item : undefined
}

const unpack = (data, maxOutputLength) => JSON.parse(inflateSync(data, { maxOutputLength }).toString('utf8'))
const keyFor = {
  water: 'water',
  zone: 'zone',
  plat: 'plat',
  sewer: 'sewerDistrict',
}
const safeText = (s) => typeof s === 'string' && s.length > 0 && s.length <= 120 && !/[<>\x00-\x1f]/.test(s)
const caution = (key, message, value = 'Check boundary') => ({
  key,
  value,
  available: false,
  note: message,
  shapes: [],
})
const zoneCheck = 'The maps disagree or the pin is close to a line. Confirm zoning with city planning.'
export function civicLayers(point, rows, boundaries, onlineZone) {
  if (!regionalPoint(point) || rows.length > 96) return []
  const groups = new Map()
  let bytes = 0
  for (const row of rows) {
    const { source, kind } = row
    if (!Object.hasOwn(editions, source) || !Object.hasOwn(keyFor, kind)) continue
    const shape = unpack(row.exact, 5000000)
    bytes += row.exact.length
    if (bytes > 5000000) throw Error('Oversized civic snapshot')
    const edge = border(point, shape) < (kind === 'water' ? 20 : 3)
    if (!edge && !booleanPointInPolygon(point, shape, { ignoreBoundary: true })) continue
    const info = JSON.parse(row.info)
    const options = groups.get(kind) || []
    options.push({ info, edge, source, outline: row.outline })
    groups.set(kind, options)
  }
  const layers = []
  for (const [kind, choices] of groups) {
    const key = keyFor[kind]
    const { source, info, outline, edge } = choices[0]
    const { city, code, name, estimated, description } = info
    if (choices.length !== 1 || edge) {
      layers.push(
        caution(
          key,
          kind === 'zone'
            ? zoneCheck
            : kind === 'water'
              ? 'The pin is close to a service boundary or more than one system is mapped here. Ask the utility to check the address.'
              : 'The pin is near a line or the maps overlap. Check the original records.',
        ),
      )
      continue
    }
    const data = {
      key,
      shapes: [],
      available: true,
      edition: editions[source],
    }
    if (kind === 'water') {
      if (!safeText(name) || typeof estimated !== 'boolean') continue
      data.estimated = estimated
      data.value = name
      data.note =
        (estimated
          ? 'EPA estimated this service area. '
          : 'The EPA map uses a reported service area here. ') +
        'Ask the utility to confirm service and connection costs.'
    } else {
      if (!safeText(city)) continue
      data.city = city
      if (kind === 'zone') {
        if (!safeText(code)) continue
        if (
          boundaries?.limits !== 'inside' ||
          boundaries.municipality !== city ||
          (onlineZone?.available && (onlineZone.value !== code || !onlineZone.note.startsWith(city + ' ')))
        ) {
          layers.push(caution(key, zoneCheck, 'Confirm zoning'))
          continue
        }
        data.value = code
        data.description = safeText(description) ? description : undefined
        data.note =
          city +
          ' zoning · ' +
          data.edition +
          '. ' +
          (data.description ? data.description + '. ' : '') +
          'Check permitted uses with the city.'
      } else if (kind === 'plat') {
        if (!safeText(name)) continue
        data.value = name
        data.date = day(info.date, '2026-12-21')
        if (Number.isInteger(info.year) && info.year >= 1820 && info.year <= 2026) data.year = info.year
        data.note =
          city + ' subdivision map · ' + data.edition + '. Confirm the recorded plat with the county.'
      } else {
        if (!safeText(code)) continue
        data.value = code
        data.note = city + ' sewer district · ' + data.edition + '. Ask the city if this lot is connected.'
      }
    }
    if (outline) {
      const g = unpack(outline, 100000)
      if (booleanPointInPolygon(point, g, { ignoreBoundary: true })) data.shapes = [g]
    }
    layers.push(data)
  }
  return layers
}

export function recordsIndex(dir) {
  const file = join(dir, 'records.sqlite')
  if (!existsSync(file)) return
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-6500')
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw Error('Check civic schema')
    const find = db.prepare(
      'SELECT source,kind,info,exact,outline FROM area WHERE west<=? AND east>=? AND south<=? AND north>=? ORDER BY id LIMIT 97',
    )
    const reports = db.prepare('SELECT items FROM report WHERE label=?')
    return {
      add(point, vicinity, report, property) {
        if (!regionalPoint(point) || !vicinity.county) return
        const [x, y] = point
        const online = report.layers.find((l) => l.key === 'zone')
        const local = civicLayers(
          point,
          find.all(x + 0.0003, x - 0.0003, y + 0.0003, y - 0.0003),
          vicinity.boundaries,
          online,
        )
        const ref = property.reference
        if (
          ref?.outline &&
          Object.hasOwn(mapEditions, ref.layer) &&
          !report.layers.some((l) => l.key === 'lots' && l.available)
        ) {
          local.push({
            key: 'lots',
            value: 'Mapped outline',
            available: true,
            edition: mapEditions[ref.layer],
            note: mapEditions[ref.layer] + '. Approximate boundary. Check the recorded plat or survey.',
            shapes: [{ type: 'Polygon', coordinates: ref.outline }],
          })
        }
        const checkedPlat = local.find((l) => l.key === 'plat')
        if (
          checkedPlat &&
          (!checkedPlat.available ||
            (property.plat?.subdivision &&
              checkedPlat.value.toUpperCase() !== property.plat.subdivision.toUpperCase()))
        ) {
          const i = local.indexOf(checkedPlat)
          local[i] = caution(
            'plat',
            'Several plats or conflicting records cover the pin. Confirm the plat with the county.',
            'Check plat',
          )
          delete property.plat
        }
        for (const item of local) {
          const i = report.layers.findIndex((l) => l.key === item.key)
          if (i < 0) report.layers.push(item)
          else report.layers[i] = item
        }
        const exact = property.matched
        if (
          vicinity.county !== 'Christian' ||
          !exact ||
          vicinity.near?.source !== 'Nixa' ||
          vicinity.near.title !== exact ||
          vicinity.near.feet > 3
        )
          return
        const row = reports.get(exact)
        if (!row || row.items.length > 48000) return
        const entries = JSON.parse(row.items)
        if (
          Array.isArray(entries) &&
          entries.length &&
          entries.every(
            (p) =>
              /^https:\/\/www\.nixa\.com\/wp-content\/uploads\/202[2-6]\/\d\d\/[\w.-]+\.pdf#page=[1-9]\d*$/i.test(
                p.url,
              ) &&
              /^202[2-6]-(0[1-9]|1[0-2])$/.test(p.period) &&
              safeText(p.id) &&
              safeText(p.type),
          )
        ) {
          property.permitHistory = entries
          delete property.permits
        }
      },
      close: () => db.close(),
    }
  } catch (e) {
    db.close()
    throw e
  }
}

// Suggestions are separate from the address-point index. They must never be
// promoted to a matched address or used as the basis for a person lookup.
export function lotSuggestions(db, text) {
  if (!db || typeof text !== 'string' || text.length > 100 || !/^\d/.test(text)) return []
  const results = []
  function add(row, label) {
    const point = [row.x, row.y]
    if (regionalPoint(point) && safeText(label))
      results.push({ title: label, point, source: 'Parcel map', zoom: 17 })
  }
  if (/^\d[\d .-]{6,42}\d$/.test(text)) {
    const id = text.replace(/\D/g, '')
    if (id.length < 8 || id.length > 38) return []
    for (const row of db
      .prepare('SELECT code,county,x,y FROM lot WHERE number=? ORDER BY county LIMIT 9')
      .all(id)) {
      if (/^\d[\d.-]{7,37}$/.test(row.code) && row.code.replace(/\D/g, '') === id)
        add(row, row.code + ', ' + row.county + ' County MO')
    }
    return results
  }
  const [num, ...terms] = addressWords(text)
  if (!/^[1-9]\d{0,5}$/.test(num) || !terms.length || terms.length > 15) return []
  const query = terms.join(' ')
  if (query.length < 2) return []
  for (const row of db
    .prepare('SELECT k,street,city,county,zip,x,y FROM road WHERE house=? ORDER BY k,county LIMIT 250')
    .iterate(num)) {
    const cities = [row.county + ' County', row.city].filter(Boolean).map((s) => addressWords(s).join(' '))
    const prefixes = [row.k, ...cities.map((c) => row.k + ' ' + c)]
    if (!prefixes.some((p) => [p, p + ' ' + row.zip, p + ' mo ' + row.zip].some((r) => r.startsWith(query))))
      continue
    add(row, num + ' ' + row.street + ', ' + (row.city || row.county + ' County') + ' MO ' + row.zip)
    if (results.length === 9) break
  }
  return results
}
export function locatorIndex(dir) {
  const file = join(dir, 'locator.sqlite')
  if (!existsSync(file)) return
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-2000')
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw Error('Check lot search')
    db.prepare('SELECT number,code,county,x,y FROM lot LIMIT 1').get()
    db.prepare('SELECT house,k,street,city,county,zip,x,y FROM road LIMIT 1').get()
    return { lookup: (text) => lotSuggestions(db, text), close: () => db.close() }
  } catch (e) {
    db.close()
    throw e
  }
}
