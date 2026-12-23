import { check } from './store.mjs'
import { dayOf } from '../src/desk/model.ts'
import { regionalPoint, rounded } from '../src/desk/region.ts'
import {
  builderFor,
  canIntroduce,
  counties,
  emptyNotes,
  goals,
  lotKey,
  observations,
  records,
  workKey,
} from '../src/desk/research.ts'
import atlas from './scout-data/nixa.json' with { type: 'json' }
import research from './scout-data/research.json' with { type: 'json' }

const lots = new Map(research.land.map((lot) => [lotKey(lot), lot]))
const areas = new Set(research.work.map(workKey))

// Keep the original sites table compatible with offices created before property research.
export function installResearch(db) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS scout_pins(' +
      'site INTEGER PRIMARY KEY REFERENCES scout_sites(id) ON DELETE CASCADE,' +
      'lng REAL NOT NULL,lat REAL NOT NULL,UNIQUE(lng,lat)) STRICT;' +
      'CREATE TABLE IF NOT EXISTS scout_research(' +
      'site INTEGER PRIMARY KEY REFERENCES scout_sites(id) ON DELETE CASCADE,' +
      'reference TEXT NOT NULL, details TEXT NOT NULL) STRICT;' +
      "CREATE UNIQUE INDEX IF NOT EXISTS scout_reference ON scout_research(reference) WHERE reference <> '';",
  )
}
export function savedSites(db) {
  return db
    .prepare(
      'SELECT s.*, r.details,p.lng,p.lat FROM scout_sites s LEFT JOIN scout_research r ON r.site=s.id LEFT JOIN scout_pins p ON p.site=s.id ORDER BY s.id DESC',
    )
    .all()
    .map(({ details, lng, lat, ...s }) => ({
      ...s,
      ...(lng == null ? {} : { pin: [lng, lat] }),
      done: !!s.done,
      ...(details ? { study: JSON.parse(details) } : {}),
    }))
}
// Forgetting a person keeps the physical location. Clear an owner entry that
// corresponds to the removed contact, along with permission for that introduction.
export function forgetScoutContact(db, person) {
  const linked = db
    .prepare(
      'SELECT r.site, r.details FROM scout_research r JOIN scout_sites s ON s.id=r.site WHERE s.person=?',
    )
    .all(person.id)
  const canonical = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ')
  for (const { site, details } of linked) {
    const r = JSON.parse(details)
    if (canonical(r.owner) === canonical(person.name))
      db.prepare('UPDATE scout_research SET details=? WHERE site=?').run(
        JSON.stringify({ ...r, owner: '', checked: '', goal: '', builder: '', permission: '' }),
        site,
      )
  }
}
const string = (value, max) => {
  check(
    typeof value === 'string' && value.length <= max && !/[\x00-\x1f\x7f]/.test(value),
    'Check the text in property research.',
  )
  return value.trim()
}
function past(value) {
  if (value === '') return value
  check(
    typeof value === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(value) &&
      value <= dayOf() &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, 10) === value,
    'Use a real date no later than today.',
  )
  return value
}
export function saveResearch(db, id, site) {
  if (site.pin !== undefined) {
    check(
      regionalPoint(site.pin) &&
        site.street === '' &&
        site.x === null &&
        site.y === null &&
        !site.study?.reference,
      'Select a point inside the regional map.',
    )
    const [lng, lat] = rounded(site.pin)
    const existing = db.prepare('SELECT lng,lat FROM scout_pins WHERE site=?').get(id)
    if (existing)
      check(existing.lng === lng && existing.lat === lat, 'Save a new site to change the location.')
    else {
      check(site.id === undefined, 'Save a new site to change the location.')
      check(
        !db.prepare('SELECT 1 FROM scout_pins WHERE lng=? AND lat=?').get(lng, lat),
        'This pin is already saved. Open it in Saved to update it.',
        409,
      )
      db.prepare('INSERT INTO scout_pins(site,lng,lat) VALUES(?,?,?)').run(id, lng, lat)
    }
  }
  const prior = db.prepare('SELECT reference, details FROM scout_research WHERE site=?').get(id)
  // Older clients can update the note without removing research they do not understand.
  if (site.study === undefined) return
  check(site.study && typeof site.study === 'object' && !Array.isArray(site.study))
  const r = { ...emptyNotes, ...site.study }
  check(Object.keys(r).every((key) => Object.hasOwn(emptyNotes, key)))
  r.reference = string(r.reference, 90)
  check(!prior?.reference || prior.reference === r.reference, 'The original site reference cannot change.')
  if (r.reference && !prior?.reference) {
    check(!db.prepare('SELECT 1 FROM scout_pins WHERE site=?').get(id))
    const lot = lots.get(r.reference)
    check(
      lot
        ? lot.street === site.street && lot.x === site.x && lot.y === site.y
        : areas.has(r.reference) && site.street === '' && site.x === null && site.y === null,
      'This map record changed. Reopen Scout.',
    )
    check(
      !db.prepare('SELECT 1 FROM scout_research WHERE reference=? AND site<>?').get(r.reference, id),
      'That site is already in Saved.',
      409,
    )
  }
  for (const [field, allowed] of [
    ['county', counties],
    ['record', records],
    ['goal', goals],
    ['observation', observations],
  ]) {
    check(r[field] === '' || allowed.includes(r[field]))
  }
  r.parcel = string(r.parcel, 60)
  r.owner = string(r.owner, 120)
  check(typeof r.doNotContact === 'boolean')
  check(r.builder === '' || builderFor(r), 'Choose a builder for this project.')
  for (const field of ['observed', 'checked', 'permission']) past(r[field])
  check(!!r.observation === !!r.observed, 'Add the date of the observation.')
  const area = (site.street && site.x === null) || r.reference.startsWith('work-')
  check(!area || (!r.parcel && !r.owner && !r.observation && !r.goal), 'Choose an individual property first.')
  check(
    !r.checked || (r.county && r.parcel && r.record && r.owner),
    'Complete the county, parcel, owner and source before dating a record check.',
  )
  check(
    !r.permission || canIntroduce(r),
    'Check the owner record and permission for this specific introduction.',
  )
  check(
    Number.isInteger(r.watchThrough) &&
      r.watchThrough >= 0 &&
      r.watchThrough <= atlas.reports.length &&
      (!r.watchThrough || (site.street && site.x === null)),
    'Only a mapped street can follow permit reports.',
  )
  db.prepare(
    'INSERT INTO scout_research(site,reference,details) VALUES(?,?,?) ON CONFLICT(site) DO UPDATE SET reference=excluded.reference,details=excluded.details',
  ).run(id, r.reference, JSON.stringify(r))
}
