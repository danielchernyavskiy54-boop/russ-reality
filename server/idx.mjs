// Isolated, unpublished SOMO staging importer. Never run inside the public preview process.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const endpoint = 'https://api.mlsgrid.com/v2/Property'
const text = (v) => (typeof v === 'string' ? v.trim() : '')
function time(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(value) || !Number.isFinite(Date.parse(value)))
    throw Error('Invalid change timestamp')
  return Date.parse(value)
}
// Deliberately restrictive. Resolve local field mappings with SOMO before public display.
export function candidate(row) {
  if (
    row.OriginatingSystemName !== 'somo' ||
    row.MlgCanView !== true ||
    !Array.isArray(row.MlgCanUse) ||
    !row.MlgCanUse.includes('IDX') ||
    row.StandardStatus !== 'Active' ||
    row.InternetEntireListingDisplayYN !== true ||
    row.InternetAddressDisplayYN !== true ||
    !Number.isFinite(row.ListPrice) ||
    row.ListPrice <= 0
  )
    return null
  const fields = {
    number: text(row.ListingId),
    firm: text(row.ListOfficeName),
    city: text(row.City),
    contact: text(row.ListOfficePhone) || text(row.ListOfficeEmail),
  }
  if (!Object.values(fields).every(Boolean)) return null
  return {
    ...fields,
    status: row.StandardStatus,
    price: row.ListPrice,
    timestamp: row.ModificationTimestamp,
  }
}
export function gridStore(path) {
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS replication(id INTEGER PRIMARY KEY CHECK(id=1),cursor TEXT,completed INTEGER) STRICT;
 INSERT OR IGNORE INTO replication VALUES(1,NULL,NULL);`)
  return db
}
export function currentListings(db, when = Date.now()) {
  const last = db.prepare('SELECT completed FROM replication').get().completed
  if (!last || when < last || when - last >= 12 * 60 * 60 * 1000) return []
  return db
    .prepare('SELECT data FROM listings')
    .all()
    .map((r) => JSON.parse(r.data))
}
export async function sync(db, getPage) {
  // A single writer updates the checkpoint only after all pages succeed. No new
  // checkpoint on failure. Consumers must not show old listings after a failed run.
  db.exec('BEGIN IMMEDIATE')
  try {
    const { cursor } = db.prepare('SELECT cursor FROM replication').get()
    let high = cursor
    const start = new URL(endpoint)
    const restriction = cursor
      ? 'ModificationTimestamp gt ' + new Date(time(cursor) - 1000).toISOString()
      : 'MlgCanView eq true'
    start.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and " + restriction)
    start.searchParams.set('$top', '500')
    let next = start.href
    const upsert = db.prepare('INSERT OR REPLACE INTO listings(key,data) VALUES(?,?)')
    const remove = db.prepare('DELETE FROM listings WHERE key=?')
    const visited = new Set()
    let count = 0
    while (next) {
      const url = new URL(next)
      if (
        url.origin !== 'https://api.mlsgrid.com' ||
        url.pathname !== '/v2/Property' ||
        url.username ||
        url.password ||
        visited.has(url.href) ||
        visited.size >= 2000
      )
        throw Error('Unexpected MLS pagination')
      visited.add(url.href)
      const page = await getPage(url)
      if (!Array.isArray(page.value)) throw Error('Missing listing rows')
      for (const row of page.value) {
        const key = text(row.ListingKey)
        if (!key || row.OriginatingSystemName !== 'somo') throw Error('Unexpected SOMO record')
        const stamp = time(row.ModificationTimestamp)
        if (stamp > Date.now() + 300000) throw Error('Future timestamp')
        if (!high || time(high) < stamp) high = row.ModificationTimestamp
        const entry = candidate(row)
        if (entry) upsert.run(key, JSON.stringify(entry))
        else remove.run(key)
        count++
      }
      next = page['@odata.nextLink'] ?? null
      if (next !== null && (!next || typeof next !== 'string')) throw Error('Invalid next page')
    }
    db.prepare('UPDATE replication SET cursor=?,completed=? WHERE id=1').run(high, Date.now())
    db.exec('COMMIT')
    return { processed: count, pages: visited.size }
  } catch (err) {
    db.exec('ROLLBACK')
    db.exec('UPDATE replication SET completed=NULL')
    throw err
  }
}
export async function approvedImport(dir, env) {
  if (env.SOMO_IDX_APPROVED !== 'yes' || !env.MLS_GRID_TOKEN || !dir?.startsWith('/'))
    throw Error('Approved staging license, private directory and server token required.')
  process.umask(0o077)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = gridStore(dir + '/idx.sqlite')
  try {
    return await sync(db, async (url) => {
      await wait(1000)
      const response = await fetch(url, {
        headers: { Authorization: 'Bearer ' + env.MLS_GRID_TOKEN, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
      })
      if (!response.ok) throw Error('MLS Grid returned status ' + response.status)
      return response.json()
    })
  } finally {
    db.close()
  }
}
if (import.meta.main) {
  try {
    console.log(await approvedImport(process.env.IDX_PRIVATE_DIR, process.env))
  } catch (error) {
    console.error('Import stopped.', error.message)
    process.exitCode = 1
  }
}
