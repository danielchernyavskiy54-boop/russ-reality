// The worker reads published map layers only. A point inside a polygon establishes
// a location on a dated reference map, never an address join or an owner match.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { regionalPoint } from '../src/desk/region.ts'
import { mappedFeet } from './scout-property.mjs'
import { distance } from './scout-layers.mjs'
import { filingAt } from './scout-records.mjs'
import { addressWords } from '../src/desk/address.ts'

const referenceLayers = {
  Christian: ['nixa', 1792681618261],
  Newton: ['newton', 1790796418326],
  McDonald: ['mcdonald', 1730492372566],
  Barry: ['barry', 1796218160938],
  Lawrence: ['lawrence', 1796218160938],
  Vernon: ['vernon', 1797467472540],
  Howell: ['howell', 1768874356603],
  Wright: ['wright', 1707748700125],
  Texas: ['texas', 1707748700249],
}
const parcelLayers = { Greene: 'history', Taney: 'taney', Jasper: 'jasper' }
const parcelFields = {
  history: 'PIN',
  taney: 'PropertyNumber',
  jasper: 'fullpin',
}
const label = (text) =>
  typeof text === 'string' && /^[a-zA-Z0-9 #&/.'()-]{1,80}$/.test(text.trim()) ? text.trim() : undefined
const lotId = (v) => (/^[0-9][0-9.-]{1,37}$/.test(String(v).trim()) ? String(v).trim() : undefined)

export function lotUnderPin(key, point, rows, matched) {
  if (!regionalPoint(point) || !Array.isArray(rows) || rows.length > 64) return
  const matches = rows.filter(
    (f) =>
      ['Polygon', 'MultiPolygon'].includes(f?.geometry?.type) &&
      booleanPointInPolygon(point, f.geometry, { ignoreBoundary: true }),
  )
  if (matches.length !== 1) return
  const { properties: p, geometry, buildingCheck } = matches[0]
  const sqft = mappedFeet(point, geometry)
  const value = { layer: key, sqft }
  if (
    buildingCheck &&
    [buildingCheck.inside, buildingCheck.edge].every((v) => Number.isSafeInteger(v) && v >= 0)
  ) {
    value.buildings = buildingCheck.inside
    value.edge = buildingCheck.edge > 0
  }
  if (key === 'nixa') {
    value.lot = label(p.lot)
    value.subdivision = label(p.subdivision)
    value.zoning = label(p.zoning)
  } else if (key === 'wright') {
    value.mapId = lotId(p.mapId)
  } else {
    const id = lotId(p[parcelFields[key] || 'parcel'])
    if (key === 'taney' && id !== lotId(p.uniformparcel_key)) return
    if (key === 'jasper' && id?.replace(/\D/g, '') !== lotId(p.pin)) return
    value.parcel = id
    if (id && matched !== undefined) {
      const filing = filingAt(key, point, geometry, p, matched)
      if (filing) value.filing = filing
    }
  }
  if (!value.parcel && !value.mapId && !value.lot && !sqft) return
  if (
    geometry.type === 'Polygon' &&
    geometry.coordinates.flat().length <= 350 &&
    geometry.coordinates.every((r) => r.every(regionalPoint))
  )
    value.outline = geometry.coordinates
  return value
}

function database(dir, file) {
  const path = join(dir, file + '.sqlite')
  if (!existsSync(path)) return
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF;PRAGMA query_only=ON;PRAGMA cache_size=-6000')
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw Error('Unknown map edition.')
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

// Only suggest a whole segment when its published range, parity, complete street
// name and city (or ZIP) agree. The centroid never becomes a property record.
export function streetHints(db, text) {
  if (!db || typeof text !== 'string' || text.length > 100) return []
  const parts = addressWords(text)
  if (!/^[1-9]\d{0,6}$/.test(parts[0]) || parts.length < 3 || parts.length > 18) return []
  const number = Number(parts.shift())
  const zip = /^\d{5}$/.test(parts.at(-1)) ? parts.pop() : ''
  if (parts.at(-1) === 'mo') parts.pop()
  const side = number % 2 ? 'O' : 'E'
  const rows = db.prepare(
    "SELECT street,city,county,zip,lo,hi,x,y,line FROM block WHERE k=? AND lo<=? AND hi>=? AND parity IN ('B',?) AND (?='' OR zip=?) ORDER BY hi-lo,county,x,y LIMIT 250",
  )
  const output = []
  const seen = new Set()
  for (let i = parts.length; i > 0; i--) {
    const place = parts.slice(i).join(' ')
    if (!place && !zip) continue
    const street = parts.slice(0, i).join(' ')
    for (const row of rows.iterate(street, number, number, side, zip, zip)) {
      if (
        place &&
        place !== addressWords(row.city).join(' ') &&
        place !== addressWords(row.county + ' County').join(' ')
      )
        continue
      if (seen.has(row.line)) continue
      const point = [row.x, row.y]
      const roadLine = JSON.parse(row.line)
      if (
        !regionalPoint(point) ||
        !Array.isArray(roadLine) ||
        roadLine.length < 2 ||
        roadLine.length > 150 ||
        !roadLine.every(regionalPoint)
      )
        continue
      seen.add(row.line)
      output.push({
        point,
        roadLine,
        title: row.street + ', ' + (row.city || row.county + ' County') + ', MO ' + row.zip,
        range: row.lo === row.hi ? String(row.lo) : row.lo + '–' + row.hi,
        source: 'Census street',
        zoom: 16,
      })
      if (output.length === 5) return output
    }
  }
  return output
}

// Never infer municipal boundaries from the postal city. Treat pins within
// 20 metres of either side of a line as uncertain, including boundary holes.
export function boundariesAt(point, rows) {
  if (!regionalPoint(point) || !Array.isArray(rows) || rows.length > 32) return
  const found = { place: [], cousub: [], school: [] }
  for (const row of rows) {
    const kind = ['unsd', 'elsd'].includes(row.kind) ? 'school' : row.kind
    if (!Object.hasOwn(found, kind)) continue
    const geometry = JSON.parse(row.shape)
    const lines = geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : geometry.coordinates
    if (distance(point, { type: 'MultiLineString', coordinates: lines }) < 20) {
      found[kind].push(null)
    } else if (booleanPointInPolygon(point, geometry, { ignoreBoundary: true })) {
      const name = label(row.name)
      found[kind].push(kind === 'place' && row.status !== 'A' ? null : name)
    }
  }
  const one = (entries) => (entries.length === 1 && entries[0]) || undefined
  if (!found.cousub.length) return
  return {
    limits: found.place.length === 0 ? 'outside' : one(found.place) ? 'inside' : 'check',
    municipality: one(found.place),
    township: one(found.cousub),
    district: one(found.school),
    districtEdge: found.school.length > 0 && !one(found.school),
  }
}

export function regionIndex(dir, parcels) {
  let tiles, lots, find, read, stats
  const lotEditions = new Set()
  let blocks
  let districts, areaQuery
  let flood, floodCell
  try {
    flood = database(dir, 'flood')
    floodCell = flood?.prepare(
      'SELECT edition,fetched,body FROM cell JOIN source USING(county) WHERE county=? AND x=? AND y=?',
    )
  } catch {
    flood?.close()
    flood = floodCell = undefined
    console.warn('Scout flood map unavailable. Check FEMA county files.')
  }
  // Read one padded cell from the matching jurisdiction. No county match, no fallback.
  function floodAt(point, county) {
    if (!floodCell || !county || !regionalPoint(point)) return
    const row = floodCell.get(county, Math.floor(point[0] * 50), Math.floor(point[1] * 50))
    if (!row) return
    const data = JSON.parse(inflateSync(row.body, { maxOutputLength: 8_000_000 }).toString('utf8'))
    return { data, edition: row.edition, fetched: row.fetched }
  }
  try {
    districts = database(dir, 'districts')
    if (districts) {
      const counts = Object.fromEntries(
        districts
          .prepare('SELECT kind,count(*) AS n FROM district GROUP BY kind')
          .all()
          .map((r) => [r.kind, r.n]),
      )
      if (counts.place !== 255 || counts.cousub !== 554 || counts.unsd !== 149 || counts.elsd !== 32)
        throw Error('Check Census boundaries')
      areaQuery = districts.prepare(
        'SELECT kind,name,status,shape FROM district WHERE west<=? AND east>=? AND south<=? AND north>=? LIMIT 33',
      )
    }
  } catch {
    districts?.close()
    districts = areaQuery = undefined
    console.warn('Scout district boundaries unavailable. Check TIGER files.')
  }
  function areaAt(point) {
    if (!areaQuery || !regionalPoint(point)) return
    const [x, y] = point
    try {
      return boundariesAt(point, areaQuery.all(x + 0.0003, x - 0.0003, y + 0.0003, y - 0.0003))
    } catch {
      return
    }
  }
  try {
    blocks = database(dir, 'streets')
    blocks?.prepare('SELECT k,lo,hi,parity,line FROM block LIMIT 1').get()
  } catch {
    blocks?.close()
    blocks = undefined
    console.warn('Scout street ranges unavailable. Check TIGER files.')
  }
  try {
    tiles = database(dir, 'region')
    if (tiles) {
      read = tiles.prepare('SELECT body FROM tile WHERE z=? AND x=? AND y=?')
      stats = Object.fromEntries(
        tiles
          .prepare('SELECT k,v FROM info')
          .all()
          .map((r) => [r.k, r.v]),
      )
      if (
        !['addresses', 'tiles', 'markers', 'parcels', 'buildings'].every(
          (k) => Number.isSafeInteger(stats[k]) && stats[k] > 0,
        )
      )
        throw Error('Incomplete tiles')
      stats.counties = tiles
        .prepare(
          'SELECT name,x,y,points,parcels,buildings,without_outline AS withoutOutline FROM coverage ORDER BY name',
        )
        .all()
      if (
        stats.counties.length !== 30 ||
        stats.counties.some(
          (c) =>
            !regionalPoint([c.x, c.y]) ||
            ![c.points, c.parcels, c.buildings, c.withoutOutline].every(
              (n) => Number.isSafeInteger(n) && n >= 0,
            ) ||
            c.withoutOutline > c.parcels,
        )
      )
        throw Error('Incomplete coverage')
      stats.withoutOutline = stats.counties.reduce((n, c) => n + c.withoutOutline, 0)
    }
  } catch {
    tiles?.close()
    tiles = read = stats = undefined
    console.warn('Scout map overlay unavailable. Check the private tile file.')
  }
  try {
    lots = database(dir, 'lots')
    if (lots) {
      const source = lots.prepare('SELECT layer,edition,count FROM source').all()
      // A partial import must never enable a mismatched source. Other counties
      // with verified editions can continue to operate independently.
      for (const [key, rev] of Object.values(referenceLayers)) {
        if (source.some((s) => s.layer === key && s.edition === rev && s.count > 0)) lotEditions.add(key)
      }
      if (!lotEditions.size) throw Error('Unexpected lot edition')
      find = lots.prepare(
        'SELECT feature,inside,edge FROM area a LEFT JOIN building_check c ON a.id=c.id WHERE west<=? AND east>=? AND south<=? AND north>=? AND layer=? LIMIT 65',
      )
    }
  } catch {
    lots?.close()
    lots = find = undefined
    console.warn('Scout lot layer unavailable. Check reference map editions.')
  }
  function at(point, county, matched) {
    if (!regionalPoint(point)) return
    const existing = parcelLayers[county]
    if (existing && parcels)
      return lotUnderPin(existing, point, parcels.at(existing, point)?.features, matched)
    if (!find || !Object.hasOwn(referenceLayers, county)) return
    const [key] = referenceLayers[county]
    if (!lotEditions.has(key)) return
    const [x, y] = point
    const rows = find.all(x, x, y, y, key)
    if (rows.length > 64) return
    let bytes = 0
    const candidates = rows.map(({ feature, inside, edge }) => {
      const b = inflateSync(feature, { maxOutputLength: 1_500_000 })
      bytes += b.length
      if (bytes > 4_000_000) throw Error('Lot data is too large')
      return {
        ...JSON.parse(b.toString('utf8')),
        buildingCheck: { inside, edge },
      }
    })
    return lotUnderPin(key, point, candidates, matched)
  }
  return {
    stats,
    at,
    areaAt,
    floodAt,
    hints: (text) => streetHints(blocks, text),
    body: (z, x, y) => read?.get(z, x, y)?.body,
    close: () => {
      tiles?.close()
      lots?.close()
      blocks?.close()
      districts?.close()
      flood?.close()
    },
  }
}
