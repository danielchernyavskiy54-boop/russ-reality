// Offline companion to scout-streets.py. Index street segments, never estimated house numbers.
import { createInterface } from 'node:readline'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { regionalPoint } from '../src/desk/region.ts'
import { addressWords } from '../src/desk/address.ts'

const file = process.argv[2]
if (!file || existsSync(file)) throw Error('Provide a new street index.')
const db = new DatabaseSync(file)
db.exec(
  'PRAGMA user_version=1;BEGIN;CREATE TABLE block (k TEXT, street TEXT,city TEXT,county TEXT,zip TEXT,lo INTEGER,hi INTEGER,parity TEXT,x REAL,y REAL,line TEXT)',
)
const save = db.prepare('INSERT INTO block VALUES(?,?,?,?,?,?,?,?,?,?,?)')
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const [street, city, county, zip, lo, hi, parity, x, y, geometry] = JSON.parse(line)
  if (
    !regionalPoint([x, y]) ||
    !geometry.every(regionalPoint) ||
    geometry.length < 2 ||
    geometry.length > 150 ||
    !Number.isSafeInteger(hi) ||
    !Number.isSafeInteger(lo) ||
    hi < lo ||
    !['O', 'E', 'B'].includes(parity) ||
    !/^6[45]\d{3}$/.test(zip)
  )
    throw Error('Invalid segment')
  save.run(
    addressWords(street).join(' '),
    street,
    city,
    county,
    zip,
    lo,
    hi,
    parity,
    x,
    y,
    JSON.stringify(geometry),
  )
}
db.exec('CREATE INDEX label ON block(k,lo,hi);')
const summary = db
  .prepare('SELECT count(DISTINCT county) counties,count(*) sides,count(DISTINCT line) lines FROM block')
  .get()
if (summary.counties !== 30) throw Error('Missing county street ranges')
db.exec('COMMIT')
if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('Check street index')
db.close()
console.log(summary)
