import { central, clockOf, isActive, net, shiftDay, type Workspace } from './model.ts'
import { inactive } from './partners.ts'

export const calendarKinds = [
  'Call',
  'Appointment',
  'Follow-up',
  'Showing',
  'Open house',
  'Inspection',
  'Closing',
  'Advertising',
  'Payment',
  'Subscription',
  'Other',
] as const
export const repeats = ['Once', 'Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'] as const
export const reminders = [-1, 0, 15, 30, 60, 900, 1440, 9540, 10080] as const
export type CalendarKind = (typeof calendarKinds)[number]
export type ScheduleEntry = {
  id: number
  revision: number
  kind: CalendarKind
  title: string
  day: string
  time: string
  duration: number
  repeat: (typeof repeats)[number]
  until: string
  reminder: number
  location: string
  notes: string
  amount: number | null
  person: number | null
  partner: number | null
  actor: string
}
export type CalendarSeed = Partial<
  Pick<ScheduleEntry, 'title' | 'kind' | 'day' | 'time' | 'person' | 'partner' | 'location'>
>
export type ScheduleData = {
  entries: ScheduleEntry[]
  marks: { entry: number; day: string; status: 'Done' | 'Skipped' }[]
}
export type CalendarConnection = {
  configured: boolean
  connected: boolean
  email: string
  lastSync: string
  lastResult: string
}
export type Schedule = Pick<
  Workspace,
  'people' | 'deals' | 'events' | 'partners' | 'sites' | 'spend' | 'schedule'
>
export type Source = 'entry' | 'task' | 'closing' | 'commission' | 'partner' | 'site' | 'spend'
export type Occurrence = {
  key: string
  day: string
  time: string
  duration: number
  kind: CalendarKind | 'Partner' | 'Scout' | 'Commission' | 'Ad spend'
  title: string
  extra?: string
  source: Source
  id: number
  person?: number | null
  partner?: number | null
  reminder: number
  amount?: number | null
  done?: boolean
  entry?: ScheduleEntry
}
export const bill = (k: string) => k === 'Payment' || k === 'Subscription'
export const validDay = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^(?:19|20|21)\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s
export const validTime = (s: unknown): s is string =>
  typeof s === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)
export const dateText = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day + 'T12:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
export const timeText = (time: string) =>
  time ? (Number(time.slice(0, 2)) % 12 || 12) + time.slice(2) + (time < '12' ? ' AM' : ' PM') : 'All day'

