// Manual import for the signed-in property report. Inputs and output stay outside all web roots.
import { DatabaseSync } from 'node:sqlite'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { regionalPoint } from '../src/desk/region.ts'
import { addressWords } from '../src/desk/address.ts'
import { distance } from '../server/scout-layers.mjs'
import { premisesAddress, premisesKey, publicOffice, validOfficeNumber } from '../server/scout-directory.mjs'

const [map, input, output] = process.argv.slice(2)
if (!map || !input || !output || existsSync(output))
  throw Error('Provide the map folder, filtered input folder and a new private file.')
const read = (name) => JSON.parse(readFileSync(join(input, name), 'utf8'))
const records = (name) => createInterface({ input: createReadStream(join(input, name)), crlfDelay: Infinity })
const edition = read('edition.json')
if (edition.date !== '2026-12-16.0' || !edition.eligible) throw Error('Review the directory release')
const db = new DatabaseSync(output)
const bases = ['index.sqlite', 'addresses.sqlite'].map(
  (f) => new DatabaseSync(join(map, f), { readOnly: true }),
)
const officials = read('offices.json')
db.exec(
  'PRAGMA temp_store=MEMORY; BEGIN;' +
    'CREATE TABLE info(k TEXT PRIMARY KEY,v TEXT);' +
    'CREATE TABLE place(source TEXT,k TEXT,label TEXT,x REAL,y REAL,rank INTEGER,county TEXT);' +
    'CREATE TABLE assessor(county TEXT PRIMARY KEY,phone TEXT NOT NULL,collector TEXT NOT NULL,email TEXT,recorder TEXT NOT NULL,recorderEmail TEXT);' +
    'CREATE TABLE office(label TEXT,x REAL,y REAL,name TEXT,phone TEXT,website TEXT,email TEXT,official INTEGER,place_id TEXT,providers TEXT,PRIMARY KEY(label,x,y,place_id)) WITHOUT ROWID',
)
const insert = db.prepare('INSERT INTO place VALUES (?,?,?,?,?,2,?)')
const counties = bases[0].prepare('SELECT name FROM county').all()
const ass = db.prepare('INSERT INTO assessor VALUES(?,?,?,?,?,?)')
for (const { name } of counties) {
  const { phone, collector, email, recorder, recorderEmail } = officials[name]
  if (![phone, collector, recorder].every(validOfficeNumber)) throw Error('Missing office phone for ' + name)
  ass.run(name, phone, collector, email || null, recorder, recorderEmail || null)
}

// Public main offices, checked directly against city websites on Dec 21, 2026.
// https://www.nixa.com/contact/
// https://www.bransonmo.gov/m/directory/department?did=17
// https://www.joplinmo.gov/government/city-facilities/joplin-city-hall
const civic = [
  {
    id: 'joplin',
    name: 'Joplin City Hall',
    phone: '4176240820',
    website: 'www.joplinmo.gov',
    street: '602 S Main St',
    city: 'Joplin',
    zip: '64801',
    x: -94.513755,
    y: 37.085284,
  },
  {
    id: 'nixa',
    name: 'Nixa City Hall',
    phone: '4177253785',
    website: 'www.nixa.com',
    street: '715 W Mt Vernon St',
    city: 'Nixa',
    zip: '65714',
    x: -93.309915,
    y: 37.043966,
  },
  {
    id: 'branson',
    name: 'Branson City Hall',
    phone: '4173343345',
    website: 'www.bransonmo.gov',
    street: '110 W Maddux St',
    city: 'Branson',
    zip: '65616',
    x: -93.21759,
    y: 36.641369,
  },
]
const directory = new Map()
const numbers = new Map()
let rows = 0
const register = (row) => {
  const key = premisesKey(row.street, row.city)
  if (!key || !regionalPoint([row.x, row.y]) || !/^6[45]\d{3}$/.test(row.zip)) return
  const safe = publicOffice(row)
  if (!safe) return
  if (!directory.has(key)) directory.set(key, [])
  directory.get(key).push({ ...safe, id: row.id, zip: row.zip, x: row.x, y: row.y, providers: row.providers })
  if (safe.phone && !safe.official) {
    const hosts = numbers.get(safe.phone) || new Set()
    hosts.add(safe.website?.replace(/^www\./, '') || safe.name.toLowerCase())
    numbers.set(safe.phone, hosts)
  }
}
for (const row of civic) register({ ...row, official: 1, providers: ['City website'] })
for await (const line of records('places.ndjson')) {
  register(JSON.parse(line))
  rows++
}
if (rows !== edition.eligible) throw Error('Incomplete directory file')
// Multiple sources can describe the same office. Prefer the city's listing,
// then the record with the most complete published contact information.
const quality = (v) => (v.official ? 10 : 0) + Number(!!v.email) + Number(!!v.website) + Number(!!v.phone)
for (const items of directory.values())
  items.sort((a, b) => quality(b) - quality(a) || a.id.localeCompare(b.id))
