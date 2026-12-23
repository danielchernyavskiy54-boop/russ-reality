// Private, offline vector overlay. No assessor names, lead records, imagery or MLS files.
// node scripts/scout-map-tiles.mjs /private/map/folder /private/new/region.sqlite
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { gzipSync, inflateSync } from 'node:zlib'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { GeoJSONVT } from '@maplibre/geojson-vt'
import { fromGeojsonVt } from '@maplibre/vt-pbf'
import { bounds, regionalPoint } from '../src/desk/region.ts'

const extent = 8192
const detail = 15
const tileSize = 2 ** detail
const tx = (lng) => ((lng + 180) / 360) * tileSize
const ty = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * tileSize
const lng = (x) => (x / tileSize) * 360 - 180
const lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / tileSize))) * 180) / Math.PI
const roundPixel = (a) => Math.min(extent - 1, Math.max(0, Math.round(a * extent)))
const tag = (v) =>
  v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? +(v / 1000).toFixed(1) + 'k' : String(v)
const point = (x, y, tags) => ({ type: 1, geometry: [[roundPixel(x), roundPixel(y)]], tags })

export function encodeLayers(layers) {
  const data = fromGeojsonVt(layers, { version: 2, extent })
  const compressed = gzipSync(data, { level: 5 })
  if (compressed.length > 1_500_000) throw Error('Tile is too large for Scout')
  return compressed
}

