import { matches, money, type Home } from './data.ts'
import { defaults, estimate, type Loan } from './math.ts'

export const kinds = [
  'Single-family home',
  'Townhome or condo',
  'New construction',
  'Home with acreage',
  'Investment property',
  'Still deciding',
]
export const priorities = [
  'Lower payments',
  'More living space',
  'Acreage',
  'Garage space',
  'Newer construction',
  'Flexible',
]
export const timeline = [
  'Within a month',
  'In 1–3 months',
  'In 3–6 months',
  'Later this year',
  'Just exploring',
]
export const stages = ['Preapproved', 'Talking with a lender', 'Need a starting point', 'Prefer to skip']
export const modes = ['Monthly payment', 'Purchase price', 'Cash purchase', 'Not sure yet'] as const
export type Buyer = {
  city: string
  kind: string
  mode: (typeof modes)[number] | ''
  limit: string
  funds: string
  unknownFunds: boolean
  help: boolean
  stage: string
  timing: string
  wants: string[]
  terms: Loan
}
export function newBuyer(): Buyer {
  return {
    city: '',
    kind: '',
    mode: '',
    limit: '',
    funds: '',
    unknownFunds: false,
    help: false,
    stage: '',
    timing: '',
    wants: [],
    terms: { ...defaults, price: 250000, percent: 5 },
  }
}
export function termsFor(a: Buyer, price: number, hoa = a.terms.hoa): Loan {
  const percent = a.mode === 'Cash purchase' ? 100 : a.terms.percent
  return { ...a.terms, price, hoa, percent, mi: percent >= 20 ? 0 : a.terms.mi }
}
// At fixed percentages and fixed costs both estimates are linear in price.
// Check the last dollar against the forward calculation before displaying a cap.
export function budget(a: Buyer, hoa = a.terms.hoa) {
  const monthly = a.mode === 'Monthly payment' ? Number(a.limit) : Infinity
  const price = ['Purchase price', 'Cash purchase'].includes(a.mode) && a.limit ? Number(a.limit) : Infinity
  const available = a.unknownFunds || !a.funds ? Infinity : Number(a.funds)
  const example = termsFor(a, 1, hoa)
  const fixed = example.tax / 12 + example.insurance / 12 + example.mi + hoa
  const perDollar = estimate(example).pi
  const paymentCap = perDollar > 0 ? (monthly - fixed) / perDollar : Infinity
  const upfront = (example.percent + example.closing) / 100
  const cashCap = upfront > 0 ? available / upfront : Infinity
  let cap = Math.max(0, Math.floor(Math.min(price, paymentCap, cashCap) + 1e-7))
  if (Number.isFinite(cap) && cap > 0) {
    const m = estimate(termsFor(a, cap, hoa))
    if (m.monthly > monthly + 1e-7 || m.cash > available + 1e-7 || cap > price) cap--
  }
  const amount = Number.isFinite(cap) ? cap : a.terms.price
  const terms = termsFor(a, amount, hoa)
  return {
    cap,
    terms,
    cost: estimate(terms),
    reason: !Number.isFinite(cap)
      ? 'Example price'
      : cashCap < Math.min(price, paymentCap)
        ? 'Limited by upfront cash'
        : paymentCap < price
          ? 'Based on your monthly limit'
          : 'Your price limit',
  }
}
export function matchingHomes(a: Buyer, homes: Home[]) {
  const filters = new URLSearchParams()
  const specificCity = a.city !== 'Still exploring'
  if (a.kind === kinds[0]) filters.set('type', 'House')
  if (a.kind === kinds[2]) filters.set('f0', '1')
  if (a.kind === kinds[3]) filters.set('land', '1')
  if (a.kind === kinds[4]) filters.set('f1', '1')
  const wants = (i: number) => a.wants.includes(priorities[i])
  const rank = (h: Home) =>
    (wants(0) ? -estimate(termsFor(a, h.price, h.hoa)).monthly / 1000 : 0) +
    (wants(1) ? h.area / 2000 : 0) +
    (wants(2) ? h.land / 2 : 0) +
    (wants(3) ? h.garage / 2 : 0) +
    (wants(4) ? (h.year - 2000) / 20 : 0)
  return homes
    .filter(
      (h) =>
        (!specificCity || a.city === h.city) &&
        matches(h, filters) &&
        (a.kind !== kinds[1] || h.type > 0) &&
        h.price <= budget(a, h.hoa).cap,
    )
    .sort((x, y) => rank(y) - rank(x) || x.price - y.price)
}
export function describeBuyer(a: Buyer) {
  const { cap } = budget(a)
  return {
    general: { Area: a.city, Property: a.kind, Timing: a.timing, Priorities: a.wants.join(', ') },
    privateDetails: {
      Budget: a.limit
        ? money(Number(a.limit)) +
          (a.mode === 'Monthly payment'
            ? ' per month'
            : a.mode === 'Cash purchase'
              ? ' cash purchase'
              : ' price limit')
        : a.mode,
      ...(a.funds && !a.unknownFunds ? { 'Cash for purchase': money(Number(a.funds)) } : {}),
      ...(a.mode === 'Cash purchase'
        ? {}
        : {
            ...(a.stage === stages[3] ? {} : { Financing: a.stage }),
            ...(a.help ? { Question: 'Interested in down payment help' } : {}),
          }),
      ...(Number.isFinite(cap) && cap > 0 ? { 'Illustrative price ceiling': money(cap) } : {}),
    },
  }
}
