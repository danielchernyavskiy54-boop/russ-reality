import type { PreviewRow } from '../Inventory'
import type { Testimonial } from '../testimonials'
import type { Security } from '../OfficeAccess'
import type { Site } from './scouting'
import type { CalendarConnection, ScheduleData } from './schedule'
import type { Partner, PartnerMailbox } from './partners'
export const stages = [
  'New',
  'Contacted',
  'Appointment',
  'Active',
  'Under contract',
  'Closed',
  'Lost',
  'Archived',
] as const
export const sides = ['Buyer', 'Seller', 'Unsure'] as const
export const intents = [...sides, 'Both'] as const
export const sources = [
  'Website',
  'Google',
  'Facebook',
  'Instagram',
  'Referral',
  'Phone',
  'Open house',
  'Other',
] as const
export const tasks = ['Follow-up', 'Appointment'] as const
export const touches = ['Call', 'Text', 'Email', 'Meeting'] as const
export const central = 'America/Chicago'
export const dayOf = (date: Date | string = new Date()) =>
  new Date(date).toLocaleDateString('sv-SE', { timeZone: central })
export const clockOf = (date = new Date()) =>
  dayOf(date) +
  'T' +
  date.toLocaleTimeString('en-GB', {
    timeZone: central,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
export type Side = (typeof sides)[number]
export type Intent = (typeof intents)[number]
export type Stage = (typeof stages)[number]
export type Person = {
  id: number
  name: string
  email: string
  phone: string
  source: string
  medium: string
  campaign: string
  created: string
  revision: number
}
export type Deal = {
  id: number
  person: number
  side: Side
  stage: Stage
  property: string
  loopUrl?: string | null
  value: number | null
  gross: number | null
  split: number
  referral: number
  fees: number
  closeDate: string
  paid: string
  created: string
  revision: number
}
// Only a signed-in loop page. Invitation, file and signing links may contain access tokens.
export function dotloopUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 150) return null
  const match =
    /^https:\/\/(?:www\.)?dotloop\.com\/(my\/loop\/[1-9]\d{0,18}\/?|m\/loop\?viewId=[1-9]\d{0,18})$/.exec(
      value.trim(),
    )
  return match ? 'https://www.dotloop.com/' + match[1].replace(/\/$/, '') : null
}
export type Activity = {
  id: number
  person: number
  kind: string
  body: string
  byName: string
  created: string
  due: string
  done: string
}
export type Spend = { id: number; source: string; campaign: string; day: string; cents: number }
export type Story = {
  id: number
  deal: number
  title: string
  city: string
  kind: string
  description: string
  side: Side
  photo: string
  published: number
  revision: number
}
export type PublicStory = Pick<Story, 'title' | 'city' | 'kind' | 'description' | 'side' | 'photo'>
export type CRM = {
  sites: Site[]
  people: Person[]
  deals: Deal[]
  events: Activity[]
  spend: Spend[]
  stories: Story[]
  version: number
  alerts: {
    pushKey: string
    emailReady: boolean
    emailOn: boolean
    failed: number
    devices: string[]
    worker: boolean
  }
}
export type Workspace = CRM & {
  actor: string
  partners: Partner[]
  partnerMailbox: PartnerMailbox
  schedule: ScheduleData
  calendarConnection: CalendarConnection
  testimonials: Testimonial[]
  expires: number
  security: Security
  properties: PreviewRow[]
  canReviewPhoto?: boolean
}
export type Save = (path: string, input: object, done?: (result: Workspace) => void) => Promise<boolean>
export function isActive(d: Deal) {
  return !['Lost', 'Closed', 'Archived'].includes(d.stage)
}
export function net(d: Deal) {
  return d.gross == null ? null : d.gross - d.split - d.referral - d.fees
}
export function income(d: Deal) {
  return d.stage === 'Closed' && d.paid ? (net(d) ?? 0) : 0
}
export const usd = (cents: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100)
export const shortDate = (v: string) =>
  v
    ? new Date(v.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : 'No date'
export function when(due: string, today = dayOf()) {
  const date = due.slice(0, 10)
  const time = due.slice(11, 16)
  const hour = +time.slice(0, 2)
  return (
    (date === today ? 'Today' : shortDate(date)) +
    (time ? ' · ' + (hour % 12 || 12) + time.slice(2) + (hour < 12 ? ' AM' : ' PM') : '')
  )
}
export function stamp(v: string) {
  return when(clockOf(new Date(v)))
}
export function shiftDay(day: string, n: number) {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export function group<T>(items: T[], key: (v: T) => number) {
  const m = new Map<number, T[]>()
  for (const i of items) {
    const n = key(i)
    if (!m.has(n)) m.set(n, [])
    m.get(n)!.push(i)
  }
  return m
}
function isTouch(e: Activity) {
  return e.kind === 'Replied' || touches.some((k) => k === e.kind)
}
export function peopleView(crm: Pick<CRM, 'people' | 'events' | 'deals'>) {
  const deals = group(crm.deals, (d) => d.person)
  const events = group(crm.events, (a) => a.person)
  return crm.people.map((person) => {
    const history = events.get(person.id) || []
    const items = deals.get(person.id) || []
    const active = items.filter(isActive)
    const next = history.filter((e) => e.due && !e.done).sort((a, b) => a.due.localeCompare(b.due))
    const lastTouch = history.find(isTouch)
    const request = history.find((e) => e.kind === 'Inquiry' || e.kind === 'Lead')
    const unanswered =
      !!request &&
      request.id > (lastTouch?.id ?? 0) &&
      (!!active.length || (request.kind === 'Inquiry' && request.id === history[0]?.id))
    const labels = new Set((active.length ? active : items).map((d) => d.side))
    return {
      ...person,
      history,
      items,
      active,
      next,
      lastTouch,
      request,
      unanswered,
      label:
        labels.has('Buyer') && labels.has('Seller') ? 'Buyer + Seller' : Array.from(labels)[0] || 'Unsure',
    }
  })
}
export type Lead = ReturnType<typeof peopleView>[number]
export function summarize(crm: Pick<CRM, 'people' | 'deals' | 'events' | 'spend'>, from: string, to: string) {
  const within = (v: string) => !!v && v >= from && v <= to
  const created = (v: string) => within(dayOf(v))
  const contacts = crm.people.filter((p) => created(p.created))
  const closed = crm.deals.filter((d) => d.stage === 'Closed' && within(d.closeDate))
  const payments = crm.deals.filter((d) => d.stage === 'Closed' && within(d.paid))
  const pending = crm.deals.filter((d) => d.stage === 'Under contract')
  const outstanding = crm.deals.filter((d) => d.stage === 'Closed' && !d.paid)
  const appointments = crm.events.filter((e) => e.kind === 'Appointment' && within(e.due.slice(0, 10)))
  const costs = crm.spend.filter((s) => within(s.day))
  const history = group(crm.events, (a) => a.person)
  const replied = contacts.flatMap((p) => {
    const first = (history.get(p.id) || [])
      .filter((e) => isTouch(e) && dayOf(e.created) <= to)
      .sort((a, b) => a.created.localeCompare(b.created))[0]
    return first ? [Math.max(0, Date.parse(first.created) - Date.parse(p.created))] : []
  })
  const won = group(closed, (d) => d.person)
  const converted = contacts.filter((p) => won.get(p.id)?.some((d) => d.closeDate >= dayOf(p.created)))
  const volume = closed.reduce((sum, d) => sum + (d.value ?? 0), 0)
  const count = closed.length
  return {
    contacts,
    closed,
    payments,
    pending,
    outstanding,
    appointments,
    costs,
    converted,
    volume,
    received: payments.reduce((sum, d) => sum + income(d), 0),
    gross: closed.reduce((sum, d) => sum + (d.gross ?? 0), 0),
    deductions: closed.reduce((sum, d) => sum + d.split + d.referral + d.fees, 0),
    expected: [...pending, ...outstanding].reduce((sum, d) => sum + (net(d) ?? 0), 0),
    underContract: pending.reduce((sum, d) => sum + (d.value ?? 0), 0),
    average: count ? Math.round(volume / count) : null,
    days: count
      ? Math.round(
          closed.reduce(
            (sum, d) => sum + Math.max(0, Date.parse(d.closeDate) - Date.parse(dayOf(d.created))) / 86400000,
            0,
          ) / count,
        )
      : null,
    response: replied.length ? Math.round(replied.reduce((n, v) => n + v, 0) / replied.length / 60000) : null,
    replies: replied.length,
    conversion: contacts.length ? Math.round((1000 * converted.length) / contacts.length) / 10 : null,
  }
}

export function monthStart(date: string, offset = 0) {
  const v = new Date(date.slice(0, 7) + '-01T12:00:00Z')
  v.setUTCMonth(v.getUTCMonth() + offset)
  return v.toISOString().slice(0, 10)
}
export function moneyMonths(deals: Deal[], today: string, months = 6) {
  const paid = deals.filter((d) => d.stage === 'Closed' && d.paid)
  return Array.from({ length: months }, (_, i) => {
    const start = monthStart(today, i - months + 1)
    const list = paid.filter((d) => d.paid.slice(0, 7) === start.slice(0, 7))
    return { start, list, value: list.reduce((total, d) => total + income(d), 0) }
  })
}
export function agenda(people: Lead[], today: string) {
  const tasks = people
    .flatMap((p) => p.next.map((item) => ({ item, p })))
    .sort((a, b) => a.item.due.localeCompare(b.item.due))
  const due = tasks.filter(({ item }) => item.kind === 'Follow-up' && item.due.slice(0, 10) <= today)
  const meetings = tasks.filter(({ item }) => item.kind === 'Appointment' && item.due.startsWith(today))
  const overdue = tasks.filter(({ item }) => item.kind === 'Appointment' && item.due.slice(0, 10) < today)
  return {
    tasks,
    due,
    meetings,
    overdue,
    replies: people.filter((p) => p.unanswered).sort((a, b) => a.request!.id - b.request!.id),
  }
}

export type Summary = ReturnType<typeof summarize>
export function breakdown(report: Summary, people: Person[], byCampaign: boolean) {
  const byId = new Map(people.map((p) => [p.id, p]))
  const key = (p: { source: string; campaign: string }) =>
    byCampaign ? p.source + ' · ' + (p.campaign || 'Untagged') : p.source
  const rows = [
    ...new Set([
      ...report.contacts.map(key),
      ...report.closed.map((d) => key(byId.get(d.person)!)),
      ...report.payments.map((d) => key(byId.get(d.person)!)),
      ...report.costs.map(key),
    ]),
  ]
  return rows
    .map((label) => {
      const contacts = report.contacts.filter((p) => key(p) === label)
      const closed = report.closed.filter((d) => key(byId.get(d.person)!) === label)
      const payments = report.payments.filter((d) => key(byId.get(d.person)!) === label)
      const earned = payments.reduce((n, d) => n + income(d), 0)
      const costs = report.costs.filter((p) => key(p) === label)
      const spent = costs.length ? costs.reduce((n, s) => n + s.cents, 0) : null
      return {
        label,
        contacts,
        closed,
        payments,
        earned,
        spent,
        perLead: spent && contacts.length ? Math.round(spent / contacts.length) : null,
        perClose: spent && closed.length ? Math.round(spent / closed.length) : null,
      }
    })
    .sort((a, b) => b.contacts.length - a.contacts.length || b.earned - a.earned)
}
export function intervals(from: string, to: string) {
  const span = Math.ceil((Date.parse(to) - Date.parse(from)) / 86400000) + 1
  if (!Number.isFinite(span) || span <= 0) return []
  const count = span <= 14 ? span : span <= 70 ? Math.ceil(span / 7) : 0
  const bins = []
  if (count) {
    const step = span <= 14 ? 1 : 7
    for (let i = 0; i < count; i++) {
      const start = shiftDay(from, i * step),
        end = shiftDay(start, step - 1)
      bins.push({ start, end: end < to ? end : to, label: shortDate(start) })
    }
  } else {
    const stride = span > 366 * 2 ? Math.ceil(span / 365) : span > 366 ? 2 : 1
    let start = from
    while (start <= to) {
      const end = shiftDay(monthStart(start, stride), -1)
      bins.push({
        start,
        end: end < to ? end : to,
        label: shortDate(start).split(' ')[0] + (span > 366 ? ' ’' + start.slice(2, 4) : ''),
      })
      start = shiftDay(end, 1)
    }
  }
  return bins
}
