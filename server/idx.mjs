// Isolated, unpublished SOMO staging importer. Never run inside the public preview process.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { chooseCover, imageLimit, pageLimit, propertyPage, readCover, readPage } from './idx-transport.mjs'

const endpoint = 'https://api.mlsgrid.com/v2/Property'
// MLS Grid drops records marked MlgCanView=false after seven days. An older
// checkpoint cannot establish that a previously imported home is still visible.
const removalWindow = 7 * 24 * 60 * 60 * 1000
const freshFor = 12 * 60 * 60 * 1000
class ReseedRequired extends Error {
  constructor() {
    super('MLS removal history is incomplete. A clean reseed into a new, empty private database is required.')
  }
}
class ImportModeMismatch extends Error {
  constructor() {
    super('Interrupted import uses a different photo setting. Resume with the original options.')
  }
}
const selectedFields = [
  'OriginatingSystemName',
  'ListingKey',
  'ModificationTimestamp',
  'MlgCanView',
  'MlgCanUse',
  'StandardStatus',
  'InternetEntireListingDisplayYN',
  'InternetAddressDisplayYN',
  'ListPrice',
  'ListingId',
  'ListOfficeName',
  'ListOfficePhone',
  'ListOfficeEmail',
  'City',
].join(',')
const text = (v) => (typeof v === 'string' ? v.trim() : '')
function timestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 19) !== value.slice(0, 19)
  )
    throw Error('Invalid change timestamp')
  if (Date.parse(value) > Date.now() + 300000) throw Error('Future timestamp')
  // Date.parse truncates sub-millisecond precision. Preserve the exact original
  // value in the filter and compare fixed-width UTC values when finding the max.
  return value.slice(0, 19) + value.slice(20, -1).padEnd(7, '0')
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
    number: text(row.ListingId).replace(/^SOM/, ''),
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
  try {
    db.exec(`PRAGMA secure_delete=ON; PRAGMA busy_timeout=5000; PRAGMA temp_store=MEMORY;
 BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS incoming(key TEXT PRIMARY KEY,data TEXT NOT NULL,media_key TEXT) STRICT;
 CREATE TABLE IF NOT EXISTS downloads(media_key TEXT PRIMARY KEY,listing TEXT NOT NULL,jpeg BLOB NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS covers(listing TEXT PRIMARY KEY,media_key TEXT UNIQUE NOT NULL,jpeg BLOB NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS usage(minute INTEGER PRIMARY KEY,requests INTEGER NOT NULL,bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS attempts(digest TEXT PRIMARY KEY,started INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS transfer(id INTEGER PRIMARY KEY CHECK(id=1),started INTEGER NOT NULL,
   full INTEGER NOT NULL,high TEXT,next TEXT NOT NULL,pages INTEGER NOT NULL,media INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS replication(id INTEGER PRIMARY KEY CHECK(id=1),cursor TEXT,completed INTEGER,
   started INTEGER,state TEXT NOT NULL DEFAULT 'new') STRICT;
 INSERT OR IGNORE INTO replication(id,cursor,completed) VALUES(1,NULL,NULL);`)
    const columns = db
      .prepare('PRAGMA table_info(replication)')
      .all()
      .map((col) => col.name)
    if (!columns.includes('started')) db.exec('ALTER TABLE replication ADD COLUMN started INTEGER')
    if (!columns.includes('state')) {
      // Old versions cleared completed on failure and wrote partial deltas directly
      // to listings. Only a finished, dated snapshot can be carried forward.
      db.exec(`ALTER TABLE replication ADD COLUMN state TEXT NOT NULL DEFAULT 'new';
        UPDATE replication SET state=CASE
          WHEN EXISTS(SELECT 1 FROM transfer) THEN 'reseed'
          WHEN started IS NOT NULL AND completed IS NOT NULL THEN 'ready'
          WHEN cursor IS NULL AND completed IS NULL AND started IS NULL THEN 'new'
          ELSE 'reseed' END,
          completed=CASE WHEN started IS NOT NULL THEN completed END;`)
    }
    if (
      !db
        .prepare('PRAGMA table_info(incoming)')
        .all()
        .some((col) => col.name === 'media_key')
    )
      db.exec('ALTER TABLE incoming ADD COLUMN media_key TEXT')
    // Every pre-upgrade staging job requested covers. A continuation can
    // contain only an opaque skip token, so the URL alone cannot prove mode.
    if (!db.prepare("SELECT 1 FROM pragma_table_info('transfer') WHERE name='media'").get())
      db.exec('ALTER TABLE transfer ADD COLUMN media INTEGER NOT NULL DEFAULT 1')
    if (!safeCheckpoint(db, Date.now())) markReseedRequired(db)
    db.exec('COMMIT')
    return db
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    db.close()
    throw error
  }
}

