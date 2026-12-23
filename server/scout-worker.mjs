// A dedicated on-demand worker. All requests arrive from the authenticated office on
// a private socket. No database containing CRM or MLS data is opened by this worker.
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { inspect, photoTile, validTile, distance } from './scout-layers.mjs'
import { regionalPoint, pinKey } from '../src/desk/region.ts'
import { cityData, readCity } from './scout-planning.mjs'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { addressWords, matchesAddress, streetWords } from '../src/desk/address.ts'
import { propertyAt, buildingAt, greeneTax } from './scout-property.mjs'
import { parcelIndex } from './scout-parcels.mjs'
import { directoryAt, directoryIndex } from './scout-directory.mjs'
import { regionIndex } from './scout-region.mjs'
import { recordsIndex, locatorIndex } from './scout-records.mjs'

const fail = (message, status = 400) => Object.assign(new Error(message), { safe: message, status })
const human = (s) => s.replace(/[\u0000-\u001f<>]/g, '').slice(0, 100)
const equivalents = new Map(Object.entries(streetWords).map(([word, short]) => [short, word]))
function sameLabel(a, b) {
  const key = (s) => addressWords(s).join(' ')
  const x = key(a),
    y = key(b)
  if (x === y) return true
  if (/ mo \d{5}$/.test(x) && / mo \d{5}$/.test(y)) return false
  return x.replace(/ mo \d{5}$/, ' mo') === y.replace(/ mo \d{5}$/, ' mo')
}
export function distinctPlaces(rows, typed = '') {
  // Full-text search can find the same words in a different order. Rank an
  // exact street and city first, even when another source matched more loosely.
  // Preserve source priority for ties and keep alternative locations visible.
  if (rows.length > 1 && /^\d/.test(typed)) {
    const exact = [],
      other = []
    for (const row of rows) {
      if (row.zoom === 17 && matchesAddress(typed, row.title)) exact.push(row)
      else other.push(row)
    }
    rows = [...exact, ...other]
  }
  const output = []
  for (const row of rows) {
    if (
      output.some(
        (s) =>
          sameLabel(s.title, row.title) &&
          distance(s.point, { type: 'Point', coordinates: row.point }) <
            (['OpenStreetMap', 'US DOT'].includes(row.source) ? 40 : 12),
      )
    )
      continue
    output.push(row)
    if (output.length === 9) break
  }
  return output
}
export function searchTerms(text) {
  if (typeof text !== 'string' || text.length > 100) return []
  const words = addressWords(text)
  return words.length <= 18 ? words : []
}
export function lookup(db, text) {
  const tokens = searchTerms(text)
  if (!tokens.length || tokens.join('').length < 2) return []
  const query = tokens
    .map((w, i) => {
      const long = equivalents.get(w)
      if (['unit', 'apt', 'ste'].includes(w)) return '("unit" OR "apt" OR "apartment" OR "ste" OR "suite")'
      const term = '"' + w + '"' + (i === tokens.length - 1 && w.length > 1 && !/^\d+$/.test(w) ? '*' : '')
      return long && long !== w ? '(' + term + ' OR "' + long + '")' : term
    })
    .join(' AND ')
  const prefix = tokens.join(' ')
  const rows = db
    .prepare(
      'SELECT p.label,p.x,p.y,p.source,p.rank FROM search JOIN place p ON p.rowid=search.rowid WHERE search MATCH ? ORDER BY p.rank, (p.k LIKE ?) DESC, length(p.k),p.k LIMIT 30',
    )
    .all(query, prefix + '%')
  const results = []
  for (const v of rows) {
    const point = [v.x, v.y]
    if (!regionalPoint(point)) continue
    const title = human(v.label)
    if (
      !title ||
      ((v.rank === 1 || v.rank === 2) && /^\d+$/.test(tokens[0]) && addressWords(title)[0] !== tokens[0])
    )
      continue
    results.push({
      title,
      point,
      source: v.source,
      zoom: v.rank === 0 ? 12 : v.rank === 3 ? 15 : 17,
    })
  }
  return distinctPlaces(results, text)
}

