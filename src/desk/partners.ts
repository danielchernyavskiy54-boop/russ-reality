import { dayOf, shiftDay, income, type Deal, type Person } from './model.ts'

export const stages = [
  'New',
  'Contacted',
  'Replied',
  'Interested',
  'Partner',
  'Not interested',
  'Archived',
  'Do not contact',
] as const
export type PartnerStage = (typeof stages)[number]
export const guides = {
  'prepare-to-sell': 'Getting ready for photos',
  'buy-and-sell': 'Buying while selling',
  'buying-acreage': 'Buying land in Missouri',
  'nixa-buyer-guide': 'Buying in Nixa',
  'ozark-buyer-guide': 'Buying in Ozark',
  'springfield-buyer-guide': 'Buying in Springfield',
  'first-home-cash-costs': 'Cash for a first home',
} as const
export type Guide = keyof typeof guides

export type Partner = {
  id: number
  name: string
  contact: string
  category: string
  email: string
  phone: string
  sourceUrl: string
  guide: Guide
  campaign: string
  stage: PartnerStage
  due: string
  revision: number
  draft: boolean
  replyDue: boolean
  sent: number
  received: number
  lastAt: string
  delivery: '' | 'Sending' | 'Uncertain' | 'Failed' | 'Sent'
  owner: string
  referrals: number[]
}
export type PartnerEvent = {
  id: number
  kind: 'Note' | 'Call' | 'Meeting' | 'Update' | 'Email' | 'Reply'
  at: string
  actor: string
  subject: string
  body: string
  status: Partner['delivery']
  address: string
}
export type PartnerDetail = {
  revision: number
  subject: string
  intro: string
  response: string
  draft: { subject: string; body: string } | null
  events: PartnerEvent[]
}
export type PartnerMailbox = {
  sender: string
  address: string
  connected: boolean
  configured: boolean
  enabled: boolean
  lastCheck: string
}

export function partnerLink(p: Pick<Partner, 'campaign' | 'guide'>) {
  return (
    'https://russrealty417.com/insights/' +
    p.guide +
    '?utm_source=local&utm_medium=email&utm_campaign=' +
    p.campaign
  )
}
export function signature(actor: string, office: string) {
  return [
    actor === 'Russ'
      ? 'Ruslan “Russ” Prisyazhnyuk · Real estate agent'
      : 'Danny · Website support for Ruslan “Russ” Prisyazhnyuk',
    'Russ direct · 417-501-5311 · russ@yourpropertyagency.com',
    'The Agency Real Estate · Brokerage · 417-507-2877',
    office || '[Brokerage mailing address pending]',
    '',
    'Real estate advertisement. Reply “stop” to opt out of future marketing emails from us.',
  ].join('\n')
}
export function introduction(p: Partner, detail: PartnerDetail, actor: string) {
  const sender =
    actor === 'Russ'
      ? 'I’m Russ with The Agency Real Estate in Nixa.'
      : 'I’m Danny. I work on the website for Russ Prisyazhnyuk, an agent with The Agency Real Estate in Nixa.'
  return [
    p.contact ? 'Hi ' + p.contact + ',' : 'Hello,',
    sender + (detail.intro ? ' ' + detail.intro : ''),
  ].join('\n\n')
}
export function followUpDate(day = dayOf()) {
  let left = 5
  while (left) {
    day = shiftDay(day, 1)
    const weekday = new Date(day + 'T12:00Z').getUTCDay()
    if (weekday !== 0 && weekday !== 6) left--
  }
  return day
}
export const inactive = (stage: PartnerStage) =>
  ['Archived', 'Do not contact', 'Not interested'].includes(stage)
export const needsReview = (p: Partner) => p.delivery === 'Uncertain' || p.delivery === 'Sending'
export const dueNow = (p: Partner, today: string) => !!p.due && p.due <= today && !inactive(p.stage)

// A manual referral does not replace the website's original campaign in Reports.
// Each person and each of their deals contribute to at most one partner here.
export function partnerResults(partners: Partner[], people: Person[], deals: Deal[]) {
  const explicit = new Map(partners.flatMap((p) => p.referrals.map((id) => [id, p.id] as const)))
  const campaigns = new Map(partners.map((p) => [p.campaign, p.id]))
  const totals = new Map(partners.map((p) => [p.id, { leads: [] as Person[], closed: 0, earned: 0 }]))
  const matched = new Map<number, number>()
  for (const person of people) {
    const partner = explicit.get(person.id) ?? campaigns.get(person.campaign)
    if (partner) {
      matched.set(person.id, partner)
      totals.get(partner)!.leads.push(person)
    }
  }
  for (const deal of deals) {
    const row = totals.get(matched.get(deal.person) ?? 0)
    if (row && deal.stage === 'Closed') {
      row.closed++
      row.earned += income(deal)
    }
  }
  return { totals, matched }
}
