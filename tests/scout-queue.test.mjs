import test from 'node:test'
import assert from 'node:assert/strict'
import { draftFor } from '../src/desk/scouting.ts'
import { lotDraft, parcelPin } from '../src/desk/region.ts'
import { emptyNotes } from '../src/desk/research.ts'
import { nextTasks, remainingLots, suggestedStreets } from '../src/desk/scoutQueue.ts'
import base from '../server/scout-data/nixa.json' with { type: 'json' }
import research from '../server/scout-data/research.json' with { type: 'json' }

const atlas = { ...base, research }
const road = atlas.streets.find((s) => s.id === 'turtle')
const lots = atlas.research.land.filter((l) => l.street === road.id)
const today = '2026-12-20'
const make = (id, other = {}) => ({ ...draftFor(), id, updated: today, title: 'Test ' + id, ...other })

test('priority streets rank actual two-month permit totals, then change, then remaining lots', () => {
  const list = suggestedStreets(atlas, [])
  assert.equal(list.length, 13)
  assert.equal(
    list.reduce((sum, r) => sum + r.remaining, 0),
    142,
  )
  assert.deepEqual(
    list.slice(0, 3).map((r) => [r.street.name, r.recent, r.previous, r.remaining]),
    [
      ['E Turtle Rock Rd', 11, 4, 15],
      ['E Hayston Ave', 8, 0, 18],
      ['S Wheaton Hills Dr', 7, 6, 13],
    ],
  )
  for (const r of list)
    assert.equal(
      remainingLots(atlas, [], r.street.name).filter((row) => row.street.id === r.street.id).length,
      r.remaining,
    )
  assert.deepEqual(suggestedStreets(base, []), [])
})
test('already saved, finished, do-not-contact, manually typed and map-pinned lots leave the suggestions', () => {
  const saved = lots.map((lot, i) => make(i, lotDraft(lot, road)))
  saved[0].done = true
  saved[1].study.doNotContact = true
  saved[2] = make(2, {
    title: saved[2].title.replace('E Turtle Rock Rd', 'East Turtle Rock Road') + ', MO 65714',
  })
  saved[3] = make(3, { pin: parcelPin(atlas, lots[3]).point })
  const filtered = suggestedStreets(atlas, saved.slice(0, 4))
  assert.equal(filtered[0].remaining, 11)
  assert.equal(remainingLots(atlas, saved, 'Turtle Rock').length, 0)
  assert.equal(suggestedStreets(atlas, saved)[0].street.name, 'E Hayston Ave')
  const blockedStreet = make(101, { ...draftFor(road), study: { ...emptyNotes, doNotContact: true } })
  assert.equal(remainingLots(atlas, [blockedStreet], 'Turtle Rock').length, 0)
  assert.equal(
    remainingLots(
      atlas,
      [make(3, { title: lots[0].number + ' E Turtle Rock Rd, Springfield' })],
      'Turtle Rock',
    ).length,
    15,
  )
})

test('due work comes before permits and unfinished reviews without reviving duplicate, deferred or blocked sites', () => {
  const task = { step: 'Check county records' }
  const saved = [
    make(1, { due: today }),
    make(2, { ...task, due: '2026-12-18' }),
    make(3, { ...task, due: '2026-12-21' }),
    make(4, { ...task, done: true, due: '2026-12-01' }),
    make(5, { ...task, study: { ...emptyNotes, doNotContact: true }, title: '321 Sample Lane, Nixa' }),
    make(6, { ...task, due: today, title: '321 Sample Ln, Nixa' }),
    make(7, {
      ...task,
      study: {
        ...emptyNotes,
        county: 'Greene',
        owner: 'Example',
        record: 'Recorded deed',
        parcel: 'TEST',
        checked: today,
      },
    }),
    make(8, { ...task }),
    make(9, { step: 'Check site condition' }),
    make(10, {
      step: 'Check site condition',
      study: { ...emptyNotes, observed: today, observation: 'No visible issue' },
    }),
    make(11, { ...draftFor(road), study: { ...emptyNotes, watchThrough: 8 } }),
    make(12, { ...draftFor(atlas.streets[4]), study: { ...emptyNotes, watchThrough: 10 } }),
    make(13, { ...task, title: '5 North Example Road, Nixa' }),
    make(14, { ...task, title: '5 N Example Rd, Nixa', due: today }),
  ]
  const result = nextTasks(atlas, saved, today)
  assert.deepEqual(
    result.map((r) => r.site.id),
    [2, 14, 1, 11, 9, 8],
  )
  assert.equal(result[0].section, 'records')
  assert.equal(result[3].pending, 11)
  assert.equal(result[4].section, 'condition')
  assert.equal(saved[0].id, 1)
})

test('a typed address gets a useful next step, an arbitrary landmark stays in Saved', () => {
  const tasks = nextTasks(
    atlas,
    [make(2, { title: 'Corner at park' }), make(1, { title: '22 Sample Ave, Springfield' })],
    today,
  )
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0].site.id, 1)
  assert.equal(tasks[0].section, 'records')
})
