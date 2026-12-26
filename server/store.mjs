import { DatabaseSync } from 'node:sqlite'
import { homes } from '../src/data.ts'

export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function check(ok, message = 'Check the submitted details.', status = 400) {
  if (!ok) throw new Problem(status, message)
}
export function transact(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export const stages = [
  'New',
  'Contacted',
  'Consultation scheduled',
  'Showing scheduled',
  'Working with buyer',
  'Working with seller',
  'Closed',
  'Archived',
]
export const topics = [
  'Consultation',
  'Buying',
  'Showing',
  'Property',
  'Financing',
  'Valuation',
  'Investment',
]
export const steps = ['broker', 'brand', 'domain', 'agreement', 'fees', 'disclosures', 'testing', 'consent']
export function openStore(path) {
  const db = new DatabaseSync(path)
  db.exec(
    'PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON',
  )
  const version = db.prepare('PRAGMA user_version').get().user_version
  check(version <= 1, 'Unsupported database version')
  if (!version)
    transact(db, () =>
      db.exec(`
 CREATE TABLE preview_properties(
  id TEXT PRIMARY KEY, price INTEGER NOT NULL CHECK(price>0), slot INTEGER UNIQUE CHECK(slot BETWEEN 1 AND 3),
  visible INTEGER NOT NULL CHECK(visible IN (0,1)), revision INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE TABLE samples(
  id INTEGER PRIMARY KEY AUTOINCREMENT, topic TEXT NOT NULL, home TEXT REFERENCES preview_properties(id),
  source TEXT NOT NULL, created TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'New',
  followup TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1) STRICT;
 CREATE TABLE launch(item TEXT PRIMARY KEY, checkedBy TEXT NOT NULL, updated TEXT NOT NULL) STRICT;
 CREATE TABLE activity(id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL) STRICT;
 PRAGMA user_version=1;`),
    )
  db.exec(`CREATE TABLE IF NOT EXISTS idx_featured(
    id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, preferences TEXT NOT NULL) STRICT`)
  const seed = db.prepare('INSERT OR IGNORE INTO preview_properties(id,price,slot,visible) VALUES(?,?,?,1)')
  transact(db, () => homes.forEach((h, i) => seed.run(h.id, h.price, i < 3 ? i + 1 : null)))
  return db
}
export function inventory(db) {
  return db
    .prepare('SELECT id, price, slot, visible, revision FROM preview_properties ORDER BY rowid')
    .all()
    .map((h) => ({ ...h, visible: !!h.visible }))
}
export function overview(db, actor) {
  return {
    actor,
    canReview: actor === 'Danny',
    stages,
    topics,
    properties: inventory(db),
    inquiries: db.prepare("SELECT * FROM samples ORDER BY stage='Archived', id DESC").all(),
    launch: db.prepare('SELECT * FROM launch').all(),
    activity: db.prepare('SELECT actor,action,at FROM activity ORDER BY id DESC LIMIT 8').all(),
  }
}
function validDate(s) {
  if (s === '') return true
  return (
    typeof s === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  )
}
function changed(count) {
  check(count === 1, 'Someone else updated this item. Refresh and try again.', 409)
}
export function recordActivity(db, actor, label) {
  db.prepare('INSERT INTO activity(actor,action,at) VALUES(?,?,?)').run(
    actor,
    label,
    new Date().toISOString(),
  )
  db.exec('DELETE FROM activity WHERE id <= (SELECT max(id)-200 FROM activity)')
}
export function change(db, actor, action, b) {
  const now = new Date().toISOString()
  return transact(db, () => {
    let label
    if (action === 'sample') {
      // Only selections from the sample site. Never store form contact details, custom answers or campaign strings.
      check(Object.keys(b).every((k) => ['topic', 'home', 'source'].includes(k)))
      check(topics.includes(b.topic) && ['Preview', 'Facebook', 'Google'].includes(b.source))
      check(b.home === null || homes.some((h) => h.id === b.home))
      if (b.home)
        check(
          db.prepare('SELECT 1 FROM preview_properties WHERE id=? AND visible=1').get(b.home),
          'Choose a visible example home.',
        )
      if (['Showing', 'Property'].includes(b.topic)) check(b.home, 'Choose a home first.')
      check(
        db.prepare('SELECT count(*) AS n FROM samples').get().n < 250,
        'Remove an old practice inquiry to make room.',
        409,
      )
      db.prepare('INSERT INTO samples(topic,home,source,created) VALUES(?,?,?,?)').run(
        b.topic,
        b.home,
        b.source,
        now,
      )
      label = 'Added a sample inquiry'
    } else if (action === 'inquiry' || action === 'remove') {
      check(Number.isSafeInteger(b.id) && Number.isSafeInteger(b.revision))
      if (action === 'remove') {
        changed(db.prepare('DELETE FROM samples WHERE id=? AND revision=?').run(b.id, b.revision).changes)
        label = 'Removed sample #' + b.id
      } else {
        check(
          stages.includes(b.stage) &&
            validDate(b.followup) &&
            typeof b.note === 'string' &&
            b.note.length <= 1000,
        )
        changed(
          db
            .prepare(
              'UPDATE samples SET stage=?,followup=?,note=?,revision=revision+1 WHERE id=? AND revision=?',
            )
            .run(b.stage, b.followup, b.note.trim(), b.id, b.revision).changes,
        )
        label = 'Updated sample #' + b.id
      }
    } else if (action === 'featured') {
      const all = inventory(db)
      check(
        Array.isArray(b.slots) &&
          b.slots.length > 0 &&
          b.slots.length <= 3 &&
          new Set(b.slots).size === b.slots.length,
        'Choose one to three different homes.',
      )
      check(
        all.every((h) => b.revisions?.[h.id] === h.revision),
        'The featured list changed. Refresh and try again.',
        409,
      )
      check(
        b.slots.every((id) => all.some((h) => h.visible && h.id === id)),
        'Choose a visible home.',
      )
      db.exec('UPDATE preview_properties SET slot=NULL WHERE slot IS NOT NULL')
      for (const row of all) {
        const slot = b.slots.indexOf(row.id) + 1 || null
        db.prepare('UPDATE preview_properties SET slot=?,revision=revision+? WHERE id=?').run(
          slot,
          Number(slot !== row.slot),
          row.id,
        )
      }
      label = 'Published featured homes'
    } else if (action === 'property') {
      const original = homes.find((h) => h.id === b.id)
      check(original && Number.isSafeInteger(b.price) && b.price > 0 && b.price <= 100000000)
      check(typeof b.visible === 'boolean' && [1, 2, 3, null].includes(b.slot) && (!b.slot || b.visible))
      const current = db.prepare('SELECT * FROM preview_properties WHERE id=?').get(b.id)
      changed(Number(current.revision === b.revision))
      if (b.slot && current.slot !== b.slot) {
        db.prepare('UPDATE preview_properties SET slot=NULL WHERE id=?').run(b.id)
        db.prepare('UPDATE preview_properties SET slot=?,revision=revision+1 WHERE slot=?').run(
          current.slot,
          b.slot,
        )
      }
      db.prepare('UPDATE preview_properties SET price=?,visible=?,slot=?,revision=revision+1 WHERE id=?').run(
        b.price,
        +b.visible,
        b.slot,
        b.id,
      )
      check(
        db.prepare('SELECT 1 FROM preview_properties WHERE visible=1 AND slot IS NOT NULL').get(),
        'Keep at least one home featured.',
      )
      label = 'Updated ' + original.name
    } else if (action === 'check') {
      check(actor === 'Danny', 'Only the administrator can update launch checks.', 403)
      check(steps.includes(b.item) && typeof b.checked === 'boolean')
      if (b.checked) db.prepare('INSERT OR REPLACE INTO launch VALUES (?,?,?)').run(b.item, actor, now)
      else db.prepare('DELETE FROM launch WHERE item=?').run(b.item)
      label = (b.checked ? 'Checked ' : 'Reopened ') + b.item
    } else throw new Problem(404, 'Unavailable action.')
    recordActivity(db, actor, label)
    return overview(db, actor)
  })
}
