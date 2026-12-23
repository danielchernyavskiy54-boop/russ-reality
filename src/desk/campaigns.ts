// The public form remembers source / medium / campaign only. Keep the codes stable
// after printing. A later campaign must use a new code so late payments stay here.
import { income, type CRM } from './model.ts'
import { base } from '../data.ts'

// Google checks access to the property. Never append campaign, contact or session data.
export const searchPerformance =
  'https://search.google.com/search-console/performance/search-analytics?resource_id=' +
  encodeURIComponent(base + '/')

export const channels = [
  {
    name: 'Google Ads',
    budget: 30000,
    source: 'Google',
    medium: 'cpc',
    offers: [
      { code: 'search_net_v1', name: 'Compare offers', path: '/sell#proceeds' },
      { code: 'search_price_v1', name: 'Home price review', path: '/valuation' },
    ],
  },
  {
    name: 'Facebook',
    budget: 10000,
    source: 'Facebook',
    medium: 'paid_social',
    offers: [{ code: 'fb_net_v1', name: 'Compare offers', path: '/sell#proceeds' }],
  },
  {
    name: 'Handouts',
    budget: 6000,
    source: 'Website',
    medium: 'print',
    offers: [
      { code: 'paper_net_v1', name: 'Seller proceeds', path: '/sell#proceeds' },
      { code: 'paper_bill_v1', name: 'New-build taxes', path: '/financing' },
      { code: 'paper_lot_v1', name: 'Land questions', path: '/contact' },
    ],
  },
  {
    name: 'Local events',
    budget: 4000,
    source: 'Website',
    medium: 'event',
    offers: [{ code: 'field_intro_v1', name: 'Talk with Russ', path: '/contact' }],
  },
] as const
export type Channel = (typeof channels)[number]
export type Offer = Channel['offers'][number]
export const pilotCap = channels.reduce((n, item) => n + item.budget, 0)
export function campaignURL(channel: Channel, code: string) {
  const offer = channel.offers.find((o) => o.code === code)
  if (!offer) throw new Error('Unknown campaign')
  const url = new URL(offer.path, base)
  url.searchParams.set('utm_source', channel.source.toLowerCase())
  url.searchParams.set('utm_medium', channel.medium)
  url.searchParams.set('utm_campaign', offer.code)
  return url.href
}

export type Figures = {
  spend: number | null
  leads: number
  held: number
  closed: number
  received: number | null
}
export function combine(rows: Figures[]): Figures {
  // Absence of a spend entry is different from knowing a channel cost nothing.
  const sum = (key: 'spend' | 'received') =>
    rows.some((r) => r[key] !== null) ? rows.reduce((n, r) => n + (r[key] ?? 0), 0) : null
  return {
    spend: sum('spend'),
    received: sum('received'),
    leads: rows.reduce((n, r) => n + r.leads, 0),
    held: rows.reduce((n, r) => n + r.held, 0),
    closed: rows.reduce((n, r) => n + r.closed, 0),
  }
}
export function costPerMeeting(r: Figures) {
  return r.spend !== null && r.held > 0 ? Math.round(r.spend / r.held) : null
}

// Attribute by the CRM's first recorded source, over the whole life of this test.
// A logged Meeting is a completed conversation. Calendars, task completion,
// general phone calls, contracts and payments are not substitutes for it.
export function pilotResults(data: Pick<CRM, 'people' | 'spend' | 'deals' | 'events'>) {
  const met = new Set(data.events.filter((e) => e.kind === 'Meeting').map((e) => e.person))
  return channels.flatMap((channel) =>
    channel.offers.map((offer) => {
      const matches = (row: { source: string; campaign: string }) =>
        channel.source === row.source && offer.code === row.campaign
      const people = data.people.filter(matches)
      const ids = new Set(people.map((p) => p.id))
      const consultations = people.filter((p) => met.has(p.id))
      const deals = data.deals.filter((d) => ids.has(d.person) && d.stage === 'Closed')
      const payments = deals.filter((d) => d.paid && d.gross !== null)
      const costs = data.spend.filter(matches)
      const figures: Figures = {
        spend: costs.length ? costs.reduce((n, e) => n + e.cents, 0) : null,
        leads: people.length,
        held: consultations.length,
        closed: deals.length,
        received: payments.length ? payments.reduce((n, d) => n + income(d), 0) : null,
      }
      return { code: offer.code, people, consultations, deals, payments, figures }
    }),
  )
}
export type PilotRow = ReturnType<typeof pilotResults>[number]
