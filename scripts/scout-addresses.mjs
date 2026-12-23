// Manual build only. Input is the address theme from Overture, projected to
// number,street,unit,postcode,postal_city,address_levels,country,bbox,sources
// as newline-delimited JSON. Only US DOT public-domain address points qualify.
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { addressWords } from '../src/desk/address.ts'
import { regionalPoint } from '../src/desk/region.ts'

const [base, release, output] = process.argv.slice(2)
if (!base || !/^\d{4}-\d\d-\d\d\.\d+$/.test(release) || !output || existsSync(output))
  throw Error('Provide a read-only base index, release and new output path.')
const index = new DatabaseSync(base, { readOnly: true })
const db = new DatabaseSync(output)
db.exec(
  'CREATE TABLE place(source TEXT,k TEXT,label TEXT,x REAL,y REAL,rank INTEGER);CREATE UNIQUE INDEX places ON place(k,round(x,4),round(y,4));CREATE TABLE info(k TEXT PRIMARY KEY, v TEXT);BEGIN',
)
const insert = db.prepare("INSERT OR IGNORE INTO place VALUES('US DOT',?,?,?,?,2)")
const primary = new Set()
const norm = (s) => addressWords(s).join(' ')
for (const { label } of index.prepare('SELECT label FROM place WHERE rank=1').iterate()) {
  const key = norm(label)
  primary.add(key.replace(/ \d{5}$/, ''))
}
const near = index.prepare(
  'SELECT label FROM place WHERE rank IN (1,2) AND rank=1 AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?',
)
const pretty = (s) =>
  s
    .trim()
    .split(/\s+/g)
    .map((w) =>
      /^(?:US|MO|NE|NW|SE|SW)$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase(),
    )
    .join(' ')
let total = 0
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const a = JSON.parse(line)
  if (
    a.country !== 'US' ||
    a.address_levels?.[0]?.value !== 'MO' ||
    a.sources?.length !== 1 ||
    a.sources[0].dataset !== 'National Address Database' ||
    a.sources[0].license !== 'LicenseRef-Public-Domain-US'
  )
    continue
  const x = a.bbox?.xmin,
    y = a.bbox?.ymin
  if (
    !regionalPoint([x, y]) ||
    !/^6[45]\d{3}$/.test(a.postcode) ||
    !/^[1-9]\d{0,6}[a-z]?$/i.test(a.number) ||
    !a.street?.trim() ||
    !a.postal_city?.trim()
  )
    continue
  let road = pretty(a.street)
  const tokens = road.split(' ')
  if (tokens.length > 2 && norm(tokens.at(-1)) === norm(tokens.at(-2))) road = tokens.slice(0, -1).join(' ')
  const unit = a.unit?.trim()
  if (unit && !/^(?:(?:apt|unit|ste|suite|lot|#) ?)?[0-9A-Za-z-]{1,8}$/i.test(unit)) continue
  const extra = unit ? ' ' + (/^(apt|unit|ste|suite|lot|#)/i.test(unit) ? unit : 'Unit ' + unit) : ''
  const street = a.number + ' ' + road + extra
  const label = street + ', ' + pretty(a.postal_city) + ', MO ' + a.postcode
  if (label.length > 90 || !/^[\w ,.'#/-]+$/.test(label)) continue
  const key = norm(label)
  if (primary.has(key.replace(/ \d{5}$/, ''))) continue
  // Don't let an older national observation create an alternate pin at a local address.
  if (
    near
      .all(x - 0.00035, x + 0.00035, y - 0.00028, y + 0.00028)
      .some((r) => addressWords(r.label)[0] === String(a.number).toLowerCase())
  )
    continue
  total += insert.run(key, label, +x.toFixed(6), +y.toFixed(6)).changes
}
if (!total) throw Error('No supplemental addresses')
db.prepare('INSERT INTO info VALUES(?,?)').run('release', release)
db.prepare('INSERT INTO info VALUES(?,?)').run('addresses', String(total))
db.exec(
  "CREATE INDEX address_x ON place(x,y) WHERE rank IN (1,2);CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid',prefix='2 3');INSERT INTO search(search) VALUES('rebuild');COMMIT",
)
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Invalid supplement')
db.close()
index.close()
console.log(total + ' supplemental US DOT address points')
