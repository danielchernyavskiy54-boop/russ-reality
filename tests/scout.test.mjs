import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { clients, changeClients, deskData, publicStories, clientVersion } from '../server/clients.mjs'
import atlas from '../server/scout-data/nixa.json' with { type: 'json' }
import {
  count,
  inPeriod,
  rankedStreets,
  clusters,
  periods,
  draftFor,
  location,
  dueSites,
  sortedSites,
  matchesSite,
} from '../src/desk/scouting.ts'

const turtle = atlas.streets.find((s) => s.id === 'turtle')
const get = (db) => deskData(db, 'Russ').sites
const write = (db, values, actor = 'Danny') => changeClients(db, actor, 'site', values)
const make = (values = {}) => ({ ...draftFor(turtle), ...values })
function fixture(t) {
  const db = clients()
  t.after(() => db.close())
  return db
}
test('Nixa snapshot preserves the source totals, reporting periods and map membership', () => {
  const { streets, unmapped, reports } = atlas
  assert.equal(streets.length, 28)
  assert.equal(new Set(streets.map((s) => s.id)).size, 28)
  assert.equal(new Set(reports).size, 10)
  assert.equal(
    streets.reduce((n, s) => n + count(s), unmapped),
    152,
  )
  assert.equal(unmapped, 16)
  assert.equal(count(turtle), 15)
  for (const [i, p] of periods.entries()) {
    const rows = rankedStreets(streets, p)
    assert.equal(
      rows.reduce((n, s) => n + inPeriod(s, p), 0),
      [136, 77, 41][i],
    )
    const groups = clusters(rows)
    assert.deepEqual(groups.flatMap((a) => a.streets.map((s) => s.id)).sort(), rows.map((s) => s.id).sort())
    assert.ok(groups.every((g) => g.x > 0 && g.x < 1000 && g.y > 0 && g.y < 1000))
  }
  assert.equal(rankedStreets(streets, 'New since July').length, 6)
  assert.equal(rankedStreets(streets, 'All', 'RiVeRTon')[0].id, 'turtle')
  assert.equal(rankedStreets(streets, 'New since July', 'Dunmore').length, 0)
  assert.equal(rankedStreets(streets, 'All', 'Meason W')[0].id, 'meason')
  assert.deepEqual(atlas.streets[0].name, 'N Dunmore Cir')
})
test('the bulletin is curated, references city sources and has both photo years for every street', () => {
  for (const s of atlas.streets) {
    assert.equal(s.months.length, 10)
    assert.ok(s.months.every((v) => Number.isSafeInteger(v) && v >= 0))
    assert.match(s.path, /^[ML0-9 .,]+$/)
    assert.ok(s.path.match(/[0-9.]+/g).every((v) => +v >= 0 && +v <= 1000))
    assert.ok(atlas.areas[s.area])
    assert.ok((s.projects || []).every((p) => p.href.startsWith('https://www.nixa.com/project/')))
  }
  for (const area of [...Object.keys(atlas.areas), 'city']) {
    for (const year of area === 'city' ? [2024] : [2020, 2024]) {
      const bytes = readFileSync(
        new URL('../server/scout-data/' + area + '-' + year + '.jpg', import.meta.url),
      )
      assert.equal(bytes.readUInt16BE(0), 0xffd8)
      assert.ok(bytes.length > 50000 && bytes.length < 2000000)
    }
  }
  for (const url of atlas.reports)
    assert.match(url, /^https:\/\/www\.nixa\.com\/wp-content\/uploads\/2026\/.*\.pdf$/)
  assert.equal(location(atlas.areas.turtle, 500, 500), '37.05330, -93.25820')
  assert.equal(location(atlas.areas.turtle, 0, 0), '37.05725, -93.26317')
})
test('saved sites are shared after a restart but cannot affect leads, transactions or alerts', (t) => {
  const dir = mkdtempSync(tmpdir() + '/russ-site-')
  const path = dir + '/contacts.sqlite'
  let db = clients(path)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  write(db, make({ notes: '  Contact planning  ', due: '2026-12-22' }))
  write(db, draftFor(turtle, [0, 1000]))
  write(db, { ...draftFor(), title: 'Other city' })
  assert.equal(clientVersion(db), 3)
  db.close()
  db = clients(path)
  assert.equal(get(db).length, 3)
  assert.equal(get(db)[2].notes, 'Contact planning')
  assert.equal(get(db)[1].x, 0)
  assert.equal(get(db)[2].actor, 'Danny')
  for (const table of ['people', 'deals', 'events', 'receipts', 'outbox', 'spend', 'stories']) {
    assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
  }
  assert.equal(JSON.stringify(publicStories(db)).includes('Contact planning'), false)
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM log').all()).includes('Contact planning'), false)
})
test('bad dates, malformed locations, duplicate sites and nonexistent contacts are rejected atomically', (t) => {
  const db = fixture(t)
  for (const patch of [
    { street: '../data' },
    { street: 'constructor' },
    { title: '  ' },
    { title: 'a'.repeat(101) },
    { notes: 'a'.repeat(1001) },
    { step: 'Call automatically' },
    { done: 1 },
    { due: '2026-02-29' },
    { due: false },
    { person: 7 },
    { person: '1' },
    { x: 1 },
    { y: 1 },
    { x: '40', y: 50 },
    { x: 0.8, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: 1001 },
    { street: '', x: 0, y: 0 },
    { revision: 2 },
  ])
    assert.throws(() => write(db, make(patch)), { status: patch.person === 7 ? 404 : 400 })
  assert.equal(clientVersion(db), 0)
  for (const v of [make(), draftFor(turtle, [400, 80])]) {
    write(db, v)
    assert.throws(() => write(db, v, 'Russ'), { status: 409 })
  }
  write(db, draftFor(turtle, [410, 80]))
  const adjacent = atlas.streets.find((s) => s.id === 'hayston')
  assert.throws(() => write(db, draftFor(adjacent, [410, 80])), { status: 409 })
  assert.equal(get(db).length, 3)
  assert.equal(clientVersion(db), 3)
  write(db, draftFor(adjacent))
  write(
    db,
    draftFor(
      atlas.streets.find((s) => s.id === 'dunmore'),
      [410, 80],
    ),
  )
  assert.equal(get(db).length, 5)
})
test('stale edits and deletes cannot overwrite the other staff member’s notes', (t) => {
  const db = fixture(t)
  write(db, make())
  const old = get(db)[0]
  write(db, { ...old, notes: 'Verify phase', done: true }, 'Russ')
  assert.throws(() => write(db, { ...old, notes: 'Outdated' }), { status: 409 })
  assert.throws(() => changeClients(db, 'Danny', 'remove-site', old), { status: 409 })
  const latest = get(db)[0]
  assert.equal(latest.notes, 'Verify phase')
  assert.equal(latest.actor, 'Russ')
  assert.equal(latest.done, true)
  assert.throws(() => write(db, { ...latest, x: 10, y: 100 }), { status: 400 })
  changeClients(db, 'Danny', 'remove-site', latest)
  assert.deepEqual(get(db), [])
})
test('linking is explicit, forgetting unlinks and deleting a site never deletes a contact', (t) => {
  const db = fixture(t)
  changeClients(db, 'Russ', 'person', {
    source: 'Other',
    intent: 'Unsure',
    name: 'Fixture',
    email: 'a@test.invalid',
  })
  const p = deskData(db, 'Russ').people[0]
  write(db, make({ person: p.id }))
  changeClients(db, 'Russ', 'remove-site', get(db)[0])
  assert.equal(deskData(db, 'Russ').people.length, 1)
  write(db, make({ person: p.id }))
  const site = get(db)[0]
  changeClients(db, 'Danny', 'forget', p)
  assert.equal(get(db)[0].person, null)
  assert.equal(get(db)[0].revision, site.revision + 1)
  assert.throws(() => write(db, site), { status: 409 })
})
test('the daily queue ignores completed, undated and future sites', () => {
  const rows = ['', '2026-12-19', '2026-12-16', '2026-12-24', '2026-12-15'].map((due, i) =>
    make({ id: i, done: i === 4, due, updated: '2026-12-10' }),
  )
  assert.deepEqual(
    dueSites(rows, '2026-12-19').map((s) => s.id),
    [2, 1],
  )
  assert.deepEqual(
    sortedSites(rows).map((s) => s.id),
    [2, 1, 3, 0, 4],
  )
  assert.equal(matchesSite(rows[0], 'turtle rock'), true)
})

