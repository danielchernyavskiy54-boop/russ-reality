// Isolated SOMO importer. Never load a feed credential in the web server.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, realpathSync, statfsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { choosePhotos, imageLimit, pageLimit, propertyPage, readCover, readPage } from './idx-transport.mjs'

import { freshFor, queuedMode, readable, readWindow } from './idx-read.mjs'
export { currentCover, currentPhoto, currentListings, currentRefresh } from './idx-read.mjs'

const endpoint = 'https://api.mlsgrid.com/v2/Property'
// MLS Grid drops records marked MlgCanView=false after seven days. An older
// checkpoint cannot establish that a previously imported home is still visible.
const removalWindow = 7 * 24 * 60 * 60 * 1000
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

// Only raised before any network I/O. A provider error (including 429) is
// never retried by the local rate limiter.
class LocalLimit extends ImportPaused {
  constructor(release) {
    super('MLS Grid download budget reached')
    this.release = release
  }
}

function checkWindow(env, required) {
  const start = env.SOMO_IDX_WINDOW_START
  const end = env.SOMO_IDX_WINDOW_END
  const grace = env.SOMO_IDX_DATA_GRACE === 'yes'
  if (!required && !grace && start === undefined && end === undefined) return false
  const utc = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value.replace('Z', '.000Z')
  const now = Date.now()
  // Leave time for the final HTTP timeout before the window closes.
  if (
    !utc(start) ||
    !utc(end) ||
    now < Date.parse(start) ||
    now + 31000 >= Date.parse(end) ||
    (grace && Date.parse(end) - Date.parse(start) > 48 * 3600000)
  )
    throw new ImportPaused('Check the confirmed MLS Grid window start and end in UTC.')
  return grace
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
  'StreetNumber',
  'StreetDirPrefix',
  'StreetName',
  'StreetSuffix',
  'StreetDirSuffix',
  'UnitNumber',
  // SOMO omits LivingAreaUnits and NewConstructionYN from its metadata.
  ...Object.keys(detailFields),
  ...Object.keys(numericFields),
].join(',')
// SOMO's IDX schema exposes these public search fields. Only the queued
// website replica uses them. No external address lookup or guessed coordinates.
const webColumns = [
  'Latitude',
  'Longitude',
  'PublicRemarks',
  'OriginalEntryTimestamp',
  'AssociationFee',
  'AssociationFeeFrequency',
  'SubdivisionName',
  'TaxAnnualAmount',
]
function publicDetails(row) {
  const details = {}
  const decimal = (v) => (typeof v === 'string' && /^-?\d{1,3}(\.\d+)?$/.test(v) ? Number(v) : v)
  const lon = decimal(row.Longitude),
    lat = decimal(row.Latitude)
  if (Number.isFinite(lon) && Number.isFinite(lat) && lon >= -96 && lon <= -89 && lat >= 35.9 && lat <= 40.8)
    details.point = [lon, lat]
  if (text(row.PublicRemarks)) details.remarks = text(row.PublicRemarks)
  if (text(row.SubdivisionName)) details.subdivision = text(row.SubdivisionName)
  if (
    typeof row.OriginalEntryTimestamp === 'string' &&
    Number.isFinite(Date.parse(row.OriginalEntryTimestamp))
  )
    details.entered = row.OriginalEntryTimestamp
  if (Number.isFinite(row.AssociationFee) && row.AssociationFee >= 0 && text(row.AssociationFeeFrequency)) {
    details.fee = row.AssociationFee
    details.frequency = text(row.AssociationFeeFrequency)
  }
  if (Number.isFinite(row.TaxAnnualAmount) && row.TaxAnnualAmount >= 0)
    details.annualTax = row.TaxAnnualAmount
  return details
}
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
  // SOMO commonly supplies the street in parts. Preserve a supplied address
  // as-is and never infer a house number for an unnumbered parcel.
  if (!fields.address && text(row.StreetName)) {
    const street = [row.StreetDirPrefix, row.StreetName, row.StreetSuffix, row.StreetDirSuffix]
      .map(text)
      .filter(Boolean)
      .join(' ')
    const number = text(row.StreetNumber)
    const unit = text(row.UnitNumber)
    if (number && !/^0+$/.test(number)) {
      const suffix = unit ? (/^(?:#|unit\b|apt\b|suite\b|ste\b)/i.test(unit) ? unit : '#' + unit) : ''
      fields.address = [number, street, suffix].filter(Boolean).join(' ')
    } else fields.street = street
  }
  for (const [source, name] of Object.entries(numericFields))
    if (Number.isFinite(row[source]) && row[source] >= 0) fields[name] = row[source]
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
 CREATE INDEX IF NOT EXISTS downloads_by_listing ON downloads(listing);
 CREATE TABLE IF NOT EXISTS gallery(listing TEXT NOT NULL,position INTEGER NOT NULL,
   media_key TEXT NOT NULL UNIQUE REFERENCES downloads(media_key),PRIMARY KEY(listing,position)) STRICT;
 CREATE TABLE IF NOT EXISTS photo_queue(listing TEXT NOT NULL,position INTEGER NOT NULL,media_key TEXT UNIQUE NOT NULL,
   source_id TEXT NOT NULL,PRIMARY KEY(listing,position)) STRICT;
 CREATE INDEX IF NOT EXISTS queued_positions ON photo_queue(position,listing);
 CREATE TABLE IF NOT EXISTS usage(minute INTEGER PRIMARY KEY,requests INTEGER NOT NULL,bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS photo_usage(minute INTEGER PRIMARY KEY REFERENCES usage(minute) ON DELETE CASCADE,
   bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS grace_usage(minute INTEGER PRIMARY KEY REFERENCES usage(minute) ON DELETE CASCADE,
   requests INTEGER NOT NULL,bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS media_transfers(minute INTEGER PRIMARY KEY,requests INTEGER NOT NULL,bytes INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS web_backfill(id INTEGER PRIMARY KEY CHECK(id=1), next TEXT, pages INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS attempts(digest TEXT PRIMARY KEY,started INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS transfer(id INTEGER PRIMARY KEY CHECK(id=1),started INTEGER NOT NULL,
   full INTEGER NOT NULL,high TEXT,next TEXT NOT NULL,pages INTEGER NOT NULL,media INTEGER NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS display_version(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL) STRICT;
 INSERT OR IGNORE INTO display_version VALUES(1,0);
 CREATE TRIGGER IF NOT EXISTS listing_insert AFTER INSERT ON listings
   BEGIN UPDATE display_version SET revision=revision+1; END;
 CREATE TRIGGER IF NOT EXISTS listing_change AFTER UPDATE ON listings
   BEGIN UPDATE display_version SET revision=revision+1; END;
 CREATE TRIGGER IF NOT EXISTS listing_remove AFTER DELETE ON listings
   BEGIN UPDATE display_version SET revision=revision+1; END;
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
    if (!db.prepare("SELECT 1 FROM pragma_table_info('incoming') WHERE name='source_id'").get())
      db.exec('ALTER TABLE incoming ADD COLUMN source_id TEXT')
    // Every pre-upgrade staging job requested covers. A continuation can
    // contain only an opaque skip token, so the URL alone cannot prove mode.
    if (!db.prepare("SELECT 1 FROM pragma_table_info('transfer') WHERE name='media'").get())
      db.exec('ALTER TABLE transfer ADD COLUMN media INTEGER NOT NULL DEFAULT 1')
    // SOMO omits these two fields from the approved metadata. Older importer
    // versions could retain them if the provider returned unsolicited extras.
    // Sanitize existing and resumable rows without changing sync history.
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      for (const table of ['listings', 'incoming']) {
        db.exec(`UPDATE ${table} SET data=json_remove(data,'$.areaUnits','$.newConstruction')
          WHERE json_type(data,'$.areaUnits') IS NOT NULL OR json_type(data,'$.newConstruction') IS NOT NULL`)
      }
      db.exec('PRAGMA user_version=1')
    }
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
    db
      .prepare(
        'SELECT 1 FROM listings UNION ALL SELECT 1 FROM gallery UNION ALL SELECT 1 FROM photo_queue LIMIT 1',
      )
      .get()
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

function firstPage(cursor, media) {
  const start = new URL(endpoint)
  const restriction = cursor
    ? 'ModificationTimestamp gt ' + cursor
    : media >= galleryMode
      ? "MlgCanView eq true and StandardStatus eq 'Active'"
      : 'MlgCanView eq true'
  start.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and " + restriction)
  start.searchParams.set('$select', media >= galleryMode ? selectedFields + ',PhotosCount' : selectedFields)
  if (media === queuedMode)
    start.searchParams.set('$select', [selectedFields, 'PhotosCount', ...webColumns].join(','))
  if (media) start.searchParams.set('$expand', 'Media')
  // Finish each page while its short-lived photo links are still valid.
  start.searchParams.set(
    '$top',
    media === queuedMode ? '100' : media === galleryMode ? '10' : media ? '50' : '500',
  )
  return start.href
}

export async function sync(
  db,
  getPage,
  { rebuild = false, listingsOnly = false, allPhotos = false, queuePhotos = false, getCover } = {},
) {
  if (queuePhotos && (allPhotos || listingsOnly)) throw new ImportModeMismatch()
  if (allPhotos && (listingsOnly || typeof getCover !== 'function')) throw new ImportModeMismatch()
  const media = queuePhotos
    ? queuedMode
    : allPhotos
      ? galleryMode
      : listingsOnly || !getCover
        ? noPhotos
        : coverOnly
  // Mark unavailable before the first network request. Even a process kill must
  // leave partial work hidden. Save the provider's continuation with each page.
  db.exec('BEGIN IMMEDIATE')
  try {
    const now = Date.now()
    const history = safeCheckpoint(db, now)
    if (!history) throw new ReseedRequired()
    const previous = history.last
    // Even a repeated --rebuild must continue an interrupted gallery job.
    const pendingGallery = history.transfer && (history.transfer.media >= galleryMode || media >= galleryMode)
    const partial = (!rebuild || pendingGallery) && history.transfer
    if (partial && partial.media !== media) throw new ImportModeMismatch()
    // A delta cannot backfill unchanged homes or safely downgrade their galleries.
    if (
      !rebuild &&
      !partial &&
      previous.cursor &&
      previous.media !== media &&
      (previous.media >= galleryMode || media >= galleryMode)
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
    const stage = db.prepare('INSERT OR REPLACE INTO incoming(key,data,photo_keys,source_id) VALUES(?,?,?,?)')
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
        if (entry && queuePhotos) Object.assign(entry, publicDetails(row))
        if (
          entry &&
          media >= galleryMode &&
          (row['Media@odata.nextLink'] ||
            (row.Media != null && !Array.isArray(row.Media)) ||
            (row.PhotosCount > 0 && !row.Media?.length))
        )
          throw new ImportPaused('Incomplete MLS photo expansion. Check the media mapping before resuming.')
        const photos = entry && media ? choosePhotos(row.Media) : []
        if (media === coverOnly) photos.splice(1)
        changes.push([
          key,
          JSON.stringify(entry),
          JSON.stringify(photos.map((photo) => photo.MediaKey)),
          entry && queuePhotos ? text(row.ListingId) : null,
        ])
        if (queuePhotos) continue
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
    if (full) db.exec('DELETE FROM photo_queue; DELETE FROM gallery; DELETE FROM listings')
    else
      db.exec(
        'DELETE FROM photo_queue WHERE listing IN (SELECT key FROM incoming); DELETE FROM gallery WHERE listing IN (SELECT key FROM incoming)',
      )
    db.exec(`DELETE FROM listings WHERE key IN (SELECT key FROM incoming WHERE data='null');
      INSERT OR REPLACE INTO listings SELECT key,data FROM incoming WHERE data!='null';`)
    if (queuePhotos) {
      // Store only identifiers. Fetch new signatures for the small batch about to be downloaded.
      db.exec(`INSERT INTO photo_queue(listing,position,media_key,source_id)
          SELECT i.key,p.key,p.value,i.source_id FROM incoming i,json_each(i.photo_keys) p WHERE i.data!='null';`)
      if (
        db
          .prepare(
            'SELECT 1 FROM photo_queue q JOIN downloads d USING(media_key) WHERE q.listing!=d.listing LIMIT 1',
          )
          .get()
      )
        throw Error('Inconsistent MLS media key')
      db.exec(`INSERT INTO gallery(listing,position,media_key)
          SELECT q.listing,q.position,q.media_key FROM photo_queue q JOIN downloads d USING(listing,media_key);
        DELETE FROM photo_queue WHERE media_key IN (SELECT media_key FROM gallery);`)
    } else {
      db.exec(`INSERT INTO gallery(listing,position,media_key)
        SELECT i.key,p.key,p.value FROM incoming i,json_each(i.photo_keys) p WHERE i.data!='null';`)
    }
    db.exec(`DELETE FROM downloads WHERE media_key IN (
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

// A one-time, resumable field projection for the queued database seeded before
// the map launched. Never reseed, request Media or advance the replication clock.
export async function fillWebDetails(db, getPage) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const prior = safeCheckpoint(db, Date.now())
    if (!prior) throw new ReseedRequired()
    const { last, transfer } = prior
    if (transfer || last.state !== 'ready' || last.media !== queuedMode || !last.cursor)
      throw new ImportModeMismatch()
    const progress = db.prepare('SELECT next,pages FROM web_backfill WHERE id=1').get()
    if (progress && !progress.next) {
      db.exec('COMMIT')
      return { pages: 0, updated: 0, removed: 0 }
    }
    const url = new URL(endpoint)
    url.searchParams.set(
      '$filter',
      "OriginatingSystemName eq 'somo' and MlgCanView eq true and StandardStatus eq 'Active'",
    )
    url.searchParams.set(
      '$select',
      [
        'OriginatingSystemName',
        'ListingKey',
        'ModificationTimestamp',
        'MlgCanView',
        'MlgCanUse',
        'StandardStatus',
        'InternetEntireListingDisplayYN',
        'InternetAddressDisplayYN',
        ...webColumns,
      ].join(','),
    )
    url.searchParams.set('$top', '500')
    let next = progress?.next ?? url.href
    const save = db.prepare('INSERT OR REPLACE INTO web_backfill VALUES(1,?,?)')
    const update = db.prepare(
      "UPDATE listings SET data=json_patch(data,?) WHERE key=? AND json_extract(data,'$.timestamp')=?",
    )
    const drop = ['photo_queue', 'gallery', 'downloads', 'listings'].map((table) =>
      db.prepare('DELETE FROM ' + table + ' WHERE ' + (table === 'listings' ? 'key' : 'listing') + '=?'),
    )
    let pages = 0,
      updated = 0,
      removed = 0
    const seen = new Set()
    while (next) {
      if (Date.now() >= last.started + freshFor || Date.now() < last.completed)
        throw new ImportPaused('Refresh listings with a queued delta before continuing photos.')
      const link = propertyPage(next, false)
      if (seen.has(link.href) || (progress?.pages ?? 0) + pages >= 40000)
        throw Error('Unexpected MLS pagination')
      seen.add(link.href)
      save.run(link.href, (progress?.pages ?? 0) + pages)
      db.exec('COMMIT; BEGIN IMMEDIATE')
      const page = await getPage(link)
      if (!Array.isArray(page?.value)) throw Error('Missing listing rows')
      next = page['@odata.nextLink'] ?? null
      if (next !== null && (typeof next !== 'string' || seen.has(propertyPage(next, false).href)))
        throw Error('Unexpected MLS pagination')
      for (const row of page.value) {
        const key = text(row?.ListingKey)
        if (!key || row.OriginatingSystemName !== 'somo') throw Error('Unexpected SOMO record')
        timestamp(row.ModificationTimestamp)
        if (
          row.MlgCanView !== true ||
          row.InternetAddressDisplayYN !== true ||
          row.InternetEntireListingDisplayYN !== true ||
          !Array.isArray(row.MlgCanUse) ||
          !row.MlgCanUse.includes('IDX') ||
          row.StandardStatus !== 'Active'
        ) {
          for (const statement of drop.slice(0, -1)) statement.run(key)
          removed += drop.at(-1).run(key).changes
          continue
        }
        updated += update.run(JSON.stringify(publicDetails(row)), key, row.ModificationTimestamp).changes
      }
      pages++
      save.run(next, (progress?.pages ?? 0) + pages)
      db.exec('COMMIT; BEGIN IMMEDIATE')
    }
    db.exec('COMMIT')
    return { pages, updated, removed }
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    if (error instanceof ReseedRequired) markReseedRequired(db)
    throw error
  }
}

// A bounded photo pass never refreshes the listing cursor or its display clock.
// Ask for fresh one-hour links by prefixed ListingId, covers before other photos.
export async function downloadQueued(db, getPage, getPhoto, limit, sleep = wait) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 40000) throw Error('Invalid photo batch size')
  db.exec('BEGIN IMMEDIATE')
  try {
    const history = safeCheckpoint(db, Date.now())
    if (!history) throw new ReseedRequired()
    if (history.transfer || history.last.media !== queuedMode) throw new ImportModeMismatch()
    const valid = db.prepare('SELECT 1 FROM replication WHERE completed=? AND media=? AND ' + readable)
    const requireFresh = () => {
      if (!valid.get(history.last.completed, queuedMode, ...readWindow(Date.now())))
        throw new ImportPaused('Refresh listings with a queued delta before continuing photos.')
    }
    // A single bounded transfer can wait for a rolling bucket to expire.
    // Do not hold a write lock, poll the feed, or carry a link past expiry.
    const freshUntil = history.last.started + freshFor
    const paced = async (request, until = freshUntil) => {
      for (;;) {
        requireFresh()
        if (Date.now() >= until) throw new ImportPaused('Resume the photo pass with fresh links.')
        try {
          return await request()
        } catch (err) {
          if (!(err instanceof LocalLimit)) throw err
          const delay = err.release - Date.now()
          if (!Number.isFinite(delay) || err.release >= Math.min(until, freshUntil)) throw err
          db.exec('COMMIT')
          await sleep(Math.max(1, delay))
          db.exec('BEGIN IMMEDIATE')
        }
      }
    }
    requireFresh()
    const queue = db.prepare(`SELECT position,media_key FROM photo_queue WHERE listing=?
      AND (position=0)=? ORDER BY position`)
    const save = db.prepare('INSERT INTO downloads(media_key,listing,body) VALUES(?,?,?)')
    const promote = db.prepare('INSERT INTO gallery(listing,position,media_key) VALUES(?,?,?)')
    const finish = db.prepare('DELETE FROM photo_queue WHERE listing=? AND media_key=?')
    let downloaded = 0
    let pages = 0
    let removed = 0
    const deferred = new Set()
    const cooling = new Set(
      db
        .prepare('SELECT digest FROM attempts WHERE started>?')
        .all(Date.now() - 3600000)
        .map((r) => r.digest),
    )
    for (const cover of [1, 0]) {
      if (downloaded >= limit) break
      const targets = db
        .prepare(
          `SELECT DISTINCT q.listing,q.source_id,json_extract(l.data,'$.timestamp') AS stamp
        FROM photo_queue q JOIN listings l ON l.key=q.listing WHERE (q.position=0)=?
        ORDER BY stamp DESC, q.listing`,
        )
        .all(cover)
        .filter((r) => !deferred.has(r.listing))
      for (let offset = 0; offset < targets.length && downloaded < limit; ) {
        requireFresh()
        const batch = targets.slice(offset, offset + Math.min(20, limit - downloaded))
        offset += batch.length
        const ids = batch.map(({ source_id: id }) => {
          if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) throw Error('Invalid MLS identifier')
          return "'" + id + "'"
        })
        const url = new URL(endpoint)
        url.searchParams.set(
          '$filter',
          "OriginatingSystemName eq 'somo' and ListingId in (" + ids.join(',') + ')',
        )
        url.searchParams.set('$select', selectedFields + ',PhotosCount')
        url.searchParams.set('$expand', 'Media')
        url.searchParams.set('$top', '100')
        let requested
        const page = await paced(() => {
          requested = Date.now()
          return getPage(url)
        })
        pages++
        if (!Array.isArray(page?.value) || page['@odata.nextLink']) throw Error('Unexpected photo page')
        const records = new Map()
        for (const row of page.value) {
          if (
            row?.OriginatingSystemName !== 'somo' ||
            records.has(row.ListingKey) ||
            !batch.some((r) => r.listing === row.ListingKey && r.source_id === row.ListingId)
          )
            throw Error('Unexpected photo listing')
          records.set(row.ListingKey, row)
        }
        if (!records.size)
          throw new ImportPaused('No matching listings in photo batch. Check the latest delta.')
        for (const { listing, stamp } of batch) {
          if (downloaded >= limit) break
          const row = records.get(listing)
          // A targeted read cannot advance the feed. It can still revoke
          // access immediately if the provider explicitly removes permission.
          if (row && !candidate(row)) {
            db.prepare('DELETE FROM photo_queue WHERE listing=?').run(listing)
            db.prepare('DELETE FROM gallery WHERE listing=?').run(listing)
            db.prepare('DELETE FROM downloads WHERE listing=?').run(listing)
            db.prepare('DELETE FROM listings WHERE key=?').run(listing)
            db.exec('COMMIT; BEGIN IMMEDIATE')
            removed++
            continue
          }
          if (!row || row.ModificationTimestamp !== stamp || row['Media@odata.nextLink']) {
            deferred.add(listing)
            continue
          }
          const media = new Map(choosePhotos(row.Media).map((m) => [m.MediaKey, m.MediaURL]))
          for (const { position, media_key: key } of queue.all(listing, cover)) {
            if (downloaded >= limit) break
            requireFresh()
            if (!media.has(key) || cooling.has(createHash('sha256').update(key).digest('hex'))) {
              deferred.add(listing)
              break
            }
            const bytes = await paced(() => getPhoto(media.get(key), key), requested + 3500000)
            requireFresh()
            save.run(key, listing, bytes)
            promote.run(listing, position, key)
            if (finish.run(listing, key).changes !== 1) throw Error('Unexpected photo queue change')
            db.exec('COMMIT; BEGIN IMMEDIATE')
            downloaded++
          }
        }
      }
    }
    db.exec('COMMIT')
    return { pages, downloaded, removed, deferredListings: deferred.size }
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    if (error instanceof ReseedRequired) markReseedRequired(db)
    throw error
  }
}

// One finite transfer of the outstanding gallery backlog. Between batches
// pick up withdrawals, newly listed properties and cover photos. Never wait
// for new work, start a seed, or retry a provider failure in this command.
export async function finishQueued(
  db,
  getPage,
  getPhoto,
  { batchSize = 1600, progress = () => {}, now = Date.now } = {},
) {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 40000)
    throw Error('Invalid photo batch size')
  const checkpoint = db.prepare('SELECT state,media,started,cursor FROM replication WHERE id=1')
  const pending = db.prepare('SELECT 1 FROM photo_queue LIMIT 1')
  const initial = checkpoint.get()
  if (
    !initial?.cursor ||
    initial.media !== queuedMode ||
    db.prepare('SELECT 1 FROM transfer WHERE full=1').get()
  )
    throw new ImportModeMismatch()
  if (db.prepare('SELECT 1 FROM web_backfill WHERE next IS NOT NULL').get())
    throw new ImportPaused('Finish the pending field update before continuing photos.')
  let downloaded = 0,
    removed = 0,
    batches = 0,
    updates = 0
  // A bounded buffer accommodates deltas arriving during this run.
  const ceiling = db.prepare('SELECT count(*) n FROM photo_queue').get().n + 12000
  while (downloaded < ceiling) {
    const last = checkpoint.get()
    if (last.state !== 'ready' || !last.started || now() < last.started || now() - last.started >= 900000) {
      const delta = await sync(db, getPage, { queuePhotos: true })
      updates++
      progress({ step: 'refresh', changes: delta.processed, pages: delta.pages, updates })
    }
    if (!pending.get()) break
    const limit = Math.min(batchSize, ceiling - downloaded)
    const report = await downloadQueued(db, getPage, getPhoto, limit)
    batches++
    downloaded += report.downloaded
    removed += report.removed
    progress({ step: 'gallery', batches, downloaded, removed, deferred: report.deferredListings })
    // A partial pass has inspected the entire queue. Leave changed or
    // cooling links alone until the next legitimate update.
    if (report.downloaded < limit) break
  }
  return { batches, updates, downloaded, removed, pending: !!pending.get() }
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
    // On a large gallery the integrity scan can take minutes. Evaluate the
    // display cutoff after the scan, just as the listing and photo readers do.
    const integrity = db.prepare('PRAGMA quick_check').get().quick_check
    const now = Date.now()
    const { started, completed, state, visible } = db
      .prepare('SELECT started,completed,state,' + readable + ' AS visible FROM replication WHERE id=1')
      .get(...readWindow(now))
    const { pages, media } = db.prepare('SELECT pages,media FROM transfer').get() ?? { pages: 0 }
    const { listings, photos, withPhotos, cached } = db
      .prepare(
        `SELECT (SELECT count(*) FROM listings) listings,(SELECT count(*) FROM gallery) photos,
          (SELECT count(*) FROM gallery WHERE position=0) withPhotos,
          (SELECT count(*) FROM downloads) cached`,
      )
      .get()
    return {
      integrity,
      listings,
      photos,
      listingsWithPhotos: withPhotos,
      stagedPhotos: cached - photos,
      pendingPhotos: db.prepare('SELECT count(*) n FROM photo_queue').get().n,
      pendingMode: ['listings-only', 'cover', 'all-photos', 'queue-photos'][media] ?? null,
      resumablePages: state === 'reseed' ? 0 : pages,
      lastComplete: completed ? new Date(completed).toJSON() : null,
      refreshBefore: started ? new Date(started + freshFor).toJSON() : null,
      localUsage: usageWindows(db, now),
      mediaTransfers: mediaWindow(db, now, 1440),
      readable: !!visible,
      requiresReseed: state === 'reseed',
    }
  } finally {
    db.close()
  }
}

const limits = [
  { minutes: 60, maxCalls: 7200, maxBytes: 4e9 },
  { minutes: 1440, maxCalls: 40000, maxBytes: 60e9 },
]

function usageWindows(db, now, dataGrace = false) {
  const minute = Math.floor(now / 60000)
  // Keep the complete ledger. Only subtract explicitly recorded grace-period
  // data calls while grace is active. Unknown historical requests stay charged.
  const totals = db.prepare(`SELECT min(u.minute) oldest,
    coalesce(sum(u.requests - coalesce(g.requests,0)),0) calls,
    coalesce(sum(u.bytes - coalesce(g.bytes,0)),0) bytes, coalesce(sum(p.bytes),0) photoBytes
    FROM usage u LEFT JOIN photo_usage p USING(minute)
    LEFT JOIN grace_usage g ON g.minute=u.minute AND ?
    WHERE u.minute>=? AND u.requests>coalesce(g.requests,0)`)
  return limits.map(({ minutes, maxCalls, maxBytes }) => {
    const { calls, bytes, photoBytes, oldest } = totals.get(+dataGrace, minute - minutes)
    // Only hourly bytes have an explicit exemption for completed photos.
    const used = minutes === 60 ? bytes - photoBytes : bytes
    const next = oldest == null ? null : new Date((oldest + minutes + 1) * 60000).toJSON()
    return { minutes, calls, maxCalls, used, maxBytes, firstRelease: next }
  })
}

// Count an extra minute at the edges of the rolling windows. Charge unsuccessful
// requests too. No signed URL or token is recorded.
function mediaWindow(db, now, minutes) {
  const { oldest, calls, bytes } = db
    .prepare(
      `SELECT min(minute) oldest, coalesce(sum(requests),0) calls,
    coalesce(sum(bytes),0) bytes FROM media_transfers WHERE minute>=?`,
    )
    .get(Math.floor(now / 60000) - minutes)
  return { calls, bytes, release: oldest == null ? null : (oldest + minutes + 1) * 60000 }
}

export function reserveRequest(db, mediaKey, now = Date.now(), dataGrace = false, separateMedia = false) {
  const minute = Math.floor(now / 60000)
  const ceiling = mediaKey ? imageLimit : pageLimit
  const gracePage = dataGrace && !mediaKey
  // The SOMO account reports signed file transfers separately from Property
  // calls. Never infer this from a grace period, a redirect or a response code.
  // The normal sequential rate, download-once rules and HTTP stops still apply.
  const fileTransfer = separateMedia && !!mediaKey
  db.prepare('DELETE FROM usage WHERE minute < ?').run(minute - 1440)
  db.prepare('DELETE FROM media_transfers WHERE minute < ?').run(minute - 1440)
  if (fileTransfer) {
    const hour = mediaWindow(db, now, 60)
    if (hour.calls >= 7200) throw new LocalLimit(hour.release)
  }
  let release = 0
  for (const { minutes, calls, maxCalls, used, maxBytes, firstRelease } of gracePage || fileTransfer
    ? []
    : usageWindows(db, now, dataGrace)) {
    const reservation = minutes === 60 && mediaKey ? 0 : ceiling
    if (calls >= maxCalls || used + reservation > maxBytes)
      release = Math.max(release, Date.parse(firstRelease))
  }
  if (release) throw new LocalLimit(release)
  db.prepare('DELETE FROM attempts WHERE started<=?').run(now - 3600000)
  const digest = mediaKey && createHash('sha256').update(mediaKey).digest('hex')
  if (digest && !db.prepare('INSERT OR IGNORE INTO attempts VALUES(?,?)').run(digest, now).changes)
    throw new ImportPaused('Waiting for a fresh MLS photo link')
  if (fileTransfer) {
    db.prepare(
      'INSERT INTO media_transfers VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,bytes=bytes+excluded.bytes',
    ).run(minute, ceiling)
    return (length) => {
      db.prepare('UPDATE media_transfers SET bytes=bytes-? WHERE minute=?').run(ceiling - length, minute)
      db.prepare('DELETE FROM attempts WHERE digest=?').run(digest)
    }
  }
  db.prepare(
    'INSERT INTO usage VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,bytes=bytes+excluded.bytes',
  ).run(minute, ceiling)
  if (gracePage)
    db.prepare(
      'INSERT INTO grace_usage VALUES(?,1,?) ON CONFLICT(minute) DO UPDATE SET requests=requests+1,bytes=bytes+excluded.bytes',
    ).run(minute, ceiling)
  return (length) => {
    db.prepare('UPDATE usage SET bytes=bytes-? WHERE minute=?').run(ceiling - length, minute)
    if (gracePage)
      db.prepare('UPDATE grace_usage SET bytes=bytes-? WHERE minute=?').run(ceiling - length, minute)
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
      (options.allPhotos || options.queuePhotos) &&
      (options.initial ||
        options.rebuild ||
        db.prepare('SELECT full FROM transfer WHERE id=1').get()?.full === 1)
    const startedInGrace = checkWindow(env, needsWindow)
    checkSpace(dir)
    const token = serverToken(env)
    // One request at a time, including media. No automatic retry on 429.
    let nextStart = performance.now() + 550
    const limited = async (url, mediaKey) => {
      // Space starts, not completions. Slow responses already consume time.
      while (performance.now() < nextStart) await wait(Math.ceil(nextStart - performance.now()))
      checkSpace(dir)
      // Gallery work may outlast an already verified data-only window.
      // End the exception early and use normal rolling API limits from then on.
      const expired =
        options.finishPhotos &&
        !needsWindow &&
        startedInGrace &&
        Date.now() + 31000 >= Date.parse(env.SOMO_IDX_WINDOW_END)
      const grace = expired ? false : checkWindow(env, needsWindow)
      const received = reserveRequest(db, mediaKey, Date.now(), grace, env.SOMO_IDX_SEPARATE_MEDIA === 'yes')
      db.exec('COMMIT; BEGIN IMMEDIATE')
      nextStart = performance.now() + 550
      if (!mediaKey) return readPage(url, token, fetch, received)
      const bytes = await readCover(url, fetch, env.SOMO_IDX_MEDIA_HOST)
      received(bytes.length)
      return bytes
    }
    if (options.fillDetails) return await fillWebDetails(db, limited)
    if (options.finishPhotos) return await finishQueued(db, limited, limited, { progress: options.progress })
    if (options.photoLimit !== undefined)
      return await downloadQueued(db, limited, limited, options.photoLimit)
    return await sync(db, limited, {
      rebuild: options.rebuild,
      listingsOnly: options.listingsOnly,
      allPhotos: options.allPhotos,
      queuePhotos: options.queuePhotos,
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
    const photoLimit =
      args[0] === '--photos' && args.length === 2 && /^[1-9]\d{0,4}$/.test(args[1])
        ? Number(args.pop())
        : undefined
    const listingsOnly = args.at(-1) === '--listings-only'
    const allPhotos = args.at(-1) === '--all-photos'
    const queuePhotos = args.at(-1) === '--queue-photos'
    if (listingsOnly || allPhotos || queuePhotos) args.pop()
    if (
      args.length > 1 ||
      (args.length &&
        photoLimit === undefined &&
        ![
          '--prepare',
          '--preflight',
          '--initial',
          '--delta',
          '--rebuild',
          '--fill-details',
          '--finish-photos',
        ].includes(args[0])) ||
      ((listingsOnly || allPhotos || queuePhotos) && !['--initial', '--delta', '--rebuild'].includes(args[0]))
    )
      throw Error('Unrecognized staging operation.')
    if (args[0] === '--prepare') console.log(stageStatus(dir))
    else if (args[0] === '--preflight') console.log(preflight(dir, process.env))
    else
      console.log(
        await approvedImport(dir, process.env, {
          initial: args[0] === '--initial',
          fillDetails: args[0] === '--fill-details',
          finishPhotos: args[0] === '--finish-photos',
          progress: (record) => console.log(JSON.stringify(record)),
          rebuild: args[0] === '--rebuild',
          listingsOnly,
          allPhotos,
          queuePhotos,
          photoLimit,
        }),
      )
  } catch (error) {
    // Fetch errors may include a capability URL. Only log controlled status codes.
    if (error.name === 'TimeoutError' || error.message === 'fetch failed')
      console.error('MLS network request interrupted. Saved progress is preserved.')
    else if (error.code === 'ERR_SQLITE_ERROR')
      console.error('SQLite write failed. Check the private store before resuming.')
    else
      console.error(
        error instanceof ReseedRequired ||
          error instanceof ImportModeMismatch ||
          error instanceof ImportPaused ||
          [
            'Unexpected MLS response type or size',
            'Invalid MLS photo',
            'MLS response too large',
            'Unexpected MLS image address',
            'Unexpected photo page',
            'Unexpected photo listing',
            'Invalid MLS identifier',
            'Inconsistent MLS media key',
            'Unexpected MLS pagination',
            'Unexpected MLS photo redirect',
          ].includes(error.message) ||
          /^MLS Grid returned status \d{3}$/.test(error.message)
          ? error.message
          : 'Staging operation stopped. Check approval, storage, credential and import state.',
      )
    process.exitCode = 1
  }
}