function withinWindow(start, now) {
  return Number.isSafeInteger(start) && start > 0 && start <= now && now - start < removalWindow
}

function markReseedRequired(db) {
  db.exec("UPDATE replication SET state='reseed' WHERE id=1 AND state!='reseed'")
}

// The feed cursor dates a listing change. A quiet feed can have an old
// cursor even when every poll succeeded. Check local history before deciding
// whether to resume, start a delta or honor an explicit full import.
function safeCheckpoint(db, now) {
  const last = db.prepare('SELECT * FROM replication WHERE id=1').get()
  if (!last || last.state === 'reseed') return
  const transfer = db.prepare('SELECT * FROM transfer WHERE id=1').get()
  if ((last.state === 'syncing') !== !!transfer) return
  if (transfer) {
    if (!withinWindow(transfer.started, now) || !transfer.next || ![0, 1].includes(transfer.full)) return
    if (!transfer.full && !last.cursor) return
  } else if (db.prepare('SELECT 1 FROM incoming UNION ALL SELECT 1 FROM downloads LIMIT 1').get()) return
  if (
    last.cursor === null &&
    db.prepare('SELECT 1 FROM listings UNION ALL SELECT 1 FROM covers LIMIT 1').get()
  )
    return
  // An empty first import can resume its own staged pages without ever
  // having had a successful sync. Existing listings cannot take this path.
  if (last.started === null && last.completed === null) {
    if (last.cursor !== null || (last.state !== 'new' && transfer?.full !== 1)) return
  } else if (
    !['ready', 'syncing'].includes(last.state) ||
    !withinWindow(last.started, now) ||
    !withinWindow(last.completed, now) ||
    last.completed < last.started ||
    last.completed > (transfer?.started ?? now)
  )
    return
  try {
    if (last.cursor !== null) timestamp(last.cursor)
    if (transfer?.high != null) timestamp(transfer.high)
  } catch {
    return
  }
  return { last, transfer }
}

// Check visibility in the same SQL statement as the read, including for photos.
const readable = `EXISTS(SELECT 1 FROM replication WHERE id=1 AND state='ready'
  AND completed BETWEEN ? AND ? AND started BETWEEN ? AND completed
  AND (length(cursor)>0 OR NOT EXISTS(SELECT 1 FROM listings)))`
const readWindow = (when) => [when - freshFor + 1, when, when - removalWindow + 1]
export function currentListings(db, when = Date.now()) {
  return db
    .prepare('SELECT data FROM listings WHERE ' + readable)
    .all(...readWindow(when))
    .map((r) => JSON.parse(r.data))
}
export function currentCover(db, key, when = Date.now()) {
  return (
    db
      .prepare('SELECT jpeg FROM covers JOIN listings ON key=listing WHERE listing=? AND ' + readable)
      .get(key, ...readWindow(when))?.jpeg ?? null
  )
}

function firstPage(cursor, media) {
  const start = new URL(endpoint)
  const restriction = cursor ? 'ModificationTimestamp gt ' + cursor : 'MlgCanView eq true'
  start.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and " + restriction)
  start.searchParams.set('$select', selectedFields)
  if (media) start.searchParams.set('$expand', 'Media')
  start.searchParams.set('$top', media ? '50' : '500')
  return start.href
}

