// Isolated, unpublished SOMO staging importer. Never run inside the public preview process.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, realpathSync, statfsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import {
  choosePhotos,
  imageLimit,
  pageLimit,
  photoType,
  propertyPage,
  readCover,
  readPage,
} from './idx-transport.mjs'

const endpoint = 'https://api.mlsgrid.com/v2/Property'
// MLS Grid drops records marked MlgCanView=false after seven days. An older
// checkpoint cannot establish that a previously imported home is still visible.
const removalWindow = 7 * 24 * 60 * 60 * 1000
const freshFor = 12 * 60 * 60 * 1000
const noPhotos = 0
const coverOnly = 1
const galleryMode = 2
class ReseedRequired extends Error {
  constructor() {
    super('MLS removal history is incomplete. A clean reseed into a new, empty private database is required.')
  }
}
class ImportModeMismatch extends Error {
  constructor() {
    super('The database uses a different photo setting. Resume with the original options.')
  }
}
class ImportPaused extends Error {}

function checkWindow(env, required) {
  const start = env.SOMO_IDX_WINDOW_START
  const end = env.SOMO_IDX_WINDOW_END
  if (!required && start === undefined && end === undefined) return
  const utc = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value.replace('Z', '.000Z')
  const now = Date.now()
  // Leave time for the final HTTP timeout before the window closes.
  if (!utc(start) || !utc(end) || now < Date.parse(start) || now + 31000 >= Date.parse(end))
    throw new ImportPaused('Check the confirmed MLS Grid window start and end in UTC.')
}

