import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clients,
  changeClients,
  clientVersion,
  deskData,
  publicTestimonials,
  publicTestimonialFeed,
} from '../server/clients.mjs'
import { isTestimonialFeed, quoteLimit, nameLimit, cityLimit } from '../src/testimonials.ts'

const quote = { quote: 'Layout fixture', role: 'Buyer', byline: 'Tester', city: '' }
const publish = { ...quote, publish: true, approved: true }

function setup(t) {
  const db = clients()
  t.after(() => db.close())
  return {
    db,
    save: (fields, action = 'testimonial') => changeClients(db, 'Russ', action, fields),
    staff: () => deskData(db, 'Russ').testimonials,
    website: () => publicTestimonials(db).map((row) => ({ ...row })),
  }
}

test('a pre-existing CRM gets an empty testimonials library without converting leads into quotes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'russ-quote-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'fixture.db')
  const old = clients(file)
  try {
    changeClients(old, 'Danny', 'person', {
      name: 'Private fixture',
      phone: '4175550100',
      intent: 'Buyer',
      source: 'Phone',
    })
    old.exec('DROP TABLE testimonials')
  } finally {
    old.close()
  }
  const db = clients(file)
  try {
    assert.equal(deskData(db, 'Russ').people[0].name, 'Private fixture')
    assert.deepEqual(publicTestimonials(db), [])
    assert.deepEqual(publicTestimonialFeed(db), { quotes: [], examples: false })
    changeClients(db, 'Russ', 'testimonial', publish)
    changeClients(db, 'Danny', 'testimonial', { ...quote, quote: 'Private draft', publish: false })
  } finally {
    db.close()
  }
  const reopened = clients(file)
  t.after(() => reopened.close())
  assert.ok(!('testimonialDisplay' in deskData(reopened, 'Danny')))
  assert.equal(publicTestimonialFeed(reopened).examples, false)
  assert.equal(deskData(reopened, 'Russ').testimonials.length, 2)
  assert.deepEqual(
    publicTestimonials(reopened).map((row) => ({ ...row })),
    [quote],
  )
})

test('a name and pasted review publish and edit without messages, contacts or a client profile', (t) => {
  const { db, save, staff, website } = setup(t)
  const review = {
    byline: '  Test A.  ',
    quote: '  First line.\r\n\r\n' + 'Details. '.repeat(105),
    publish: true,
    approved: true,
  }
  save(review)
  assert.deepEqual(website(), [
    { byline: 'Test A.', quote: review.quote.trim().replaceAll('\r\n', '\n'), role: 'Client', city: '' },
  ])
  const [{ id, revision }] = staff()
  save({ ...review, id, revision, byline: 'Test B.', quote: 'Edited text' })
  assert.deepEqual(website(), [{ byline: 'Test B.', quote: 'Edited text', role: 'Client', city: '' }])
  assert.equal(staff().length, 1)
  assert.equal(staff()[0].revision, revision + 1)
  assert.throws(() => save({ ...review, id, revision }), { status: 409 })
  assert.equal(website()[0].quote, 'Edited text')
  for (const table of ['outbox', 'people', 'receipts', 'events'])
    assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
})

test('old example preferences are ignored, including after the final review is hidden', (t) => {
  const { db, staff, save } = setup(t)
  db.exec(
    'CREATE TABLE testimonial_display(id INTEGER, examples INTEGER, revision INTEGER); INSERT INTO testimonial_display VALUES (1,1,1)',
  )
  assert.deepEqual(publicTestimonialFeed(db), { quotes: [], examples: false })
  assert.throws(() => save({ examples: true, revision: 1 }, 'testimonial-examples'), { status: 404 })
  save({ quote: 'Private draft', publish: false })
  for (let i = 1; i <= 11; i++) save({ ...publish, quote: 'Review ' + i })
  assert.equal(publicTestimonialFeed(db).quotes.length, 11)
  assert.equal(isTestimonialFeed(publicTestimonialFeed(db)), true)
  for (const item of staff().filter((row) => row.position !== null)) save(item, 'hide-testimonial')
  assert.deepEqual(publicTestimonialFeed(db), { quotes: [], examples: false })
  assert.equal(staff().length, 12)
})

test('the client validates the review feed and rejects missing names, malformed text and private contact details', (t) => {
  const { db, save } = setup(t)
  assert.equal(isTestimonialFeed(publicTestimonialFeed(db)), true)
  assert.equal(isTestimonialFeed({ quotes: [{ byline: 'Test', quote: 'Sample' }] }), true)
  for (const item of [
    null,
    {},
    { byline: 'One' },
    { quote: 'Text' },
    { byline: '   ', quote: 'Text' },
    { byline: 'One', quote: 12 },
    { ...quote, quote: 'a'.repeat(quoteLimit + 1) },
    { ...quote, quote: 'example@example.invalid' },
  ])
    assert.equal(isTestimonialFeed({ quotes: [quote, item] }), false)
  for (const malformed of [null, {}, [], { quotes: true }]) assert.equal(isTestimonialFeed(malformed), false)
  assert.throws(() => save({ ...publish, byline: '  ' }), { status: 400 })
  assert.throws(() => save({ quote: 'Sample', publish: true, approved: true }), { status: 400 })
  assert.deepEqual(publicTestimonials(db), [])
})