// Count address points exactly once at every overview scale. Only detail tiles
// contain street labels. Always use the original coordinate for a selection,
// even when the vector tile rounds it to a nearby pixel.
export function addressGrid() {
  const levels = Array.from({ length: detail - 6 }, (_, i) => ({ z: 6 + i, cells: new Map() }))
  function add(x, y) {
    const px = tx(x),
      py = ty(y)
    for (const { z, cells } of levels) {
      const size = 2 ** (detail - z)
      const columns = z < 8 ? 7 : 5
      const col = Math.floor((px / size) * columns),
        row = Math.floor((py / size) * columns)
      const key = col * 1000000 + row
      let c = cells.get(key)
      if (!c) {
        c = { x: 0, y: 0, n: 0 }
        cells.set(key, c)
      }
      c.x += px / size
      c.y += py / size
      c.n++
    }
  }
  function write(callback) {
    for (const { z, cells } of levels) {
      const tiles = new Map()
      for (const c of cells.values()) {
        const dx = c.x / c.n,
          dy = c.y / c.n
        const x = Math.floor(dx),
          y = Math.floor(dy)
        const key = x * tileSize + y
        if (!tiles.has(key)) tiles.set(key, { x, y, features: [] })
        tiles.get(key).features.push(point(dx - x, dy - y, { count: c.n, text: tag(c.n) }))
      }
      cells.clear()
      for (const { x, y, features } of tiles.values()) callback(z, x, y, { districts: { features } })
    }
  }
  return { add, write }
}
function features(stmt, box, packed) {
  const list = []
  for (const row of stmt.iterate(...box)) {
    const geometry = packed
      ? JSON.parse(inflateSync(row.feature, { maxOutputLength: 2_000_000 })).geometry
      : JSON.parse(row.shape)
    if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon')
      list.push({ type: 'Feature', geometry, properties: row.clear === 1 ? { noOutline: 1 } : {} })
  }
  return list
}
function geometryIndex(list) {
  if (!list.length) return
  return new GeoJSONVT(
    { type: 'FeatureCollection', features: list },
    {
      extent,
      maxZoom: detail,
      indexMaxZoom: 0,
      indexMaxPoints: 1000000,
      tolerance: 1.5,
      buffer: 40,
    },
  )
}
export function build(folder, output) {
  if (!folder || !output || existsSync(output))
    throw Error('Provide a private map directory and a new tile database.')
  const open = (name) => {
    const db = new DatabaseSync(resolve(folder, name + '.sqlite'), { readOnly: true })
    db.exec('PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;PRAGMA cache_size=-8000')
    return db
  }
  const sources = ['index', 'addresses', 'directory'].map(open)
  const footprints = open('outlines')
  const parcels = open('parcels')
  const lots = open('lots')
  const out = new DatabaseSync(output)
  out.exec(
    'PRAGMA user_version=1;PRAGMA cache_size=-26000; CREATE TABLE tile(z INTEGER,x INTEGER,y INTEGER,body BLOB,PRIMARY KEY(z,x,y)) WITHOUT ROWID;CREATE TABLE info(k TEXT PRIMARY KEY,v INTEGER);BEGIN',
  )
  const put = out.prepare('INSERT INTO tile VALUES(?,?,?,?)')
  const counts = { addresses: 0, markers: 0, tiles: 0, parcels: 0, buildings: 0 }
  function write(z, x, y, layers) {
    if (!Object.keys(layers).length) return
    put.run(z, x, y, encodeLayers(layers))
    counts.tiles++
  }
  const grid = addressGrid()
  for (const db of sources) {
    for (const r of db.prepare('SELECT x,y FROM place WHERE rank IN (1,2)').iterate()) {
      if (!regionalPoint([r.x, r.y])) throw Error('Address outside map')
      grid.add(r.x, r.y)
      counts.addresses++
    }
  }
  grid.write(write)
  out.exec('COMMIT;BEGIN')
  console.log('Overview', counts.addresses, counts.tiles)
  const area = ' WHERE west<=? AND east>=? AND south<=? AND north>=?'
  const buildings = footprints.prepare('SELECT shape FROM outline' + area)
  const selectLand =
    'SELECT feature,(c.inside=0 AND c.edge=0) AS clear FROM area a LEFT JOIN building_check c ON a.id=c.id'
  const parcelsHere = parcels.prepare(selectLand + area + " AND layer!='nixa'")
  const lotsHere = lots.prepare(selectLand + area)
  counts.parcels =
    parcels.prepare("SELECT sum(indexed) AS n FROM source WHERE layer!='nixa'").get().n +
    lots.prepare('SELECT sum(count) AS n FROM source').get().n
  counts.buildings = footprints.prepare('SELECT count(*) AS n FROM outline').get().n
  const addresses = sources.map((db) =>
    db.prepare(
      'SELECT label,source,x,y FROM place WHERE rank IN (1,2) AND x>=? AND x<? AND y>? AND y<=? ORDER BY rank',
    ),
  )
  // One 8 x 8 tile block at a time, including a clipping margin for the lines.
  // This keeps memory bounded when a whole county has dense geometry.
  const n = 8
  let markers = 0
  const start = (t) => Math.floor(t / n) * n
  for (let i = start(tx(bounds[0])); i <= tx(bounds[2]); i += n) {
    for (let j = start(ty(bounds[3])); j <= ty(bounds[1]); j += n) {
      const box = [lng(i + n + 0.01), lng(i - 0.01), lat(j - 0.01), lat(j + n + 0.01)]
      const land = geometryIndex([...features(parcelsHere, box, true), ...features(lotsHere, box, true)])
      const roofs = geometryIndex(features(buildings, box, false))
      const points = new Map()
      const markerLabels = new Map()
      for (const stmt of addresses) {
        for (const r of stmt.iterate(lng(i), lng(i + n), lat(j + n), lat(j))) {
          markers++
          // An OSM building and its entrance may repeat the same address.
          // Keep both observations searchable but render one marker nearby.
          if (r.source === 'OpenStreetMap') {
            const match = markerLabels.get(r.label)
            if (match && Math.hypot((r.x - match.x) * 88100, (r.y - match.y) * 111320) < 35) continue
            markerLabels.set(r.label, r)
          }
          const px = tx(r.x),
            py = ty(r.y)
          const x = Math.floor(px),
            y = Math.floor(py)
          const k = x * tileSize + y
          if (!points.has(k)) points.set(k, new Map())
          const group = points.get(k)
          const a = Math.round(r.x * 1e6),
            b = Math.round(r.y * 1e6)
          const id = a + ',' + b
          if (group.has(id)) {
            group.get(id).tags.count++
          } else {
            group.set(
              id,
              point(px - x, py - y, {
                x: a,
                y: b,
                count: 1,
                title: r.label,
                source: r.source,
                number: r.label.match(/^\d+[A-Za-z]?/)?.[0] || '',
              }),
            )
            counts.markers++
          }
        }
      }
      if (!points.size && !land && !roofs) continue
      for (let x = i; x < i + n; x++)
        for (let y = j; y < j + n; y++) {
          if (lng(x + 1) < bounds[0] || lng(x) > bounds[2] || lat(y) < bounds[1] || lat(y + 1) > bounds[3])
            continue
          const layers = {}
          const sites = points.get(x * tileSize + y)
          if (sites?.size) layers.sites = { features: [...sites.values()] }
          const lot = land?.getTile(detail, x, y),
            building = roofs?.getTile(detail, x, y)
          if (lot?.features.length) layers.lots = lot
          if (building?.features.length) layers.buildings = building
          write(detail, x, y, layers)
        }
    }
    out.exec('COMMIT;BEGIN')
    if (i % 32 === 0) console.log(i, markers, counts.tiles)
  }
  if (markers !== counts.addresses) throw Error('Unequal map counts ' + markers + ' vs ' + counts.addresses)
  const publish = out.prepare('INSERT INTO info VALUES(?,?)')
  for (const [k, v] of Object.entries(counts)) publish.run(k, v)
  out.exec('COMMIT')
  if (out.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Tile index failed')
  console.log(JSON.stringify(counts))
  for (const db of [out, ...sources, footprints, parcels, lots]) db.close()
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  build(...process.argv.slice(2))