test('the permit audit reconciles abbreviations and never silently assigns missing or unfamiliar addresses', async () => {
  const { readReport } = await import('../scripts/scout-permits.mjs')
  const { reportUrl } = await import('../src/desk/scouting.ts')
  const ids = new Set()
  const report = [
    'RNC26-0001   Res New Construction   100 N DUNMORE CR       05/26/2026',
    'RNC26-0002   Res New Construction   120 N DUNMORE CIRCLE   05/26/2026',
    'RNC26-0003   Res New Construction                            05/26/2026',
    '\fRNC26-0004   Res New Construction   125 S WHEATON HILS DR   05/26/2026',
    'RNC26-0005   Res New Construction   130-132 N DUNMORE CIR  05/26/2026',
  ].join('\n')
  const result = readReport(report, ids)
  assert.equal(result.counts.get('dunmore'), 3)
  assert.equal(result.pages.get('wheaton'), 2)
  assert.equal(result.total, 5)
  assert.equal(result.unmapped, 1)
  assert.throws(() => readReport(report, ids), /repeated/)
  assert.throws(() => readReport(report + '\nRNC26-0006    120 E UNRECOGNIZED ST   04/26/2026'), /new street/)
  assert.throws(() => readReport('RNC26-0006   Unexpected format'), /unfamiliar/)
  assert.throws(() => readReport('No report'), /No residential/)
  assert.match(
    reportUrl(
      atlas,
      atlas.streets.find((s) => s.id === 'casen'),
      3,
    ),
    /\.pdf#page=5$/,
  )
  assert.match(
    reportUrl(
      atlas,
      atlas.streets.find((s) => s.id === 'oak'),
      3,
    ),
    /\.pdf#page=6$/,
  )
  assert.equal(reportUrl(atlas, turtle, 8), atlas.reports[8])
})
test('the research CLI uses public streets, rejects non-map inputs and keeps the model separate from saved notes', async () => {
  const { sample, questions, candidate } = await import('../scripts/scout-review.mjs')
  const prompt = questions(['turtle'])
  assert.match(prompt, /E Turtle Rock Rd/)
  assert.match(prompt, /9\/10/)
  assert.doesNotMatch(prompt, /Dunmore|contact@|417-|api\/|person|phone/i)
  assert.throws(() => sample('../private'), /Unknown area/)
  assert.throws(() => sample('constructor'), /Unknown area/)
  assert.throws(() => candidate({ width: 10 }, { width: 100 }), /Mismatched/)
  const pixels = Buffer.alloc(400 * 400 * 4)
  const filled = Buffer.from(pixels)
  for (let i = 245; i < 360; i += 12)
    for (let y = 0; y < 85; y++) filled.fill(245, 4 * (400 * (y + 240) + i), 4 * (400 * (y + 240) + i + 6))
  const p = candidate({ width: 400, data: pixels }, { width: 400, data: filled })
  assert.ok(p.x > 500 && p.y > 500)
  assert.equal(Object.values(atlas.areas).filter((a) => a.change).length, 10)
  for (const f of Object.values(atlas.areas)) {
    if (f.change)
      assert.ok(f.change.x > 0 && f.change.x < 1000 && f.change.y > 0 && f.change.y < 1000 && f.change.text)
  }
  assert.ok(atlas.streets.every((s) => s.ask.endsWith('?')))
})
