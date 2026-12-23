import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { changeClients, clients, clientVersion, deskData, publicStories } from '../server/clients.mjs'
import { draftFor, matchesSite } from '../src/desk/scouting.ts'
import {
  builderFor,
  changeNotes,
  emptyNotes,
  introduction,
  lotKey,
  lotResults,
  photoHints,
  trend,
  unreviewed,
  workKey,
} from '../src/desk/research.ts'
import { improvements, readReport } from '../scripts/scout-permits.mjs'
import { photoFeature, photoServer, inspectPhoto } from '../scripts/scout-photo.mjs'
import { photoReview } from '../server/scout-photo.mjs'
import base from '../server/scout-data/nixa.json' with { type: 'json' }
import research from '../server/scout-data/research.json' with { type: 'json' }

const atlas = { ...base, research }
const lot = research.land[0]
const street = base.streets.find((s) => s.id === lot.street)
const record = {
  ...emptyNotes,
  county: 'Christian',
  record: 'Recorded deed',
  checked: '2026-12-08',
  parcel: 'DEMO-001',
  owner: 'Sample Owner',
  builder: 'bussell',
  goal: 'Sell land',
  permission: '2026-12-08',
  reference: lotKey(lot),
}
const create = () => ({ ...draftFor(street, [lot.x, lot.y]), title: 'Field sample', study: { ...record } })
const sites = (db) => deskData(db, 'Russ').sites
const save = (db, values) => changeClients(db, 'Danny', 'site', values)
const memory = (t) => {
  const db = clients()
  t.after(() => db.close())
  return db
}

test('every land result has a unique reference, lot label and in-frame pin, with no owner data', () => {
  const { land, addresses, dates } = research
  assert.deepEqual(dates, { lots: '2026-11-03', houses: '2026-12-18', addresses: '2026-10-22' })
  assert.equal(addresses, 703)
  assert.equal(land.length, 142)
  assert.equal(new Set(land.map((l) => l.street)).size, 13)
  assert.equal(new Set(land.map(lotKey)).size, land.length)
  assert.equal(new Set(land.map((l) => l.subdivision + '|' + l.lot)).size, land.length)
  const pins = new Set()
  for (const l of land) {
    assert.deepEqual(Object.keys(l).sort(), [
      'lot',
      'number',
      'outline',
      'sqft',
      'street',
      'subdivision',
      'x',
      'y',
    ])
    const area = atlas.streets.find((s) => s.id === l.street)?.area
    assert.ok(area)
    assert.ok(l.sqft >= 3200 && l.sqft <= 54000)
    assert.match(l.outline, /^M[\d,.L]+Z$/)
    const parts = l.outline.match(/[\d.]+/g).map(Number)
    assert.ok(parts.length >= 8 && parts.every((n) => n > 0 && n < 1000))
    for (const [i, n] of [l.x, l.y].entries()) {
      assert.ok(Number.isInteger(n))
      const ns = parts.filter((_, j) => j % 2 === i)
      assert.ok(Math.min(...ns) < n && n < Math.max(...ns))
    }
    pins.add([area, l.x, l.y].join(':'))
  }
  assert.equal(pins.size, land.length)
  assert.equal(
    land.some((l) => l.subdivision.includes('Cloverhill') && l.lot === '31'),
    false,
  )
  assert.doesNotMatch(JSON.stringify(research), /applicant|parcel_id|owner|email|telephone|mlsgrid/i)
})

test('RNC ranges exclude the full address range. Rental forms and applicant names never become renovation signals', () => {
  const input = [
    'REN26-0055   Rental  23 MAIN ST    PRIVATE TENANT',
    'RNC26-0111   Res New Construction    1203-1205 N KIWI CT    APPLICANT',
    'RNC26-0112   Res New Construction                         BUSINESS',
    '\fRADD26-0001   Res Addition   12 N ROAD ST    SAMPLE',
    'RALT26-0002    PERSON, TEST       34 W EXAMPLE AVE    $10.00',
  ].join('\n')
  assert.deepEqual(readReport(input).addresses, [{ street: 'kiwi', from: 1203, to: 1205 }])
  assert.equal(readReport(input).unmapped, 1)
  assert.deepEqual(improvements(input, 3), [
    { id: 'RADD26-0001', street: 'N ROAD ST', page: 2, month: 3 },
    { id: 'RALT26-0002', street: 'W EXAMPLE AVE', page: 2, month: 3 },
  ])
  assert.throws(() => improvements('RALT26-0014   Unexpected new layout', 2), /Check improvement/)
  assert.throws(() => readReport('RNC26-1234  100-500 N KIWI CT'), /range/)
  const work = research.work.flatMap((s) => s.records)
  assert.equal(research.work.length, 14)
  assert.deepEqual(
    ['RALT', 'RADD'].map((prefix) => work.filter((w) => w.id.startsWith(prefix)).length),
    [7, 8],
  )
  assert.equal(new Set(work.map((w) => w.id)).size, 15)
  for (const { month, page } of work) assert.ok(atlas.reports[month] && page >= 1 && page <= 7)
})