const miles = (meters) => Math.round(meters / 160.9344) / 10
const minutes = (seconds) => Math.max(1, Math.round(seconds / 60))
export function driving(engine, points, loop) {
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.length > 10 ||
    !points.every(regionalPoint) ||
    new Set(points.map(pinKey)).size !== points.length ||
    typeof loop !== 'boolean'
  )
    throw fail('Choose 2–10 different pins.')
  return new Promise((resolve, reject) => {
    const unavailable = () =>
      reject(fail('No connected driving route found. Move pins closer to public roads and try again.'))
    try {
      engine.trip(
        {
          coordinates: points,
          geometries: 'geojson',
          overview: 'simplified',
          source: 'first',
          destination: loop ? 'any' : 'last',
          roundtrip: loop,
          steps: false,
          radiuses: points.map(() => 160),
        },
        (e, data) => {
          try {
            if (e || data.trips.length !== 1 || data.waypoints.length !== points.length) return unavailable()
            const r = data.trips[0],
              line = r.geometry.coordinates
            const stops = [],
              offsets = []
            for (const [i, w] of data.waypoints.entries()) {
              if (
                w.trips_index !== 0 ||
                !Number.isInteger(w.waypoint_index) ||
                w.waypoint_index < 0 ||
                w.waypoint_index >= points.length ||
                !Number.isFinite(w.distance) ||
                w.distance > 161
              )
                return unavailable()
              stops[w.waypoint_index] = i
              offsets[w.waypoint_index] = Math.round(w.distance * 3.28084)
            }
            if (
              !line?.length ||
              !(r.distance > 0) ||
              !Number.isFinite(r.duration) ||
              stops[0] !== 0 ||
              new Set(stops).size !== points.length ||
              (!loop && stops.at(-1) !== points.length - 1) ||
              r.legs.length !== points.length - (loop ? 0 : 1)
            )
              return unavailable()
            resolve({
              stops,
              offsets,
              miles: miles(r.distance),
              minutes: minutes(r.duration),
              line,
              legs: r.legs.map((l) => ({
                miles: miles(l.distance),
                minutes: minutes(l.duration),
              })),
            })
          } catch {
            unavailable()
          }
        },
      )
    } catch {
      unavailable()
    }
  })
}
export function identify(db, counties, point, supplement, directory) {
  if (!regionalPoint(point)) throw fail('Select a point in Southwest Missouri.')
  const matches = counties.filter((r) => booleanPointInPolygon(point, r.shape))
  const [x, y] = point
  const nearby = (db) =>
    db
      .prepare(
        'SELECT x,y,label,source,rank FROM place WHERE rank IN (1,2) AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?',
      )
      .all(x - 0.00044, x + 0.00044, y - 0.00036, y + 0.00036)
  const nearest = [
    ...nearby(db),
    ...(supplement ? nearby(supplement) : []),
    ...(directory ? nearby(directory) : []),
  ]
    .map((r) => ({
      ...r,
      feet: Math.round(distance(point, { type: 'Point', coordinates: [r.x, r.y] }) * 3.28084),
    }))
    .filter((r) => r.feet <= 120)
    .sort((a, b) => a.feet - b.feet || a.rank - b.rank)
  const best = nearest[0]
  // Do not assign a specific address if several occupy the same spot.
  const ambiguous = best && nearest.some((r) => r.feet <= best.feet + 5 && !sameLabel(r.label, best.label))
  const shared =
    ambiguous && best.feet <= 3
      ? distinctPlaces(
          nearest
            .filter((r) => r.feet <= 3)
            .map((r) => ({
              point: [r.x, r.y],
              title: human(r.label),
              source: r.source,
              zoom: 18,
            })),
        )
      : []
  return {
    county: matches.length === 1 ? matches[0].name : null,
    ...(shared.length > 1 && { choices: shared }),
    near:
      best && !ambiguous
        ? {
            feet: best.feet,
            title: human(best.label),
            point: [best.x, best.y],
            source: best.source,
          }
        : null,
  }
}
export function geography(dir) {
  const db = new DatabaseSync(join(dir, 'index.sqlite'), { readOnly: true })
  db.exec('PRAGMA trusted_schema=OFF;PRAGMA query_only=ON;PRAGMA cache_size=-16000')
  const tile = db.prepare('SELECT body FROM tile WHERE z=? AND x=? AND y=?')
  const info = Object.fromEntries(
    db
      .prepare('SELECT k,v FROM info')
      .all()
      .map((x) => [x.k, x.v]),
  )
  const additional = join(dir, 'addresses.sqlite')
  const supplement = existsSync(additional) ? new DatabaseSync(additional, { readOnly: true }) : null
  if (supplement) {
    supplement.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-8000')
    info.addressRelease = supplement.prepare("SELECT v FROM info WHERE k='release'").get().v
  }
  if (existsSync(join(dir, 'licenses.txt'))) info.notices = readFileSync(join(dir, 'licenses.txt'), 'utf8')
  const counties = db
    .prepare('SELECT name,shape FROM county')
    .all()
    .map((r) => ({ name: r.name, shape: JSON.parse(r.shape) }))
  let directory
  try {
    directory = directoryIndex(dir)
    if (directory) info.directoryRelease = directory.prepare("SELECT v FROM info WHERE k='release'").get().v
  } catch {
    console.warn('Scout address directory unavailable. Check the private map data release.')
  }
  let parcels
  try {
    parcels = parcelIndex(dir)
  } catch {
    // A damaged optional snapshot should not take the map or directions offline.
    console.warn('Scout parcel index unavailable. Check the private map data release.')
  }
  const region = regionIndex(dir, parcels)
  let civic
  let locator
  try {
    locator = locatorIndex(dir)
  } catch {
    console.warn('Scout parcel search unavailable. Check locator.sqlite.')
  }
  try {
    civic = recordsIndex(dir)
  } catch {
    console.warn('Scout local maps unavailable. Check records.sqlite.')
  }
  if (region.stats) info.region = region.stats
  const permitFile = join(dir, 'permits.json')
  const permits = existsSync(permitFile) ? new Map(JSON.parse(readFileSync(permitFile, 'utf8'))) : new Map()
  const shapes = join(dir, 'outlines.sqlite')
  const outlines = existsSync(shapes) ? new DatabaseSync(shapes, { readOnly: true }) : null
  if (outlines) {
    outlines.exec('PRAGMA trusted_schema=OFF;PRAGMA query_only=ON;PRAGMA cache_size=-5000')
    info.outlineRelease = outlines.prepare('SELECT release FROM info').get().release
  }
  const drive = join(dir, 'drive')
  const binding = join(drive, 'node_osrm.node')
  const installed = existsSync(binding) && existsSync(join(drive, 'ozarks.osrm.mldgr'))
  let engine
  const fonts = new Map(
    ['0-255', '256-511', '8192-8447'].map((range) => [
      range,
      readFileSync(join(dir, 'fonts', range + '.pbf')),
    ]),
  )
  async function file(name) {
    const [key, a, b, c] = String(name).split('/')
    if (key === 'font' && /^\d{1,5}-\d{1,5}$/.test(a))
      return ['application/x-protobuf', fonts.get(a) || Buffer.alloc(0)]
    const [z, x, y] = [a, b, c].map(Number)
    const vector = key === 'base' || key === 'region'
    if ((!vector && !['recent', 'prior'].includes(key)) || !validTile(z, x, y, !vector))
      throw fail('Outside the map.', 404)
    if (vector) {
      const bytes = key === 'region' ? region.body(z, x, y) : tile.get(z, x, y)?.body
      if (!bytes) return ['application/vnd.mapbox-vector-tile', Buffer.alloc(0)]
      return ['application/vnd.mapbox-vector-tile', bytes, true]
    }
    return ['image/jpeg', await photoTile(key, z, x, y)]
  }
  async function json(input) {
    switch (input.kind) {
      case 'info':
        return { ...info, route: installed }
      case 'search': {
        const local = lookup(db, input.text)
        if ((!supplement && !directory && !locator) || !/^\d/.test(input.text)) return local
        const priority = local.filter((r) => r.source !== 'OpenStreetMap')
        if (priority.length === 9 && searchTerms(input.text).length < 3) return priority
        const extra = supplement ? lookup(supplement, input.text) : []
        const state = directory ? lookup(directory, input.text) : []
        const rows = distinctPlaces(
          [...priority, ...extra, ...state, ...local.filter((r) => r.source === 'OpenStreetMap')],
          input.text,
        )
        if (!rows.some((p) => p.zoom === 17)) {
          const suggestions = locator?.lookup(input.text)
          if (suggestions?.length) return [...suggestions, ...rows].slice(0, 9)
          const hints = region.hints(input.text)
          if (hints.length) return [...hints, ...rows].slice(0, 9)
        }
        return rows
      }
      case 'nearby': {
        const vicinity = identify(db, counties, input.point, supplement, directory)
        if (vicinity.county) vicinity.boundaries = region.areaAt(input.point)
        try {
          const reference = region.at(input.point, vicinity.county)
          if (reference) vicinity.reference = reference
          const footprint = buildingAt(input.point, outlines)
          if (footprint) vicinity.footprint = footprint
        } catch {
          // A malformed outline must not prevent address selection.
        }
        return vicinity
      }
      case 'inspect': {
        const vicinity = identify(db, counties, input.point, supplement, directory)
        if (vicinity.county) vicinity.boundaries = region.areaAt(input.point)
        const [report, property] = await Promise.all([
          inspect(input.point, undefined, () => region.floodAt(input.point, vicinity.county)),
          propertyAt(input.point, vicinity, undefined, parcels?.at).catch(() => ({
            county: vicinity.county,
            missing: ['records'],
          })),
        ])
        if (
          property.matched &&
          vicinity.near?.source === 'Nixa' &&
          property.county === 'Christian' &&
          permits.has(property.matched)
        )
          property.permits = permits.get(property.matched)
        try {
          property.footprint = buildingAt(input.point, outlines)
        } catch {
          property.missing.push('outline')
        }
        try {
          property.reference = region.at(input.point, vicinity.county, property.matched || null)
        } catch {
          property.missing.push('reference')
        }
        try {
          civic?.add(input.point, vicinity, report, property)
        } catch {
          property.missing.push('civic')
        }
        if (directory) {
          try {
            directoryAt(directory, property, vicinity.near)
          } catch {
            property.missing.push('directory')
          }
        }
        if (property.history?.parcel && vicinity.near?.source === 'Springfield') {
          try {
            const tax = await greeneTax(property)
            if (tax) property.greeneTax = tax
          } catch {
            property.missing.push('greeneTax')
          }
        }
        return { ...report, property }
      }
      case 'trip':
        if (!installed) throw fail('The local driving map is offline.', 503)
        if (!engine) {
          const { OSRM } = createRequire(import.meta.url)(binding)
          engine = new OSRM({
            path: join(drive, 'ozarks.osrm'),
            algorithm: 'MLD',
            mmap_memory: true,
          })
        }
        return driving(engine, input.points, input.loop)
      case 'city':
        return cityData()
      case 'project':
        return readCity(input.id)
      default:
        throw fail('Unknown map request.')
    }
  }
  return {
    json,
    file,
    close: () => {
      region.close()
      civic?.close()
      locator?.close()
      directory?.close()
      parcels?.close()
      outlines?.close()
      supplement?.close()
      db.close()
    },
  }
}
export function worker(dir) {
  const service = geography(dir)
  let busy = 0
  const server = createServer(
    { maxHeaderSize: 1024, requestTimeout: 4000, headersTimeout: 3000 },
    async (req, res) => {
      const send = (code, type, bytes, compressed = false) => {
        res.writeHead(code, {
          'Content-Type': type,
          'Content-Length': bytes.length,
          'Cache-Control': 'no-store',
          Connection: 'close',
          ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
        })
        res.end(bytes)
      }
      const json = (code, content) => send(code, 'application/json', Buffer.from(JSON.stringify(content)))
      if (req.method !== 'POST' || req.url !== '/map' || req.headers['content-type'] !== 'application/json')
        return json(400, { error: 'Invalid request.' })
      if (busy >= 48)
        return json(429, {
          error: 'Please wait for the map to finish loading.',
        })
      busy++
      try {
        let body = ''
        for await (const part of req) {
          body += part.toString('utf8')
          if (body.length > 2600) return json(400, { error: 'Shorten this map request.' })
        }
        const input = JSON.parse(body)
        if (input.kind === 'file') return send(200, ...(await service.file(input.file)))
        json(200, await service.json(input))
      } catch (e) {
        json(e.status && e.safe ? e.status : 503, {
          error: e.safe || 'This source is unavailable. Try another location or check back later.',
        })
      } finally {
        busy--
      }
    },
  )
  server.on('close', service.close)
  return server
}

if (import.meta.main) {
  if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1' || !process.argv[2])
    throw Error('Expected one private map socket and a data directory.')
  const server = worker(resolve(process.argv[2]))
  const idle = setTimeout(() => server.close(), 120000)
  server.on('connection', () => idle.refresh())
  server.on('close', () => clearTimeout(idle))
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => server.close())
  server.listen({ fd: 3 })
}
