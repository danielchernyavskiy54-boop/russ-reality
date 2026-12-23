// Only the private map worker opens this regional, read-only spatial index.
// The dates here and in the report must be reviewed together when sources change.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { regionalPoint } from '../src/desk/region.ts'

const editions = {
  nixa: 1792681613701,
  sgf: 1689776707640,
  taney: 1796337473515,
  jasper: 1790363396148,
}
const tables = {
  parcel: 'nixa',
  history: 'sgf',
  taney: 'taney',
  jasper: 'jasper',
}

export function parcelIndex(directory) {
  const path = join(directory, 'parcels.sqlite')
  if (!existsSync(path)) return
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-10000')
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw Error('Unknown parcel schema.')
    const layers = db.prepare('SELECT layer,edition,indexed,rows FROM source').all()
    if (
      !['nixa', 'sgf', 'taney'].every((name) => layers.some((row) => row.layer === name)) ||
      new Set(layers.map((row) => row.layer)).size !== layers.length ||
      layers.some(
        (v) =>
          !Object.hasOwn(editions, v.layer) ||
          editions[v.layer] !== v.edition ||
          !(v.indexed > 0 && v.indexed <= v.rows),
      )
    )
      throw Error('Check parcel editions.')
    const check = db.prepare("SELECT 1 FROM sqlite_master WHERE name='building_check' AND type='table'").get()
      ? db.prepare('SELECT inside,edge FROM building_check WHERE id=?')
      : null
    const nearby = db.prepare(
      'SELECT id,feature FROM area WHERE west<=? AND east>=? AND south<=? AND north>=? AND layer=? LIMIT 65',
    )
    function at(key, point) {
      if (!Object.hasOwn(tables, key) || !layers.some((row) => row.layer === tables[key])) return
      if (!regionalPoint(point)) throw Error('Outside the parcel index.')
      const [x, y] = point
      const d = key === 'parcel' ? 0.00002 : 0
      const rows = nearby.all(x + d, x - d, y + d, y - d, tables[key])
      if (rows.length > 64) throw Error('Overlapping parcels.')
      let bytes = 0
      return {
        features: rows.map(({ id, feature }) => {
          const body = inflateSync(feature, { maxOutputLength: 2_000_000 })
          bytes += body.length
          if (bytes > 4_000_000) throw Error('Check parcel geometry.')
          const row = JSON.parse(body.toString('utf8'))
          if (check && key !== 'parcel') row.buildingCheck = check.get(id)
          return row
        }),
      }
    }
    return { at, close: () => db.close() }
  } catch (e) {
    db.close()
    throw e
  }
}