test('land search, matching an existing pin and report comparisons never fabricate new activity', () => {
  const saved = [{ ...create(), id: 18 }]
  assert.equal(lotResults(atlas, 'TURTLE Rock', [], 'All').length, 15)
  assert.equal(lotResults(atlas, 'Riverton park', [], 'All').length, 60)
  assert.equal(lotResults(atlas, '', saved, 'Not saved').length, 141)
  assert.equal(lotResults(atlas, '', saved, 'Saved')[0].saved.id, 18)
  const alt = atlas.streets.find((s) => s.area === street.area && s.id !== street.id)
  assert.equal(lotResults(atlas, '', [{ ...saved[0], study: undefined, street: alt.id }], 'Saved').length, 1)
  const s = { months: [14, 7, 2, 0, 1, 4] }
  assert.deepEqual(trend(s), { previous: 2, recent: 5, delta: 3 })
  assert.equal(unreviewed(s, 0), 0)
  assert.equal(unreviewed(s, 4), 5)
  assert.equal(unreviewed(s, 6), 0)
  assert.equal(unreviewed(s, 8), 0)
})

test('records survive the additive migration, old client edits, restart and lead unlink. Deletion cascades to research', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rr-scout-'))
  const path = join(dir, 'db')
  let db = clients(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  save(db, { ...draftFor(), title: 'Before research' })
  db.exec('DROP TABLE scout_research')
  db.close()
  db = clients(path)
  assert.equal(sites(db)[0].study, undefined)
  changeClients(db, 'Russ', 'person', {
    name: 'Sample',
    email: 'sample@example.invalid',
    source: 'Other',
    intent: 'Unsure',
  })
  save(db, { ...create(), person: 1 })
  const before = sites(db)[0]
  assert.deepEqual(before.study, record)
  assert.equal(matchesSite(before, 'demo-001'), true)
  assert.equal(deskData(db, 'Danny').sites[0].study.owner, record.owner)
  save(db, { ...before, study: undefined, notes: 'Ordinary edit' })
  assert.throws(
    () => save(db, before),
    (e) => e.status === 409,
  )
  db.close()
  db = clients(path)
  assert.deepEqual(sites(db)[0].study, record)
  assert.equal(JSON.stringify(publicStories(db)).includes(record.owner), false)
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM log').all()).includes(record.owner), false)
  assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 0)
  changeClients(db, 'Russ', 'remove-site', sites(db)[0])
  assert.equal(sites(db).length, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM scout_research').get().n, 0)
  assert.equal(deskData(db, 'Russ').people.length, 1)
})

test('invalid references, dates, provider changes, consent flags and watch counts fail atomically', (t) => {
  const db = memory(t)
  for (const invalid of [
    { parcel: '\x00' },
    { owner: 'a'.repeat(121) },
    { county: 'Unknown' },
    { record: 'Phone book' },
    { checked: '2025-02-29' },
    { checked: '2999-01-01' },
    { permission: 'bad' },
    { permission: false },
    { owner: ' ' },
    { permission: '2025-02-29' },
    { doNotContact: true },
    { doNotContact: 1 },
    { goal: 'Remodel' },
    { builder: 'developer' },
    { reference: 'lot-unknown-1' },
    { reference: workKey(research.work[0]) },
    { reference: lotKey(research.land[1]) },
    { watchThrough: 5 },
    { watchThrough: 0.1 },
    { observation: 'No visible issue' },
    { observed: '2026-10-05' },
    { observed: '2026-10-05', observation: 'For sale' },
    { extra: 'never stored' },
    { builder: '__proto__' },
  ])
    assert.throws(
      () => save(db, { ...create(), study: { ...record, ...invalid } }),
      (e) => e.status === 400,
    )
  assert.equal(sites(db).length, 0)
  assert.equal(clientVersion(db), 0)
  save(db, create())
  assert.throws(() => save(db, { ...sites(db)[0], study: { ...record, reference: '' } }))
  assert.equal(sites(db)[0].revision, 1)
  const area = {
    ...draftFor(),
    title: 'Activity',
    study: { ...emptyNotes, reference: workKey(research.work[0]) },
  }
  save(db, area)
  assert.throws(
    () => save(db, area),
    (e) => e.status === 409,
  )
  save(db, { ...draftFor(street), study: { ...emptyNotes, watchThrough: 10 } })
  assert.throws(() => save(db, { ...sites(db)[0], study: { ...emptyNotes, watchThrough: 11 } }))
  assert.equal(sites(db).length, 3)
})

test('forgetting a linked contact clears matching owner details, preserving unrelated site notes and no-contact flag', (t) => {
  const db = memory(t)
  changeClients(db, 'Russ', 'person', {
    name: 'Sample Owner',
    email: 'owner@example.invalid',
    source: 'Other',
    intent: 'Unsure',
  })
  const person = deskData(db, 'Russ').people[0]
  const site = { ...create(), person: person.id, notes: 'Check frontage' }
  save(db, site)
  changeClients(db, 'Russ', 'forget', person)
  const entry = sites(db)[0]
  assert.equal(entry.person, null)
  assert.equal(entry.study.owner, '')
  assert.equal(entry.study.permission, '')
  assert.equal(entry.study.checked, '')
  assert.equal(entry.study.parcel, 'DEMO-001')
  assert.equal(entry.notes, 'Check frontage')
  assert.equal(introduction(entry.study), '')
})