export async function sync(db, getPage, { rebuild = false, listingsOnly = false, getCover } = {}) {
  const withMedia = !listingsOnly && !!getCover
  // Mark unavailable before the first network request. Even a process kill must
  // leave partial work hidden. Save the provider's continuation with each page.
  db.exec('BEGIN IMMEDIATE')
  try {
    const now = Date.now()
    const history = safeCheckpoint(db, now)
    if (!history) throw new ReseedRequired()
    const previous = history.last
    const partial = !rebuild && history.transfer
    if (partial && partial.media !== +withMedia) throw new ImportModeMismatch()
    const started = partial?.started ?? now
    const cursor = rebuild ? null : previous.cursor
    const full = partial ? !!partial.full : !cursor
    const since = previous.started ?? started
    let high = partial?.high ?? (full ? null : cursor)
    let next = partial?.next ?? firstPage(high, withMedia)
    let pages = partial?.pages ?? 0
    const checkpoint = db.prepare(
      'INSERT OR REPLACE INTO transfer(id,started,full,high,next,pages,media) VALUES(1,?,?,?,?,?,?)',
    )
    if (!partial) {
      db.exec('DELETE FROM incoming')
      checkpoint.run(started, +full, high, next, pages, +withMedia)
    }
    // started/completed always describe the last verified sync. Only state
    // changes on a failed attempt, independently of resumable page progress.
    db.exec("UPDATE replication SET state='syncing'; COMMIT; BEGIN IMMEDIATE")
    const stage = db.prepare('INSERT OR REPLACE INTO incoming(key,data,media_key) VALUES(?,?,?)')
    const savedCover = db.prepare(
      'SELECT listing FROM covers WHERE media_key=? UNION ALL SELECT listing FROM downloads WHERE media_key=?',
    )
    const storeCover = db.prepare('INSERT INTO downloads(media_key,listing,jpeg) VALUES(?,?,?)')
    const visited = new Set()
    let count = 0
    let downloaded = 0
    while (next) {
      if (!withinWindow(since, Date.now())) throw new ReseedRequired()
      const url = propertyPage(next, withMedia)
      if (visited.has(url.href) || pages >= 40000) throw Error('Unexpected MLS pagination')
      visited.add(url.href)
      const page = await getPage(url)
      if (!Array.isArray(page?.value)) throw Error('Missing listing rows')
      next = page['@odata.nextLink'] ?? null
      if (next !== null) {
        if (typeof next !== 'string' || visited.has(propertyPage(next, withMedia).href))
          throw Error('Unexpected MLS pagination')
      }
      // Network budget and photo writes can commit mid-page. Buffer the
      // listing changes until the whole page is valid and can be checkpointed.
      const changes = []
      for (const row of page.value) {
        const key = text(row?.ListingKey)
        if (!key || row.OriginatingSystemName !== 'somo') throw Error('Unexpected SOMO record')
        const stamp = timestamp(row.ModificationTimestamp)
        if (!high || timestamp(high) < stamp) high = row.ModificationTimestamp
        count++
        const entry = candidate(row)
        const photo = entry && withMedia && chooseCover(row.Media)
        changes.push([key, JSON.stringify(entry), photo?.MediaKey ?? null])
        if (!photo) continue
        const saved = savedCover.get(photo.MediaKey, photo.MediaKey)
        if (saved && saved.listing !== key) throw Error('Inconsistent MLS media key')
        if (!saved) {
          if (!withinWindow(since, Date.now())) throw new ReseedRequired()
          const bytes = await getCover(photo.MediaURL, photo.MediaKey)
          storeCover.run(photo.MediaKey, key, bytes)
          // Persist each successful download before requesting another one.
          // Replaying an interrupted page reuses that image by MediaKey.
          db.exec('COMMIT; BEGIN IMMEDIATE')
          downloaded++
        }
      }
      for (const change of changes) stage.run(...change)
      pages++
      if (next) {
        checkpoint.run(started, +full, high, next, pages, +withMedia)
        db.exec('COMMIT; BEGIN IMMEDIATE')
      }
    }
    // JSON null is a removal. Promote the entire batch, including images and
    // the verified checkpoint, in one transaction after the last page.
    if (full) db.exec('DELETE FROM listings')
    db.exec(`DELETE FROM listings WHERE key IN (SELECT key FROM incoming WHERE data='null');
      INSERT OR REPLACE INTO listings SELECT key,data FROM incoming WHERE data!='null';
      DELETE FROM covers WHERE listing IN (SELECT key FROM incoming WHERE media_key IS NULL);
      INSERT OR REPLACE INTO covers(listing,media_key,jpeg)
        SELECT listing,d.media_key,jpeg FROM downloads d JOIN incoming i ON i.key=d.listing AND i.media_key=d.media_key;
      DELETE FROM incoming; DELETE FROM downloads; DELETE FROM transfer;`)
    if (full) db.exec('DELETE FROM covers WHERE listing NOT IN (SELECT key FROM listings)')
    const completed = Date.now()
    if (completed < started || !withinWindow(since, completed)) throw new ReseedRequired()
    const result = db
      .prepare(
        "UPDATE replication SET cursor=?,completed=?,started=?,state='ready' WHERE id=1 AND state='syncing'",
      )
      .run(high, completed, started)
    if (result.changes !== 1) throw new ReseedRequired()
    db.exec('COMMIT')
    return { processed: count, pages: visited.size, downloaded }
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK')
    if (err instanceof ReseedRequired) markReseedRequired(db)
    throw err
  }
}