function checkSpace(dir) {
  const { bavail, blocks, bsize } = statfsSync(dir)
  const reserve = Math.min(blocks * bsize * 0.05, 20 * 1024 ** 3)
  if (bavail * bsize < reserve + pageLimit + imageLimit)
    throw new ImportPaused('Low disk space. Free space on the staging volume before resuming.')
}
const detailFields = {
  UnparsedAddress: 'address',
  StateOrProvince: 'state',
  PostalCode: 'zip',
  CountyOrParish: 'county',
  PropertyType: 'type',
  PropertySubType: 'subtype',
  LivingAreaUnits: 'areaUnits',
  ListAgentFullName: 'listingAgent',
}
const numericFields = {
  BedroomsTotal: 'beds',
  BathroomsFull: 'fullBaths',
  BathroomsHalf: 'halfBaths',
  LivingArea: 'livingArea',
  LotSizeAcres: 'acres',
  GarageSpaces: 'garageSpaces',
  YearBuilt: 'yearBuilt',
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
  ...Object.keys(detailFields),
  ...Object.keys(numericFields),
  'NewConstructionYN',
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
  // Retain only approved search facts. Unknown values stay unknown, including
  // area units and the distinction between a full bath and a half bath.
  for (const [source, name] of Object.entries(detailFields))
    if (text(row[source])) fields[name] = text(row[source])
  for (const [source, name] of Object.entries(numericFields))
    if (Number.isFinite(row[source]) && row[source] >= 0) fields[name] = row[source]
  if (typeof row.NewConstructionYN === 'boolean') fields.newConstruction = row.NewConstructionYN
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
 CREATE TABLE IF NOT EXISTS incoming(key TEXT PRIMARY KEY,data TEXT NOT NULL,photo_keys TEXT NOT NULL DEFAULT '[]') STRICT;
 CREATE TABLE IF NOT EXISTS downloads(media_key TEXT PRIMARY KEY,listing TEXT NOT NULL,body BLOB NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS gallery(listing TEXT NOT NULL,position INTEGER NOT NULL,
   media_key TEXT NOT NULL UNIQUE REFERENCES downloads(media_key),PRIMARY KEY(listing,position)) STRICT;
 CREATE TABLE IF NOT EXISTS usage(minute INTEGER PRIMARY KEY,requests INTEGER NOT NULL,bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS photo_usage(minute INTEGER PRIMARY KEY REFERENCES usage(minute) ON DELETE CASCADE,
   bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS attempts(digest TEXT PRIMARY KEY,started INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS transfer(id INTEGER PRIMARY KEY CHECK(id=1),started INTEGER NOT NULL,
   full INTEGER NOT NULL,high TEXT,next TEXT NOT NULL,pages INTEGER NOT NULL,media INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS replication(id INTEGER PRIMARY KEY CHECK(id=1),cursor TEXT,completed INTEGER,
   started INTEGER,state TEXT NOT NULL DEFAULT 'new',media INTEGER) STRICT;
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
    if (!columns.includes('media')) db.exec('ALTER TABLE replication ADD COLUMN media INTEGER')
    // One copy of each file, including during promotion. The gallery is just an
    // ordered index into that cache. Upgrade older, single-cover stores in place.
    if (db.prepare("SELECT 1 FROM pragma_table_info('downloads') WHERE name='jpeg'").get())
      db.exec('ALTER TABLE downloads RENAME COLUMN jpeg TO body')
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='covers'").get()) {
      db.exec(`INSERT INTO downloads(media_key,listing,body) SELECT media_key,listing,jpeg FROM covers;
        INSERT INTO gallery SELECT listing,0,media_key FROM covers;
        DROP TABLE covers;`)
    }
    db.exec(`CREATE VIEW IF NOT EXISTS covers AS SELECT g.listing,g.media_key,d.body AS jpeg
      FROM gallery g JOIN downloads d USING(media_key,listing) WHERE g.position=0`)
    if (!db.prepare("SELECT 1 FROM pragma_table_info('incoming') WHERE name='photo_keys'").get()) {
      db.exec("ALTER TABLE incoming ADD COLUMN photo_keys TEXT NOT NULL DEFAULT '[]'")
      if (db.prepare("SELECT 1 FROM pragma_table_info('incoming') WHERE name='media_key'").get())
        db.exec('UPDATE incoming SET photo_keys=json_array(media_key) WHERE media_key IS NOT NULL')
    }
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
  } else if (
    db
      .prepare(
        `SELECT 1 FROM incoming UNION ALL SELECT 1 FROM downloads d
      WHERE NOT EXISTS(SELECT 1 FROM gallery g WHERE g.media_key=d.media_key) LIMIT 1`,
      )
      .get()
  )
    return
  if (
    last.cursor === null &&
    db.prepare('SELECT 1 FROM listings UNION ALL SELECT 1 FROM gallery LIMIT 1').get()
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
  return currentPhoto(db, key, 0, when)?.bytes ?? null
}
export function currentPhoto(db, key, position, when = Date.now()) {
  const row = db
    .prepare(
      `SELECT body FROM gallery JOIN downloads USING(media_key,listing)
    JOIN listings ON key=listing WHERE listing=? AND position=? AND ` + readable,
    )
    .get(key, position, ...readWindow(when))
  if (!row) return null
  const bytes = Buffer.from(row.body.buffer, row.body.byteOffset, row.body.byteLength)
  return { bytes, contentType: photoType(bytes) }
}

function firstPage(cursor, media) {
  const start = new URL(endpoint)
  const restriction = cursor
    ? 'ModificationTimestamp gt ' + cursor
    : media === galleryMode
      ? "MlgCanView eq true and StandardStatus eq 'Active'"
      : 'MlgCanView eq true'
  start.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and " + restriction)
  start.searchParams.set('$select', media === galleryMode ? selectedFields + ',PhotosCount' : selectedFields)
  if (media) start.searchParams.set('$expand', 'Media')
  // Finish each page while its short-lived photo links are still valid.
  start.searchParams.set('$top', media === galleryMode ? '10' : media ? '50' : '500')
  return start.href
}

export async function sync(
  db,
  getPage,
  { rebuild = false, listingsOnly = false, allPhotos = false, getCover } = {},
) {
  if (allPhotos && (listingsOnly || typeof getCover !== 'function')) throw new ImportModeMismatch()
  const media = allPhotos ? galleryMode : listingsOnly || !getCover ? noPhotos : coverOnly
  // Mark unavailable before the first network request. Even a process kill must
  // leave partial work hidden. Save the provider's continuation with each page.
  db.exec('BEGIN IMMEDIATE')
  try {
    const now = Date.now()
    const history = safeCheckpoint(db, now)
    if (!history) throw new ReseedRequired()
    const previous = history.last
    // Even a repeated --rebuild must continue an interrupted gallery job.
    const pendingGallery = history.transfer && (history.transfer.media === galleryMode || allPhotos)
    const partial = (!rebuild || pendingGallery) && history.transfer
    if (partial && partial.media !== media) throw new ImportModeMismatch()
    // A delta cannot backfill unchanged homes or safely downgrade their galleries.
    if (
      !rebuild &&
      !partial &&
      previous.cursor &&
      previous.media !== media &&
      (previous.media === galleryMode || media === galleryMode)
    )
      throw new ImportModeMismatch()
    const started = partial?.started ?? now
    const cursor = rebuild ? null : previous.cursor
    const full = partial ? !!partial.full : !cursor
    const since = previous.started ?? started
    let high = partial?.high ?? (full ? null : cursor)
    let next = partial?.next ?? firstPage(high, media)
    let pages = partial?.pages ?? 0
    const checkpoint = db.prepare(
      'INSERT OR REPLACE INTO transfer(id,started,full,high,next,pages,media) VALUES(1,?,?,?,?,?,?)',
    )
    if (!partial) {
      db.exec('DELETE FROM incoming')
      checkpoint.run(started, +full, high, next, pages, media)
    }
    // started/completed always describe the last verified sync. Only state
    // changes on a failed attempt, independently of resumable page progress.
    db.exec("UPDATE replication SET state='syncing'; COMMIT; BEGIN IMMEDIATE")
    const stage = db.prepare('INSERT OR REPLACE INTO incoming(key,data,photo_keys) VALUES(?,?,?)')
    const savedPhoto = db.prepare('SELECT listing FROM downloads WHERE media_key=?')
    const storePhoto = db.prepare('INSERT INTO downloads(media_key,listing,body) VALUES(?,?,?)')
    const visited = new Set()
    let count = 0
    let downloaded = 0
    while (next) {
      if (!withinWindow(since, Date.now())) throw new ReseedRequired()
      const url = propertyPage(next, !!media)
      if (visited.has(url.href) || pages >= 40000) throw Error('Unexpected MLS pagination')
      visited.add(url.href)
      const page = await getPage(url)
      if (!Array.isArray(page?.value)) throw Error('Missing listing rows')
      next = page['@odata.nextLink'] ?? null
      if (next !== null) {
        if (typeof next !== 'string' || visited.has(propertyPage(next, !!media).href))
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
        if (
          entry &&
          allPhotos &&
          (row['Media@odata.nextLink'] ||
            (row.Media != null && !Array.isArray(row.Media)) ||
            (row.PhotosCount > 0 && !row.Media?.length))
        )
          throw new ImportPaused('Incomplete MLS photo expansion. Check the media mapping before resuming.')
        const photos = entry && media ? choosePhotos(row.Media) : []
        if (media === coverOnly) photos.splice(1)
        changes.push([key, JSON.stringify(entry), JSON.stringify(photos.map((photo) => photo.MediaKey))])
        for (const photo of photos) {
          const saved = savedPhoto.get(photo.MediaKey)
          if (saved && saved.listing !== key) throw Error('Inconsistent MLS media key')
          if (saved) continue
          if (!withinWindow(since, Date.now())) throw new ReseedRequired()
          const bytes = await getCover(photo.MediaURL, photo.MediaKey)
          storePhoto.run(photo.MediaKey, key, bytes)
          // Persist each successful download before requesting another one.
          // Replaying an interrupted page reuses that image by MediaKey.
          db.exec('COMMIT; BEGIN IMMEDIATE')
          downloaded++
        }
      }
      for (const change of changes) stage.run(...change)
      pages++
      if (next) {
        checkpoint.run(started, +full, high, next, pages, media)
        db.exec('COMMIT; BEGIN IMMEDIATE')
      }
    }
    // JSON null is a removal. Promote the entire batch, including images and
    // the verified checkpoint, in one transaction after the last page.
    if (full) db.exec('DELETE FROM gallery; DELETE FROM listings')
    else db.exec('DELETE FROM gallery WHERE listing IN (SELECT key FROM incoming)')
    db.exec(`DELETE FROM listings WHERE key IN (SELECT key FROM incoming WHERE data='null');
      INSERT OR REPLACE INTO listings SELECT key,data FROM incoming WHERE data!='null';
      INSERT INTO gallery(listing,position,media_key)
        SELECT i.key,p.key,p.value FROM incoming i,json_each(i.photo_keys) p WHERE i.data!='null';
      DELETE FROM downloads WHERE media_key IN (
        SELECT media_key FROM downloads WHERE media_key NOT IN (SELECT media_key FROM gallery)
      );
      DELETE FROM incoming; DELETE FROM transfer;`)
    const completed = Date.now()
    if (completed < started || !withinWindow(since, completed)) throw new ReseedRequired()
    const result = db
      .prepare(
        "UPDATE replication SET cursor=?,completed=?,started=?,media=?,state='ready' WHERE id=1 AND state='syncing'",
      )
      .run(high, completed, started, media)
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
    const { pages, media } = db.prepare('SELECT pages,media FROM transfer').get() ?? { pages: 0 }
    const { listings, photos, withPhotos, cached } = db
      .prepare(
        `SELECT (SELECT count(*) FROM listings) listings,(SELECT count(*) FROM gallery) photos,
          (SELECT count(*) FROM gallery WHERE position=0) withPhotos,
          (SELECT count(*) FROM downloads) cached`,
      )
      .get()
    return {
      integrity: db.prepare('PRAGMA quick_check').get().quick_check,
      listings,
      photos,
      listingsWithPhotos: withPhotos,
      stagedPhotos: cached - photos,
      pendingMode: ['listings-only', 'cover', 'all-photos'][media] ?? null,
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
    // MLS Grid exempts media from the hourly byte limit. Count every call
    // and keep all bytes in the daily budget, including pre-upgrade usage.
    const exempt =
      minutes === 60
        ? db.prepare('SELECT coalesce(sum(bytes),0) n FROM photo_usage WHERE minute>=?').get(minute - minutes)
            .n
        : 0
    const reservation = minutes === 60 && mediaKey ? 0 : ceiling
    if (calls >= maxCalls || used - exempt + reservation > maxBytes)
      throw new ImportPaused('MLS Grid download budget reached')
  }
  db.prepare('DELETE FROM attempts WHERE started<=?').run(now - 3600000)
  const digest = mediaKey && createHash('sha256').update(mediaKey).digest('hex')
  if (digest && !db.prepare('INSERT OR IGNORE INTO attempts VALUES(?,?)').run(digest, now).changes)
    throw new ImportPaused('Waiting for a fresh MLS photo link')
  db.prepare(
    'INSERT INTO usage VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,bytes=bytes+excluded.bytes',
  ).run(minute, ceiling)
  return (length) => {
    db.prepare('UPDATE usage SET bytes=bytes-? WHERE minute=?').run(ceiling - length, minute)
    if (digest) {
      db.prepare(
        'INSERT INTO photo_usage VALUES(?,?) ON CONFLICT(minute) DO UPDATE SET bytes=bytes+excluded.bytes',
      ).run(minute, length)
      db.prepare('DELETE FROM attempts WHERE digest=?').run(digest)
    }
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
    const needsWindow =
      options.allPhotos &&
      (options.initial ||
        options.rebuild ||
        db.prepare('SELECT full FROM transfer WHERE id=1').get()?.full === 1)
    checkWindow(env, needsWindow)
    checkSpace(dir)
    const token = serverToken(env)
    // One request at a time, including media. No automatic retry on 429.
    const limited = async (url, mediaKey) => {
      await wait(600)
      checkWindow(env, needsWindow)
      checkSpace(dir)
      const received = reserveRequest(db, mediaKey)
      db.exec('COMMIT; BEGIN IMMEDIATE')
      if (!mediaKey) return readPage(url, token, fetch, received)
      const bytes = await readCover(url)
      received(bytes.length)
      return bytes
    }
    return await sync(db, limited, {
      rebuild: options.rebuild,
      listingsOnly: options.listingsOnly,
      allPhotos: options.allPhotos,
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
    const allPhotos = args.at(-1) === '--all-photos'
    if (listingsOnly || allPhotos) args.pop()
    if (
      args.length > 1 ||
      (args.length && !['--prepare', '--preflight', '--initial', '--delta', '--rebuild'].includes(args[0])) ||
      ((listingsOnly || allPhotos) && !['--initial', '--delta', '--rebuild'].includes(args[0]))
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
          allPhotos,
        }),
      )
  } catch (error) {
    // Fetch errors may include a capability URL. Only log controlled status codes.
    console.error(
      error instanceof ReseedRequired ||
        error instanceof ImportModeMismatch ||
        error instanceof ImportPaused ||
        /^MLS Grid returned status \d{3}$/.test(error.message)
        ? error.message
        : 'Staging operation stopped. Check approval, storage, credential and import state.',
    )
    process.exitCode = 1
  }
}