const contact = db.prepare('INSERT INTO office VALUES(?,?,?,?,?,?,?,?,?,?)')
function match(label, x, y) {
  const parsed = premisesAddress(label)
  const candidates = parsed && directory.get(parsed.key)
  if (!candidates) return
  const names = new Set(),
    hosts = new Set(),
    phones = new Set()
  for (const item of candidates) {
    // A postcode conflict or distant coordinates veto a matching street.
    if (parsed.zip && parsed.zip !== item.zip) continue
    const meters = distance([x, y], { type: 'Point', coordinates: [item.x, item.y] })
    if (!Number.isFinite(meters) || meters > (parsed.zip ? 95 : 45)) continue
    const name = item.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    const phone = item.official || numbers.get(item.phone)?.size === 1 ? item.phone : null
    const host = item.website?.replace(/^www\./, '')
    if (!name || names.has(name) || (phone && phones.has(phone)) || (host && hosts.has(host))) continue
    names.add(name)
    if (host) hosts.add(host)
    if (phone) phones.add(phone)
    contact.run(
      label,
      x,
      y,
      item.name,
      phone || null,
      item.website || null,
      item.email || null,
      +!!item.official,
      item.id,
      item.providers.join(', '),
    )
  }
}

// Keep existing street points authoritative. Reject an older second pin for the
// same house even when a provider abbreviates the street or locality differently.
const seen = new Set()
const near = bases.map((base) =>
  base.prepare('SELECT label,x,y FROM place WHERE rank IN (1,2) AND x BETWEEN ? AND ? AND y BETWEEN ? AND ?'),
)
const supplemental = (source) => source === 'Lebanon GIS' || source === 'Monett GIS'
// Cover the five-foot ambiguity buffer in the reverse lookup, including rounding.
const coincides = (a, b) => Math.abs(a.x - b.x) <= 0.000022 && Math.abs(a.y - b.y) <= 0.000018
const norm = (label) =>
  addressWords(label)
    .join(' ')
    .replace(/ \d{5}$/, '')