// All local date arithmetic is on calendar days, independent of the browser's time zone.
const localFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: central,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export function centralInstant(day: string, time: string) {
  if (!validDay(day) || !validTime(time)) return null
  const wall = day + 'T' + time
  // Central daylight time is UTC-5. Pick the earlier occurrence on a fall-back fold.
  for (const hours of [5, 6]) {
    const instant = new Date(Date.parse(wall + ':00Z') + hours * 3600000)
    if (localFormat.format(instant).replace(' ', 'T') === wall) return instant
  }
  return null
}
const monthIndex = (day: string) => +day.slice(0, 4) * 12 + +day.slice(5, 7) - 1
export function shiftMonth(day: string, by: number) {
  const n = monthIndex(day) + by
  const last = new Date(Date.UTC(Math.floor(n / 12), (n % 12) + 1, 0))
  last.setUTCDate(Math.min(+day.slice(8), last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}
export function monthDays(day: string) {
  const first = day.slice(0, 7) + '-01'
  const start = shiftDay(first, -new Date(first + 'T12:00Z').getUTCDay())
  const end = shiftMonth(first, 1)
  return Array.from({ length: shiftDay(start, 35) >= end ? 35 : 42 }, (_, i) => shiftDay(start, i))
}
export function occurs(entry: Pick<ScheduleEntry, 'day' | 'repeat' | 'until'>, day: string) {
  if (day < entry.day || (entry.until && day > entry.until)) return false
  if (day === entry.day || entry.repeat === 'Daily') return true
  if (entry.repeat === 'Once') return false
  if (entry.repeat === 'Weekly') return (Date.parse(day) - Date.parse(entry.day)) % 604800000 === 0
  const months = monthIndex(day) - monthIndex(entry.day)
  const interval = { Monthly: 1, Quarterly: 3, Yearly: 12 }[entry.repeat]
  return months % interval === 0 && shiftMonth(entry.day, months) === day
}

export function scheduleWindow(data: Schedule, from: string, to: string) {
  if (!validDay(from) || !validDay(to) || from > to || Date.parse(to) - Date.parse(from) > 366 * 86400000)
    return []
  const list: Occurrence[] = []
  const names = new Map(data.people.map((p) => [p.id, p.name]))
  const businesses = new Map((data.partners || []).map((p) => [p.id, p.name]))
  const between = (day: string) => day >= from && day <= to
  function add(
    source: Source,
    id: number,
    at: string,
    kind: Occurrence['kind'],
    title: string,
    more: Partial<Occurrence> = {},
  ) {
    const day = at.slice(0, 10)
    if (!between(day)) return
    const time = at.slice(11, 16)
    list.push({
      source,
      id,
      key: source + '-' + id,
      day,
      time,
      kind,
      title,
      duration: time ? (kind === 'Appointment' ? 60 : 15) : 0,
      reminder: time ? 15 : 900,
      ...more,
    })
  }
  for (const a of data.events) {
    if (a.due && (a.kind === 'Follow-up' || a.kind === 'Appointment'))
      add('task', a.id, a.due, a.kind, names.get(a.person) || a.kind, {
        person: a.person,
        extra: a.body,
        done: !!a.done,
      })
  }
  for (const d of data.deals) {
    const title = names.get(d.person) || d.side
    if (d.closeDate && (isActive(d) || d.stage === 'Closed'))
      add('closing', d.id, d.closeDate, 'Closing', title, {
        person: d.person,
        extra: d.property,
        done: d.stage === 'Closed',
      })
    if (d.stage === 'Closed' && d.paid)
      add('commission', d.id, d.paid, 'Commission', title, { person: d.person, amount: net(d), done: true })
  }
  for (const p of data.partners || [])
    if (p.due && !inactive(p.stage))
      add('partner', p.id, p.due, 'Partner', p.name, { partner: p.id, extra: 'Follow up' })
  for (const s of data.sites || [])
    if (s.due && !s.done) add('site', s.id, s.due, 'Scout', s.title, { extra: s.step })
  for (const r of data.spend)
    add('spend', r.id, r.day, 'Ad spend', r.source, { extra: r.campaign, amount: r.cents, done: true })
  const marks = new Map((data.schedule?.marks || []).map((m) => [m.entry + '|' + m.day, m.status]))
  for (const e of data.schedule?.entries || []) {
    if (e.day > to || (e.until && e.until < from) || (e.repeat === 'Once' && e.day < from)) continue
    const end = e.repeat === 'Once' ? e.day : e.until && e.until < to ? e.until : to
    for (let day = e.day > from ? e.day : from; day <= end; day = shiftDay(day, 1)) {
      if (!occurs(e, day)) continue
      const status = marks.get(e.id + '|' + day)
      if (status === 'Skipped') continue
      // A recurring 2:30 AM moves to 3:30 AM for the missing spring hour only.
      const time = e.time && !centralInstant(day, e.time) ? '03' + e.time.slice(2) : e.time
      add('entry', e.id, day, e.kind, e.title, {
        key: 'entry-' + e.id + (e.repeat === 'Once' ? '' : '-' + day),
        entry: e,
        time,
        duration: e.duration,
        reminder: e.reminder,
        person: e.person,
        partner: e.partner,
        amount: e.amount,
        done: status === 'Done',
        extra: [e.person ? names.get(e.person) : e.partner ? businesses.get(e.partner) : '', e.location]
          .filter((v) => v && !e.title.includes(v))
          .join(' · '),
      })
    }
  }
  return list.sort(
    (a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.key.localeCompare(b.key),
  )
}
// Scan the date-sorted agenda once, tracking the event with the latest end.
// This keeps full months of repeating appointments cheap to render on a phone.
export function overlapKeys(items: Occurrence[]) {
  const keys = new Set<string>()
  let latest: { key: string; end: number } | undefined
  for (const i of items) {
    if (i.done || !i.time) continue
    const start = centralInstant(i.day, i.time)?.getTime()
    if (start === undefined) continue
    if (latest && latest.end > start) {
      keys.add(latest.key)
      keys.add(i.key)
    }
    const end = start + i.duration * 60000
    if (!latest || end > latest.end) latest = { key: i.key, end }
  }
  return keys
}
export function collides(row: Occurrence, items: Occurrence[]) {
  if (!row.time || row.done) return []
  const start = centralInstant(row.day, row.time)?.getTime()
  if (!start) return []
  return items.filter((item) => {
    if (!item.time || item.done || item.key === row.key) return false
    const other = centralInstant(item.day, item.time)?.getTime()
    return !!other && other < start + row.duration * 60000 && start < other + item.duration * 60000
  })
}
export function endsAt(item: Occurrence) {
  const start = centralInstant(item.day, item.time)
  return start ? clockOf(new Date(start.getTime() + item.duration * 60000)) : ''
}
export const officeDay = (day: string) => 'https://russrealty417.com/admin?tab=calendar&day=' + day
const compact = (s: string) => s.replace(/[-:]/g, '').replace(/\.\d{3}/, '')
// Only this projection can leave the office. Even a user-supplied title stays private by default.
export function googleEvent(item: Occurrence, titles = false) {
  const instant = item.time ? centralInstant(item.day, item.time) : null
  if (item.time && !instant) throw Error('Check the Central time for this event.')
  const when = instant
    ? {
        start: { dateTime: instant.toISOString(), timeZone: central },
        end: {
          dateTime: new Date(instant.getTime() + item.duration * 60000).toISOString(),
          timeZone: central,
        },
      }
    : { start: { date: item.day }, end: { date: shiftDay(item.day, 1) } }
  return {
    summary: item.kind + ' · ' + (titles ? item.title : 'Russ Realty'),
    description: 'Open the private schedule\n' + officeDay(item.day),
    ...when,
    visibility: 'private',
    transparency: instant ? 'opaque' : 'transparent',
    reminders: {
      useDefault: false,
      overrides: item.reminder < 0 ? [] : [{ method: 'popup', minutes: item.reminder }],
    },
  }
}
export function googleLink(item: Occurrence, titles = false) {
  const e = googleEvent(item, titles)
  const dates = [e.start, e.end].map((v) => compact(v.date ?? v.dateTime!)).join('/')
  return (
    'https://calendar.google.com/calendar/r/eventedit?' +
    new URLSearchParams({
      action: 'TEMPLATE',
      text: e.summary,
      details: e.description,
      dates,
      stz: central,
      etz: central,
    }).toString()
  )
}
const foldLine = (line: string) => {
  let n = 0,
    result = ''
  const encoder = new TextEncoder()
  for (const c of line) {
    const size = encoder.encode(c).length
    if (n + size > 75) {
      result += '\r\n '
      n = 1
    }
    result += c
    n += size
  }
  return result
}
const escapeIcs = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
export function calendarFile(items: Occurrence[], titles = false, at = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Russ Realty Group//Office//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Russ Realty',
  ]
  for (const item of items) {
    if (item.done) continue
    const event = googleEvent(item, titles)
    const field = (k: string, v: typeof event.start) =>
      k + (v.date ? ';VALUE=DATE:' + compact(v.date) : ':' + compact(v.dateTime!))
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + item.key + '@russrealty417.com',
      'DTSTAMP:' + compact(at.toISOString()),
      field('DTSTART', event.start),
      field('DTEND', event.end),
      'CLASS:PRIVATE',
      'SUMMARY:' + escapeIcs(event.summary),
      'DESCRIPTION:' + escapeIcs(event.description),
      'TRANSP:' + event.transparency.toUpperCase(),
    )
    if (item.reminder >= 0)
      lines.push(
        'BEGIN:VALARM',
        'TRIGGER:-PT' + item.reminder + 'M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Russ Realty reminder',
        'END:VALARM',
      )
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n'
}
