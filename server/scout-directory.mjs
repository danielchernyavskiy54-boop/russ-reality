// Read-only companion for the private map. Never look up a business by proximity
// alone. Both the exact address record and the coordinates must be the ones indexed.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { addressWords } from '../src/desk/address.ts'

export function premisesKey(street, city) {
  const road = addressWords(street)
  if (!/^\d+[a-z]?$/.test(road[0]) || road.length < 2 || !city || /\bcounty$/i.test(city)) return
  // Treat # and Suite as equivalent. A bare street and a unit are different records.
  return (
    addressWords(street.replace(/#\s*(?=[a-z0-9])/gi, ' ste ')).join(' ') + '|' + addressWords(city).join(' ')
  )
}

export function premisesAddress(title) {
  const parts = /^([^,]+),\s*([a-z .'-]+?)(?:,\s*|\s+)MO(?:\s+(\d{5}))?$/i.exec(title)
  if (!parts) return
  const key = premisesKey(parts[1], parts[2])
  if (key) return { key, zip: parts[3] }
}

export const validOfficeNumber = (phone) =>
  typeof phone === 'string' && /^[2-9]\d{2}[2-9]\d{6}(?:x\d{1,5})?$/.test(phone)

// A directory record can only contribute a display name, business number,
// HTTPS host and a role inbox at that host. The client never gets a raw URL.
export function publicOffice(row) {
  if (
    typeof row.name !== 'string' ||
    !row.name.trim() ||
    row.name.length > 105 ||
    /[<>\u0000-\u001f@]/.test(row.name)
  )
    return
  const office = { name: row.name }
  if (validOfficeNumber(row.phone) && !row.phone.startsWith('900') && row.phone.slice(3, 6) !== '555')
    office.phone = row.phone
  const host = row.website
  if (
    typeof host === 'string' &&
    host.length <= 240 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|edu|gov|us|coop|bank|biz|travel|museum)$/.test(
      host,
    ) &&
    !/(^|\.)(?:gmail|outlook|yahoo|hotmail|facebook|example|aol|live|mail|icloud)\.(?:com|net|org)$|xn--/.test(
      host,
    )
  ) {
    office.website = host
    if (
      typeof row.email === 'string' &&
      /^(?:office|info|contact|hello|reception|welcome|customerservice|service|support|leasing|sales|reservations|frontdesk|inquiries|enquiries|admin|clerk|cityhall|general|customersupport|management|mail|cityclerk|library|help)@/.test(
        row.email,
      ) &&
      row.email.slice(row.email.indexOf('@') + 1) === host.replace(/^www\./, '')
    )
      office.email = row.email
  }
  if (row.official === 1) office.official = true
  return office
}

export function directoryAt(db, property, near) {
  if (property.county) {
    const { phone, collector, email, recorder, recorderEmail } =
      db.prepare('SELECT * FROM assessor WHERE county=?').get(property.county) || {}
    if (validOfficeNumber(phone)) property.assessor = phone
    if (validOfficeNumber(collector)) property.collector = collector
    if (validOfficeNumber(recorder)) property.recorder = recorder
    if (typeof recorderEmail === 'string' && /^recorder@[a-z0-9-]+\.(?:gov|org)$/.test(recorderEmail))
      property.recorderEmail = recorderEmail
    if (
      typeof email === 'string' &&
      /^(?:assessor|assessoroffice|assessoronline|realestate|assessors?\.office)@[a-z0-9.-]+\.(?:gov|us|org|net|com)$/.test(
        email,
      )
    )
      property.assessorEmail = email
  }
  if (!property.matched || property.matched !== near?.title || !property.county) return
  const matches = db
    .prepare(
      'SELECT name,phone,website,email,official FROM office WHERE label=? AND x=? AND y=? ORDER BY official DESC, name COLLATE NOCASE',
    )
    .all(property.matched, ...near.point)
    .map(publicOffice)
    .filter(Boolean)
  if (matches.length) property.organizations = matches
}

export function directoryIndex(dir) {
  const path = join(dir, 'directory.sqlite')
  if (!existsSync(path)) return
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA cache_size=-6000')
    if (db.prepare("SELECT v FROM info WHERE k='schema'").get()?.v !== '1')
      throw Error('Unexpected directory version')
    db.prepare('SELECT name,phone,website,email,official,label,x,y FROM office LIMIT 0').get()
    db.prepare('SELECT county,phone,collector,email FROM assessor LIMIT 0').get()
    db.prepare(
      'SELECT p.label,p.x,p.y,p.source,p.rank FROM search JOIN place p ON p.rowid=search.rowid LIMIT 0',
    ).get()
    return db
  } catch (e) {
    db.close()
    throw e
  }
}