for (const base of bases) {
  for (const { label, x, y } of base.prepare('SELECT label,x,y FROM place WHERE rank IN (1,2)').iterate()) {
    seen.add(norm(label))
    match(label, x, y)
  }
}
const accepted = new Map()
const conflict = new Set()
const stats = { scanned: 0, previous: 0, ambiguous: 0, added: 0 }
for (const [filename, source] of [
  ['joplin.ndjson', 'Joplin'],
  ['westplains.ndjson', 'West Plains'],
  ['taney.ndjson', 'Taney GIS'],
  ['barry.ndjson', 'Barry GIS'],
  ['mo.ndjson', 'Missouri'],
  ['lebanon.ndjson', 'Lebanon GIS'],
  ['monett.ndjson', 'Monett GIS'],
]) {
  if (source !== 'Joplin' && source !== 'Missouri' && !existsSync(join(input, filename))) continue
  for await (const line of records(filename)) {
    const r = JSON.parse(line)
    stats.scanned++
    const { label, x, y, county } = r
    if (
      !regionalPoint([x, y]) ||
      typeof label !== 'string' ||
      !/^\d[\w ,.'&/-]{3,94}$/.test(label) ||
      !Object.hasOwn(officials, county)
    )
      throw Error('Invalid address projection')
    const key = norm(label)
    if (seen.has(key)) {
      stats.previous++
      continue
    }
    const first = label.split(' ')[0].toLowerCase()
    if (
      near.some((q) =>
        q
          .all(x - 0.00034, x + 0.00034, y - 0.00027, y + 0.00027)
          .some(
            (v) => v.label.split(' ')[0].toLowerCase() === first || (supplemental(source) && coincides(v, r)),
          ),
      )
    ) {
      stats.previous++
      continue
    }
    // A duplicate label far away could be an ambiguous rural address. Keep neither.
    const before = accepted.get(key)
    if (before) {
      // A city/county address update takes priority over the older statewide snapshot.
      if (source === 'Missouri' && before.source !== source) continue
      if (supplemental(source) && before.source !== source) {
        stats.previous++
        continue
      }
      if (Math.abs(before.x - x) > 0.00015 || Math.abs(before.y - y) > 0.00012) conflict.add(key)
      continue
    }
    accepted.set(key, { ...r, source })
  }
}
// A municipal point is a gap filler. Do not introduce a second pin for
// an existing street number or collapse different units into one household.
const places = [...accepted.entries()]
  .filter(([, r]) => ['Barry', 'Lawrence', 'Laclede'].includes(r.county))
  .sort((a, b) => a[1].x - b[1].x)
for (let i = 0; i < places.length; i++) {
  const [left, a] = places[i]
  for (let j = i + 1; j < places.length && places[j][1].x - a.x <= 0.00034; j++) {
    const [right, b] = places[j]
    if ((!supplemental(a.source) && !supplemental(b.source)) || Math.abs(b.y - a.y) > 0.00027) continue
    if (!coincides(a, b) && left.split(' ')[0] !== right.split(' ')[0]) continue
    if (supplemental(a.source)) conflict.add(left)
    if (supplemental(b.source)) conflict.add(right)
  }
}
for (const [key, { label, x, y, county, source }] of accepted) {
  if (conflict.has(key)) {
    stats.ambiguous++
    continue
  }
  insert.run(source, addressWords(label).join(' '), label, x, y, county)
  match(label, x, y)
  stats.added++
}
if (!stats.added) throw Error('No additional address points')
db.exec(
  "CREATE INDEX address_x ON place(x,y) WHERE rank IN (1,2); CREATE VIRTUAL TABLE search USING fts5(k,content='place',content_rowid='rowid',prefix='2 3');INSERT INTO search(search) VALUES('rebuild')",
)
const info = db.prepare('INSERT INTO info VALUES(?,?)')
for (const [k, v] of Object.entries({
  schema: 1,
  release: edition.date,
  addresses: stats.added,
  missouri: '2026-02-03',
  joplin: '2026-12-09',
  assessors: '2026-11',
  recorders: '2026-12-21',
}))
  info.run(k, String(v))
const tally = db
  .prepare(
    'SELECT count(distinct place_id) AS organizations,count(distinct phone) AS phones,count(distinct email) AS inboxes,count(distinct website) AS websites,count(distinct label) AS labels,count(distinct case when official=1 then place_id end) as cities FROM office',
  )
  .get()
if (tally.cities !== civic.length || !tally.phones) throw Error('Check verified city hall records')
db.exec('COMMIT')
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Damaged directory')
console.log(JSON.stringify({ stats, tally, assessors: counties.length, edition }))
for (const b of bases) b.close()
db.close()
