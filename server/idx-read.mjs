import { photoType } from './idx-transport.mjs'
export const freshFor = 12 * 60 * 60 * 1000
export const queuedMode = 3

// Check visibility in the same SQL statement as the read, including for photos.
export const readable = `EXISTS(SELECT 1 FROM replication WHERE id=1 AND state='ready'
  AND NOT EXISTS(SELECT 1 FROM transfer)
  AND NOT EXISTS(SELECT 1 FROM web_backfill WHERE next IS NOT NULL)
  AND completed BETWEEN ? AND ? AND started BETWEEN ? AND completed
  AND (length(cursor)>0 OR NOT EXISTS(SELECT 1 FROM listings)))`
// The first page may have been read long before the last page completed.
// Do not grant a new 12-hour display window to a long or resumed import.
export const readWindow = (when) => [when - freshFor + 1, when, when - freshFor + 1]
// Use within the same read transaction as the listing and media queries.
export function currentRefresh(db, when = Date.now()) {
  const row = db
    .prepare('SELECT started, completed FROM replication WHERE id=1 AND media=? AND ' + readable)
    .get(queuedMode, ...readWindow(when))
  return (
    row && {
      readable: true,
      lastComplete: new Date(row.completed).toISOString(),
      refreshBefore: new Date(row.started + freshFor).toISOString(),
    }
  )
}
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