test('builder suggestions follow the stated goal and a specific approval. The draft contains no private data', () => {
  assert.equal(builderFor(record).name, 'Bussell Homes')
  assert.match(introduction(record), /in Christian County/)
  assert.doesNotMatch(introduction(record), /Sample Owner|DEMO-001|417|2026|@/)
  for (const change of [
    { goal: 'Remodel' },
    { owner: 'Another' },
    { parcel: 'other' },
    { county: 'Greene' },
    { checked: '' },
    { doNotContact: true },
    { builder: 'arcnova' },
    { record: 'Owner provided' },
    { permission: '' },
  ]) {
    const next = changeNotes(record, change)
    assert.equal(next.permission, '')
    assert.equal(introduction(next), '')
  }
  const project = { ...record, goal: 'Build on owned land', builder: 'arcnova' }
  assert.match(introduction(project), /ArcNova/)
  assert.equal(changeNotes(project, { builder: 'daher' }).permission, '')
  assert.equal(introduction({ ...record, builder: 'arcnova' }), '')
  assert.equal(introduction(emptyNotes), '')
})

test('new or withdrawn city PDF links are flagged and a broken index cannot report all clear', async () => {
  const { reportChanges } = await import('../scripts/scout-permits.mjs')
  const known = atlas.reports.map((u) => '<a href="' + u + '">Report</a>').join('')
  const november = 'https://www.nixa.com/wp-content/uploads/2026/12/nov-report.pdf'
  const pending = '<a class="doc_block" href="' + november + '"><img>November 2026 Permit Report</a>'
  assert.deepEqual(reportChanges(known), { linked: 10, review: [], missing: [] })
  assert.deepEqual(reportChanges(known + pending + pending).review, [november])
  assert.deepEqual(reportChanges(known.replace(atlas.reports[0], '')).missing, [atlas.reports[0]])
  assert.deepEqual(reportChanges(known + pending.replace('www.nixa.com', 'example.invalid')).review, [])
  assert.throws(() => reportChanges('<a>empty</a>'), /No familiar/)
})

test('photo cues require visual evidence and agreement. Inconclusive and unrelated model output stay inconclusive', async () => {
  for (const [description, feature, expected] of [
    ['Roof covering missing, exposed rafters', 'roof', 'roof'],
    ['Roof issues unclear', 'roof', 'unclear'],
    ['No visible damage to the walls', 'wall', 'unclear'],
    ['Interior living room with complete walls', 'wall', 'unclear'],
    ['Aerial photo of many damaged roofs', 'roof', 'unclear'],
    ['Visible gap and broken window', 'opening', 'opening'],
    ['Roof with exposed beams', 'constructor', 'unclear'],
    ['Broken siding', 'wall', 'wall'],
    ['Example private text', 'made-up', 'unclear'],
  ])
    assert.equal(photoFeature({ description, feature }), expected)
  let count = 0
  assert.equal(
    await inspectPhoto(Buffer.from('test'), async () => {
      count++
      return 'none'
    }),
    'none',
  )
  assert.equal(count, 1)
  assert.equal(
    await inspectPhoto(Buffer.from('test'), async (_, verify) => (verify ? 'none' : 'roof')),
    'unclear',
  )
  assert.equal(await inspectPhoto(Buffer.from('test'), async () => 'roof'), 'roof')
  assert.equal(await inspectPhoto(Buffer.from('test'), async () => 'sensitive details'), 'unclear')
  assert.equal(Object.keys(photoHints).length, 6)
})

test('the optional image helper is socket-only. It fails closed, serializes work and returns only an allowed hint', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'rr-photo-'))
  const socket = join(folder, 'photo.sock')
  const { available, review } = photoReview(socket)
  assert.equal(available(), false)
  const bytes = Buffer.from([255, 216, 0, 255, 217])
  await assert.rejects(
    () => review(bytes),
    (e) => e.status === 503,
  )
  let unlock, loaded
  const started = new Promise((resolve) => (loaded = resolve))
  const hold = new Promise((resolve) => (unlock = resolve))
  const service = photoServer(async (image) => {
    assert.deepEqual(bytes, image)
    loaded()
    return hold
  })
  t.after(() => {
    unlock('unclear')
    service.close()
    rmSync(folder, { force: true, recursive: true })
  })
  service.listen(socket)
  await once(service, 'listening')
  const { chmodSync } = await import('node:fs')
  chmodSync(socket, 0o666)
  assert.equal(available(), false)
  chmodSync(socket, 0o600)
  assert.equal(available(), true)
  await assert.rejects(
    () => review(Buffer.from('wrong type')),
    (e) => e.status === 503,
  )
  const first = review(bytes)
  await started
  await assert.rejects(
    () => review(bytes),
    (e) => e.status === 429,
  )
  unlock('work')
  assert.deepEqual(await first, { feature: 'work' })
})
