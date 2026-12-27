import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, chmodSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clients, deskData, changeClients } from '../server/clients.mjs'
import { changePartner } from '../server/partners.mjs'
import { changeSchedule } from '../server/schedule.mjs'
import {
  centralInstant,
  shiftMonth,
  monthDays,
  occurs,
  googleEvent,
  googleLink,
  calendarFile,
  collides,
  overlapKeys,
  scheduleWindow,
} from '../src/desk/schedule.ts'
import { dayOf, shiftDay } from '../src/desk/model.ts'
import {
  calendarActions,
  calendarScopes,
  calendarClient,
  calendarStatus,
} from '../server/calendar-client.mjs'
import { grantFile } from '../server/google-client.mjs'
import { relayServer } from '../server/google-relay.mjs'
import { calendarStore, googleCalendarService } from '../server/calendar-google.mjs'

const standard = {
  kind: 'Call',
  title: 'Private appointment',
  person: null,
  partner: null,
  location: 'Private location',
  notes: 'Never share this note',
  amount: null,
  day: '2027-01-31',
  time: '12:30',
  duration: 30,
  repeat: 'Once',
  until: '',
  reminder: 15,
}
function fixture(t) {
  const db = clients()
  t.after(() => db.close())
  const view = () => deskData(db, 'Russ')
  const edit = (action, fields) => changeSchedule(db, 'Russ', action, fields)
  const add = (fields = {}) => edit('add', { ...standard, ...fields })
  return {
    db,
    view,
    edit,
    add,
    window: (from = '2027-01-01', to = '2027-04-30') => scheduleWindow(view(), from, to),
  }
}
test('Calendar combines existing CRM dates without duplicating leads, appointments, spending or partner follow-ups', (t) => {
  const { db, view, window } = fixture(t)
  const crm = (act, b) => changeClients(db, 'Russ', act, b)
  crm('person', { name: 'One lead', phone: '4175550100', email: '', intent: 'Buyer', source: 'Referral' })
  crm('activity', { person: 1, kind: 'Appointment', body: 'One', due: '2027-02-01T11:00' })
  crm('activity', { person: 1, kind: 'Follow-up', body: 'Two', due: '2027-02-01T13:00' })
  db.prepare('UPDATE deals SET closeDate=? WHERE id=1').run('2027-03-05')
  changePartner(db, 'Russ', 'add', {
    name: 'A business',
    email: 'friend@example.invalid',
    guide: 'buy-and-sell',
  })
  changePartner(db, 'Russ', 'plan', { id: 1, revision: 2, stage: 'Interested', due: '2027-02-02' })
  db.prepare('INSERT INTO spend(source,campaign,day,cents) VALUES(?,?,?,?)').run(
    'Facebook',
    'winter',
    '2027-02-04',
    500,
  )
  const data = view()
  data.sites = [{ id: 7, title: 'Research', step: 'Ask', due: '2027-01-01', done: 0 }]
  assert.deepEqual(
    scheduleWindow(data, '2027-01-01', '2027-05-31').map((x) => x.kind),
    ['Scout', 'Appointment', 'Follow-up', 'Partner', 'Ad spend', 'Closing'],
  )
  crm('reschedule', { id: 2, original: '2027-02-01T11:00', due: '2027-02-02T09:00' })
  crm('cancel', { id: 3, original: '2027-02-01T13:00' })
  assert.equal(window().find((i) => i.source === 'task').time, '09:00')
  crm('complete', { id: 2, original: '2027-02-02T09:00' })
  db.prepare("UPDATE deals SET stage='Closed', paid='2027-03-07'").run()
  assert.equal(window().filter((x) => !x.done).length, 1)
  assert.equal(window().at(-1).kind, 'Commission')
  assert.equal(view().people.length, 1)
  assert.equal(view().schedule.entries.length, 0)
})
test('Recurrence anchors, leap years, skipped dates and one payment at a time', (t) => {
  const { view, add, window, edit } = fixture(t)
  add({
    kind: 'Subscription',
    time: '',
    duration: 0,
    reminder: 900,
    amount: 3500,
    repeat: 'Monthly',
    until: '2027-04-30',
  })
  assert.deepEqual(
    window().map((x) => x.day),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'],
  )
  const first = view().schedule.entries[0]
  edit('mark', { id: 1, revision: 1, day: '2027-01-31', status: 'Done' })
  assert.throws(() => edit('remove', first), { status: 409 })
  edit('mark', { id: 1, revision: 2, day: '2027-03-31', status: 'Skipped' })
  assert.deepEqual(
    window().map((x) => !!x.done),
    [true, false, false],
  )
  assert.equal(window('2027-05-01', '2027-05-31').length, 0)
  assert.equal(view().spend.length, 0)
  assert.equal(view().events.length, 0)
  edit('mark', { id: 1, revision: 3, day: '2027-01-31', status: 'Open' })
  assert.throws(() => edit('edit', { ...view().schedule.entries[0], day: '2027-01-21' }), { status: 409 })
  assert.equal(window()[0].done, false)
  edit('remove', view().schedule.entries[0])
  assert.deepEqual(view().schedule, { entries: [], marks: [] })
  assert.equal(shiftMonth('2028-02-29', 12), '2029-02-28')
  assert(occurs({ ...first, repeat: 'Quarterly' }, '2027-04-30'))
  assert(occurs({ ...standard, day: '2028-02-29', repeat: 'Yearly' }, '2032-02-29'))
  assert.equal(monthDays('2027-05-28').length, 42)
})
test('Calendar validation, stale edits, contact deletion, and scheduled events never triggering outgoing messages', (t) => {
  const { db, add, edit, view } = fixture(t)
  for (const change of [
    { day: '2027-02-29' },
    { reminder: 1 },
    { time: '25:30' },
    { time: '', duration: 20 },
    { day: '2027-03-14', time: '02:30' },
    { title: 'injected\nBEGIN:VEVENT' },
    { duration: 2 },
    { partner: 1 },
    { kind: 'Payment', amount: -1 },
    { repeat: 'Weekly', until: '2027-01-01' },
    { person: 2 },
    { kind: 'Open House' },
  ])
    assert.throws(() => add(change))
  assert.equal(view().schedule.entries.length, 0)
  changeClients(db, 'Russ', 'person', {
    name: 'One lead',
    phone: '4175550120',
    intent: 'Seller',
    source: 'Phone',
  })
  add({ person: 1 })
  const original = view().schedule.entries[0]
  edit('edit', { ...original, time: '16:00' })
  assert.throws(() => edit('edit', original), { status: 409 })
  assert.throws(() => edit('mark', { id: 1, revision: 2, day: '2027-02-03', status: 'Done' }))
  assert.equal(view().schedule.entries[0].revision, 2)
  assert.equal(db.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
  changeClients(db, 'Danny', 'forget', view().people[0])
  assert.equal(view().schedule.entries.length, 0)
})
test('Central time, overlapping events, DST transitions, exclusive end dates and safe Google and ICS copies', (t) => {
  const { add, window } = fixture(t)
  assert.equal(centralInstant('2027-01-20', '09:00').toISOString(), '2027-01-20T15:00:00.000Z')
  assert.equal(centralInstant('2027-07-20', '09:00').toISOString(), '2027-07-20T14:00:00.000Z')
  assert.equal(centralInstant('2027-11-07', '01:30').toISOString(), '2027-11-07T06:30:00.000Z')
  assert.equal(centralInstant('2027-03-14', '02:30'), null)
  add({ repeat: 'Weekly', day: '2027-03-07', time: '02:30', until: '2027-03-21' })
  assert.deepEqual(
    window().map((i) => i.time),
    ['02:30', '03:30', '02:30'],
  )
  add({ kind: 'Open house', title: 'Montréal, \\ 🏡; '.repeat(6), time: '12:40' })
  add({ time: '13:10' })
  add({ kind: 'Subscription', amount: 99999, time: '', duration: 0, reminder: 900 })
  add({ time: '12:45' })
  const [allDay, first, second, third] = window()
  assert.deepEqual(
    collides(first, window()).map((i) => i.id),
    [5],
  )
  assert.deepEqual(
    [...overlapKeys(window())].sort(),
    window()
      .filter((i) => collides(i, window()).length)
      .map((i) => i.key)
      .sort(),
  )
  assert.equal(second.time, '12:45')
  assert.equal(third.time, '13:10')
  const url = new URL(googleLink(first))
  assert.equal(url.origin, 'https://calendar.google.com')
  assert.equal(url.searchParams.get('dates'), '20270131T184000Z/20270131T191000Z')
  assert.equal(new URL(googleLink(allDay)).searchParams.get('dates'), '20270131/20270201')
  const copy = googleEvent(first)
  assert.equal(copy.visibility, 'private')
  assert.equal(copy.reminders.overrides[0].method, 'popup')
  assert(!Object.hasOwn(copy, 'attendees'))
  assert(!Object.hasOwn(copy, 'location'))
  const ics = calendarFile(window())
  assert.doesNotMatch(
    ics + JSON.stringify(copy) + url.href,
    /Montr|Private location|Never share|99999|ATTENDEE|METHOD:REQUEST|mailto:/,
  )
  assert.match(ics, /DTEND;VALUE=DATE:20270201/)
  const labelled = calendarFile([first], true)
  assert(labelled.split('\r\n').every((l) => Buffer.byteLength(l) <= 75))
  assert.match(labelled.replaceAll('\r\n ', ''), /Montréal\\, \\\\ 🏡\\;/)
  assert(!labelled.includes('�'))
})

function mockCalendar(t) {
  const dir = mkdtempSync(join(tmpdir(), 'rr-private-calendar-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const credentials = { client_id: 'fake.apps.googleusercontent.com', client_secret: 'fixture' }
  const from = 'danny@example.invalid'
  const user = 'Danny'
  const secret = join(dir, grantFile(user, from, credentials.client_id))
  const vault = {
    load: () => readFileSync(secret, 'utf8'),
    store: (_, __, token) => writeFileSync(secret, token, { mode: 0o600 }),
    remove: () => rmSync(secret),
  }
  const box = { configured: true, connected: true, clientId: credentials.client_id, sender: from }
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({ accounts: { Danny: from }, clientId: credentials.client_id }),
    { mode: 0o600 },
  )
  const api = { calls: [], data: new Map(), failNext: false, profile: from }
  const request = async (url, init) => {
    const u = new URL(url)
    assert.equal(init.redirect, 'error')
    if (u.origin === 'https://oauth2.googleapis.com') {
      assert.equal(u.pathname, '/token')
      return Response.json({
        access_token: 'fixture',
        refresh_token: 'offline-fake',
        scope: calendarScopes.join(' '),
      })
    }
    if (u.origin === 'https://openidconnect.googleapis.com')
      return Response.json({ email_verified: true, email: api.profile })
    assert.equal(u.origin, 'https://www.googleapis.com')
    assert.equal(init.headers.Authorization, 'Bearer fixture')
    const body = init.body ? JSON.parse(init.body) : null
    api.calls.push({ url, method: init.method, body })
    if (u.pathname === '/calendar/v3/calendars') {
      assert.equal(init.method, 'POST')
      assert.equal(body.timeZone, 'America/Chicago')
      return Response.json({ id: 'office@group.calendar.google.com' })
    }
    assert(u.pathname.startsWith('/calendar/v3/calendars/office%40group.calendar.google.com/events'))
    if (init.method !== 'GET') assert.equal(u.searchParams.get('sendUpdates'), 'none')
    if (body) assert(!('attendees' in body || 'location' in body || 'attachments' in body))
    const id = body?.id || u.pathname.split('/').at(-1)
    const prior = api.data.get(id)
    if (init.method === 'GET') return prior ? Response.json(prior) : Response.json({}, { status: 404 })
    if (init.method === 'POST' && prior) return Response.json({}, { status: 409 })
    if (init.method !== 'POST' && init.headers['If-Match'] !== prior.etag)
      return Response.json({}, { status: 412 })
    if (init.method === 'DELETE') {
      api.data.delete(id)
      return new Response(null, { status: 204 })
    }
    const row = { ...body, id, etag: '"' + api.calls.length + '"' }
    api.data.set(id, row)
    if (api.failNext) {
      api.failNext = false
      throw Error('Simulated dropped response')
    }
    return Response.json(row)
  }
  const start = () => googleCalendarService({ credentials, vault, storage: calendarStore(dir), request })
  return { start, box, dir, user, api, from }
}
test('Calendar OAuth stays separate, validates the sender and only syncs a fresh single-use, actor-bound preview', async (t) => {
  const { db, add, view } = fixture(t)
  const { dir, user, api, start, from } = mockCalendar(t)
  const relay = relayServer(dir, start(), '/calendar')
  const socket = join(dir, 'calendar.sock')
  await new Promise((r) => relay.listen(socket, r))
  chmodSync(socket, 0o600)
  t.after(() => relay.close())
  const client = calendarClient(dir)
  const session = { actor: user }
  const handle = calendarActions(db, client, view)
  const action = (a, b = {}) => handle(session, a, b, () => true)
  assert.equal(calendarStatus(db, client, 'Russ').configured, false)
  assert.equal(calendarStatus(db, client, user).connected, false)
  await assert.rejects(action('sync', {}), { status: 409 })
  async function consent() {
    const u = new URL((await action('connect')).url)
    assert.equal(u.origin, 'https://accounts.google.com')
    assert.equal(u.searchParams.get('scope'), calendarScopes.join(' '))
    assert(!u.href.includes('gmail'))
    assert.equal(u.searchParams.get('code_challenge_method'), 'S256')
    return { state: u.searchParams.get('state'), code: 'fixture-code' }
  }
  const bad = await consent()
  await assert.rejects(action('authorize', { ...bad, state: 'unrelated' }), { status: 403 })
  api.profile = 'wrong@example.invalid'
  await assert.rejects(action('authorize', await consent()), { status: 403 })
  api.profile = from
  const grant = await consent()
  await action('authorize', grant)
  await assert.rejects(action('authorize', grant), { status: 403 })
  assert.equal(calendarStatus(db, client, user).connected, true)
  assert.equal(api.calls.length, 0)
  const day = dayOf()
  add({ day })
  add({ day: shiftDay(day, 90) })
  const reviewed = await action('preview', { titles: false })
  assert.equal(reviewed.count, 1)
  assert.equal(api.calls.length, 0)
  add({ kind: 'Payment', day, amount: 59999 })
  await assert.rejects(action('sync', { token: reviewed.token, titles: false }), { status: 409 })
  const next = await action('preview', { titles: false })
  await assert.rejects(action('sync', { ...next, titles: true }), { status: 409 })
  const request = { ...(await action('preview', { titles: false })), titles: false }
  await action('sync', request)
  await assert.rejects(action('sync', request), { status: 409 })
  assert.equal(api.data.size, 2)
  assert.equal(api.calls.length, 3)
  assert.doesNotMatch(
    JSON.stringify(api.calls),
    /59999|Private appointment|Private location|Never share|@example.invalid/,
  )
  assert.equal(readdirSync(dir).filter((f) => f.endsWith('.calendar.json')).length, 1)
  assert.match(calendarStatus(db, client, user).lastResult, /2 added/)
  await action('disconnect')
  assert(!calendarStatus(db, client, user).connected)
  assert.equal(api.data.size, 2)
})
test('Dedicated calendar safely recovers interrupted inserts, moves or removes owned items and leaves Google edits alone', async (t) => {
  const { add, window } = fixture(t)
  const { start, box, user, api, from, dir } = mockCalendar(t)
  add()
  const row = window()[0]
  const service = start()
  await service(user, box, { kind: 'link', code: 'not-a-real-code', verifier: 'local', from })
  const sync = (events, serviceInstance = service) =>
    serviceInstance(user, box, {
      kind: 'sync',
      from,
      start: '2027-01-01',
      through: '2027-03-31',
      events: events.map((x) => ({ key: x.key, day: x.day, event: googleEvent(x) })),
    })
  api.failNext = true
  await assert.rejects(sync([row]), /Simulated dropped/)
  assert.equal((await sync([row], start())).added, 1)
  assert.equal(api.data.size, 1)
  assert.equal((await sync([row])).added, 0)
  assert.equal((await sync([{ ...row, time: '15:15' }])).updated, 1)
  const original = [...api.data.values()][0]
  original.etag = '"edited-in-google"'
  assert.equal((await sync([row])).conflicts, 1)
  assert.equal((await sync([])).conflicts, 1)
  assert.equal(api.data.size, 1)
  const state = calendarStore(dir).load(user, box)
  assert.doesNotMatch(JSON.stringify(state), /Private appointment|Private location|Never share|access_token/)
  original.etag = Object.values(state.records)[0].etag
  assert.equal((await sync([])).removed, 1)
  assert.equal(api.data.size, 0)
  assert.equal(api.calls.filter((c) => c.url.endsWith('calendars')).length, 1)
})
