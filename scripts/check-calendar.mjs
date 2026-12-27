import assert from 'node:assert/strict'
import { checkOffice } from './check-office.mjs'
import { clients, changeClients } from '../server/clients.mjs'
import { changeSchedule } from '../server/schedule.mjs'
import { changePartner } from '../server/partners.mjs'
import { dayOf, shiftDay } from '../src/desk/model.ts'
import { readFileSync } from 'node:fs'

const crm = clients()
const today = dayOf()
const local = (kind, title, n, time, duration, more = {}) =>
  changeSchedule(crm, 'Russ', 'add', {
    kind,
    title,
    day: shiftDay(today, n),
    time,
    duration,
    repeat: 'Once',
    until: '',
    reminder: time ? 15 : 900,
    notes: 'Fixture notes for the private office',
    person: null,
    partner: null,
    location: '',
    amount: null,
    ...more,
  })
changeClients(crm, 'Russ', 'person', {
  name: 'Sample buyer',
  phone: '4175550180',
  intent: 'Buyer',
  source: 'Phone',
})
changeClients(crm, 'Russ', 'activity', {
  person: 1,
  kind: 'Appointment',
  body: 'Discuss first offer',
  due: today + 'T10:00',
})
changePartner(crm, 'Danny', 'add', {
  name: 'Sample builder',
  email: 'office@example.invalid',
  guide: 'buy-and-sell',
})
local('Open house', 'Nixa open house', 0, '13:00', 120)
local('Call', 'Check on financing', 0, '16:30', 15, { person: 1 })
local('Advertising', 'Facebook review', -4, '09:30', 30, { repeat: 'Weekly' })
local('Showing', 'Buyer tour', 2, '11:00', 90)
local('Closing', 'Closing day', 3, '09:00', 60)
local('Subscription', 'Listing software', -6, '', 0, { amount: 3800, repeat: 'Monthly' })
local('Call', 'Builder meeting', -9, '14:00', 60, { partner: 1 })
local('Showing', 'Walkthrough', -12, '11:15', 60)
const calls = []
const box = { connected: false, configured: false, sender: '', clientId: '' }
const calendar = {
  status: () => box,
  call: async (_, input) => {
    assert.equal(input.kind, 'sync')
    calls.push(input)
    return { added: input.events.length, removed: 0, updated: 0, partial: false, conflicts: 0 }
  },
}
await checkOffice(
  { crm, calendar, tab: 'calendar', shots: process.env.CALENDAR_SHOTS },
  async ({ page, click, visible, fit, snap }) => {
    await visible('Google Calendar')
    await page.evaluate(() => document.fonts.ready)
    await snap('desktop')
    for (const w of [1600, 1440, 1110, 1001, 940, 901, 868, 810, 768, 720, 430, 390, 355, 320]) await fit(w)
    await fit(390)
    await click('Week')
    await snap('phone')
    await click('Next week')
    await click('Previous week')
    await click('Month')
    const row = (text) => page.locator('.rc-row').filter({ hasText: text }).first()
    const close = async () => click('Close panel')
    const panel = page.getByRole('dialog')
    const select = async (name, value) => page.locator('dialog select[name=' + name + ']').selectOption(value)
    const fill = async (name, value) => page.locator('dialog input[name=' + name + ']').fill(value)
    await row('Nixa open house').click()
    const google = page.getByRole('link', { name: 'Add to Google Calendar' })
    assert.match(await google.getAttribute('href'), /action=TEMPLATE/)
    assert.doesNotMatch(decodeURIComponent(await google.getAttribute('href')), /Nixa|Fixture notes/)
    await panel.getByRole('checkbox').check()
    assert.match(await google.getAttribute('href'), /Nixa/)
    await snap('copy')
    await close()
    await click('Subscription')
    await fill('title', 'Website renewal')
    await fill('amount', '35.50')
    await snap('add')
    await click('Save event')
    await row('Website renewal').click()
    await click('Mark paid')
    await row('Website renewal').filter({ hasText: 'Paid' }).waitFor()
    await click('Next month')
    await click('Previous month')
    await page.locator('.rc-dates button').filter({ hasText: 'Today' }).click()
    await click('Add event')
    await select('kind', 'Call')
    await fill('title', 'Call with builder')
    await fill('time', '13:30')
    await select('link', 'partner-1')
    await panel.getByText(/Overlaps Nixa/).waitFor()
    await fill('time', '17:00')
    assert.equal(await panel.getByText(/Overlaps/).count(), 0)
    await click('Save event')
    await row('Call with builder').waitFor()
    await click('Agenda')
    await page.getByLabel('Calendar filter').selectOption('Calls')
    assert.equal(await row('Nixa open house').count(), 0)
    await row('Call with builder').click()
    await click('Open partner')
    await page.getByRole('heading', { name: 'Sample builder' }).waitFor()
    await page.locator('.rp-business .rr-task').filter({ hasText: 'Call with builder' }).click()
    await click('Edit event')
    await fill('title', 'Confirmed call')
    await click('Save changes')
    await page.locator('.rp-business .rr-task').filter({ hasText: 'Confirmed call' }).waitFor()
    await click('Calendar')
    await row('Sample buyer').click()
    await click('Reschedule')
    await panel.locator('input[type=datetime-local]').fill(today + 'T11:30')
    await click('Save new time')
    await row('Sample buyer').filter({ hasText: '11:30 AM' }).waitFor()
    await click('Google Calendar')
    await visible('Your work calendar')
    assert.equal(await panel.getByText('Review sync').count(), 0)
    const download = page.waitForEvent('download')
    await click('Download calendar (.ics)')
    const ics = readFileSync(await (await download).path(), 'utf8')
    assert.match(ics, /BEGIN:VCALENDAR/)
    assert.doesNotMatch(ics, /Sample buyer|Nixa|Confirmed call|Fixture notes|35.50/)
    await close()
    assert.equal(calls.length, 0)
    Object.assign(box, {
      connected: true,
      configured: true,
      sender: 'test@example.invalid',
      clientId: 'fake.apps.googleusercontent.com',
    })
    await page.reload()
    await fit(320)
    await click('Google Calendar')
    await click('Review sync')
    await visible('Sync now')
    assert.equal(calls.length, 0)
    await click('Sync now')
    await panel.getByText(/Last sync/).waitFor()
    assert.equal(calls.length, 1)
    assert.doesNotMatch(JSON.stringify(calls), /Sample buyer|Nixa|Confirmed call|Fixture notes/)
    await close()
    await click('More')
    await click('Reports')
    await click('Marketing')
    await click('Schedule ad')
    await visible('Planned budget ($, optional)')
    await close()
    await click('Listings')
    await click('Schedule open house')
    assert.equal(await panel.locator('[name=kind]').inputValue(), 'Open house')
    await close()
    assert.equal(crm.prepare('SELECT count(*) AS n FROM outbox').get().n, 0)
    assert.equal(crm.prepare('SELECT count(*) AS n FROM spend').get().n, 0)
    console.log(
      'Office Calendar passed. 14 widths, passkeys, scheduling, payments, CRM, partners, ads, open houses, Google draft, ICS privacy and simulated sync.',
    )
  },
)