function privateStore(dir) {
  if (!dir || !isAbsolute(dir)) throw Error('A private absolute directory is required.')
  const mask = process.umask(0o077)
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const permissions = lstatSync(dir)
    if (
      !permissions.isDirectory() ||
      permissions.uid !== process.getuid() ||
      permissions.mode & 0o077 ||
      realpathSync(dir) !== dir
    )
      throw Error('Use an owner-only staging directory without symbolic links.')
    const file = join(dir, 'idx.sqlite')
    for (const suffix of ['', '-journal', '-shm', '-wal']) {
      const stats = lstatSync(file + suffix, { throwIfNoEntry: false })
      if (
        stats &&
        (!stats.isFile() || stats.nlink !== 1 || stats.uid !== process.getuid() || stats.mode & 0o077)
      )
        throw Error('Unsafe staging database permissions.')
    }
    return gridStore(file)
  } finally {
    process.umask(mask)
  }
}

export function stageStatus(dir) {
  const db = privateStore(dir)
  try {
    const { completed, state, visible } = db
      .prepare('SELECT completed,state,' + readable + ' AS visible FROM replication WHERE id=1')
      .get(...readWindow(Date.now()))
    const { pages } = db.prepare('SELECT pages FROM transfer').get() ?? { pages: 0 }
    const { listings, photos } = db
      .prepare('SELECT (SELECT count(*) FROM listings) listings,(SELECT count(*) FROM covers) photos')
      .get()
    return {
      integrity: db.prepare('PRAGMA quick_check').get().quick_check,
      listings,
      photos,
      resumablePages: state === 'reseed' ? 0 : pages,
      lastComplete: completed ? new Date(completed).toJSON() : null,
      readable: !!visible,
      requiresReseed: state === 'reseed',
    }
  } finally {
    db.close()
  }
}