test('only explicitly approved quotes go public, and attribution metadata stays in the office', (t) => {
  const { save, staff, website, db } = setup(t)
  const forged = { ...publish, position: 4, approvedBy: 'Danny', approvedAt: 'yesterday', revision: 99 }
  save({ ...forged, publish: false })
  const [draft] = staff()
  assert.equal(draft.approvedAt, null)
  assert.equal(draft.approvedBy, null)
  assert.equal(draft.position, null)
  assert.equal(draft.revision, 1)
  assert.deepEqual(website(), [])
  const version = clientVersion(db)
  for (const approved of [undefined, false, 'true', 1]) {
    assert.throws(() => save({ ...draft, publish: true, approved }), { status: 400 })
  }
  assert.equal(clientVersion(db), version)
  save({ ...forged, id: draft.id, revision: 1 })
  const [onSite] = staff()
  assert.equal(onSite.position, 1)
  assert.equal(onSite.approvedBy, 'Russ')
  assert.ok(Number.isFinite(Date.parse(onSite.approvedAt)))
  assert.deepEqual(website(), [quote])
  assert.throws(() => save({ ...onSite, quote: 'Unconfirmed change', publish: true }), { status: 400 })
  assert.throws(() => save(onSite, 'remove-testimonial'), { status: 400 })
  assert.deepEqual(website(), [quote])
  save({ ...onSite, approved: true, publish: true, byline: '  Fixture   ', city: 'Nixa' })
  assert.deepEqual(website(), [{ ...quote, byline: 'Fixture', city: 'Nixa' }])
  save(staff()[0], 'hide-testimonial')
  const [hidden] = staff()
  assert.deepEqual(website(), [])
  assert.equal(hidden.approvedBy, null)
  assert.equal(hidden.approvedAt, null)
  assert.throws(() => save({ ...onSite, publish: true, approved: true }), { status: 409 })
  assert.throws(() => save({ ...hidden, publish: true }), { status: 400 })
  save(hidden, 'remove-testimonial')
  assert.deepEqual(staff(), [])
  assert.throws(() => save({ ...hidden, approved: true, publish: true }), { status: 404 })
})

test('ten quotes can be featured, moved across gaps and hidden without exposing drafts or overwriting another edit', (t) => {
  const { save, staff, website, db } = setup(t)
  for (let i = 1; i <= 10; i++) save({ ...publish, quote: 'Fixture ' + i })
  save({ ...quote, publish: false })
  const [first, second, third, fourth] = staff()
  const move = (item, direction, neighbor) =>
    save({ ...item, direction, neighbor: neighbor.id }, 'move-testimonial')
  save(second, 'hide-testimonial')
  const version = clientVersion(db)
  assert.throws(() => move(first, 'down', second), { status: 409 })
  assert.throws(() => move(first, 'down', fourth), { status: 409 })
  assert.throws(() => move(staff().at(-1), 'up', first), { status: 400 })
  assert.equal(clientVersion(db), version)
  move(third, 'up', first)
  assert.throws(() => save(first, 'hide-testimonial'), { status: 409 })
  assert.throws(() => move(third, 'down', first), { status: 409 })
  assert.equal(staff()[0].revision, third.revision + 1)
  assert.equal(staff()[1].revision, first.revision + 1)
  assert.deepEqual(
    website().map((row) => row.quote),
    [3, 1, 4, 5, 6, 7, 8, 9, 10].map((n) => 'Fixture ' + n),
  )
  move(staff()[0], 'down', staff()[1])
  save({ ...staff().find((t) => t.id === second.id), approved: true, publish: true })
  assert.deepEqual(
    website().map((row) => row.quote),
    [1, 3, 4, 5, 6, 7, 8, 9, 10, 2].map((n) => 'Fixture ' + n),
  )
  const last = staff()[9]
  assert.throws(() => move(last, 'first', staff()[1]), { status: 409 })
  move(last, 'first', staff()[0])
  assert.deepEqual(
    website().map((row) => row.quote),
    [2, 1, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => 'Fixture ' + n),
  )
  assert.equal(staff()[10].position, null)
  assert.equal(staff()[10].revision, 1)
})

test('invalid quotes and contact details never reach the public feed', (t) => {
  const { save, staff, website } = setup(t)
  for (const fields of [
    { quote: '  ' },
    { quote: 'x'.repeat(quoteLimit + 1) },
    { byline: 'x'.repeat(nameLimit + 1) },
    { city: 'x'.repeat(cityLimit + 1) },
    { byline: 'two\nlines' },
    { role: 'Agent' },
    { publish: 'yes' },
    { byline: 'private@example.invalid' },
    { city: '(417) 555-0100' },
    { quote: 'HTTPS://example.invalid' },
  ])
    assert.throws(() => save({ ...publish, ...fields }), { status: 400 })
  assert.deepEqual(staff(), [])
  save({ ...quote, quote: 'Private draft with (417) 555-0100', publish: false })
  assert.deepEqual(website(), [])
  const limit = {
    ...quote,
    quote: 'x'.repeat(quoteLimit),
    byline: 'x'.repeat(nameLimit),
    city: 'x'.repeat(cityLimit),
  }
  save({ ...publish, ...limit })
  assert.deepEqual(website(), [limit])
})