// The job is the only user of this subscription. Count a full extra minute
// at the edges of both rolling windows and reserve the worst case before I/O.
// Charge even unsuccessful requests. No signed URL or token is recorded.
export function reserveRequest(db, mediaKey, now = Date.now()) {
  const minute = Math.floor(now / 60000)
  const ceiling = mediaKey ? imageLimit : pageLimit
  db.prepare('DELETE FROM usage WHERE minute < ?').run(minute - 1440)
  for (const [minutes, maxCalls, maxBytes] of [
    [60, 7200, 4e9],
    [1440, 40000, 60e9],
  ]) {
    const { calls, used } = db
      .prepare('SELECT sum(requests) calls,sum(bytes) used FROM usage WHERE minute>=?')
      .get(minute - minutes)
    if (calls >= maxCalls || used + ceiling > maxBytes) throw Error('MLS Grid download budget reached')
  }
  db.prepare('DELETE FROM attempts WHERE started<=?').run(now - 3600000)
  const digest = mediaKey && createHash('sha256').update(mediaKey).digest('hex')
  if (digest && !db.prepare('INSERT OR IGNORE INTO attempts VALUES(?,?)').run(digest, now).changes)
    throw Error('Waiting for a fresh MLS photo link')
  db.prepare(
    'INSERT INTO usage VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,bytes=bytes+excluded.bytes',
  ).run(minute, ceiling)
  return (length) => {
    db.prepare('UPDATE usage SET bytes=bytes-? WHERE minute=?').run(ceiling - length, minute)
    if (digest) db.prepare('DELETE FROM attempts WHERE digest=?').run(digest)
  }
}

function serverToken(env) {
  if (!env.CREDENTIALS_DIRECTORY) throw Error('A server credential is required.')
  const token = readFileSync(join(env.CREDENTIALS_DIRECTORY, 'mls-grid-token'), 'utf8').trim()
  if (!token || /\s/.test(token)) throw Error('Missing or invalid server credential.')
  return token
}

// Exercise the real credential and database paths without making a request
// or calling the import logic, even if a prior sync has left a cursor.
export function preflight(dir, env) {
  serverToken(env)
  const status = stageStatus(dir)
  if (status.integrity !== 'ok') throw Error('Staging database integrity check failed.')
  return { credentialLoaded: true, ...status }
}

export async function approvedImport(dir, env, options = {}) {
  if (env.SOMO_IDX_APPROVED !== 'yes' || !env.CREDENTIALS_DIRECTORY)
    throw Error('Approved staging license and server credential required.')
  const db = privateStore(dir)
  try {
    const { state, cursor } = db.prepare('SELECT state,cursor FROM replication WHERE id=1').get()
    if (state === 'reseed') throw new ReseedRequired()
    if (!options.initial && !options.rebuild && !cursor)
      throw Error('Coordinate the initial import with MLS Grid before starting.')
    const token = serverToken(env)
    // One request at a time, including media. No automatic retry on 429.
    const limited = async (url, mediaKey) => {
      const received = reserveRequest(db, mediaKey)
      db.exec('COMMIT; BEGIN IMMEDIATE')
      await wait(600)
      if (!mediaKey) return readPage(url, token, fetch, received)
      const bytes = await readCover(url)
      received(bytes.length)
      return bytes
    }
    return await sync(db, limited, {
      rebuild: options.rebuild,
      listingsOnly: options.listingsOnly,
      getCover: limited,
    })
  } finally {
    db.close()
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const dir = process.env.STATE_DIRECTORY
    ? join(realpathSync(process.env.STATE_DIRECTORY), 'private')
    : process.env.IDX_PRIVATE_DIR
  const args = process.argv.slice(2)
  try {
    const listingsOnly = args.at(-1) === '--listings-only'
    if (listingsOnly) args.pop()
    if (
      args.length > 1 ||
      (args.length && !['--prepare', '--preflight', '--initial', '--delta', '--rebuild'].includes(args[0])) ||
      (listingsOnly && ['--prepare', '--preflight'].includes(args[0]))
    )
      throw Error('Unrecognized staging operation.')
    if (args[0] === '--prepare') console.log(stageStatus(dir))
    else if (args[0] === '--preflight') console.log(preflight(dir, process.env))
    else
      console.log(
        await approvedImport(dir, process.env, {
          initial: args[0] === '--initial',
          rebuild: args[0] === '--rebuild',
          listingsOnly,
        }),
      )
  } catch (error) {
    // Fetch errors may include a capability URL. Only log controlled status codes.
    console.error(
      error instanceof ReseedRequired ||
        error instanceof ImportModeMismatch ||
        /^MLS Grid returned status \d{3}$/.test(error.message)
        ? error.message
        : 'Staging operation stopped. Check approval, storage, credential and import state.',
    )
    process.exitCode = 1
  }
}
