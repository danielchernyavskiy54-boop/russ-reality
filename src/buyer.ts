import { matches, money, type Home } from './data.ts'
import { defaults, estimate, monthlyFixed, type Loan } from './math.ts'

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
  fundsUse: 'total' | 'down'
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
    fundsUse: 'total',
    unknownFunds: false,
    help: false,
    stage: '',
    timing: '',
    wants: [],
    terms: { ...defaults },
  }
}
export function termsFor(a: Buyer, price: number, hoa = a.terms.hoa): Loan {
  const percent = a.mode === 'Cash purchase' ? 100 : a.terms.percent
  return { ...a.terms, price, hoa, percent }
}
// For a given down payment and closing-cost percentage, cash and principal
// payments scale with price. Do not let a cash shortfall change the user's goal.
export function budget(a: Buyer, hoa = a.terms.hoa) {
  const cash = a.mode === 'Cash purchase'
  const byPayment = a.mode === 'Monthly payment'
  const monthly = byPayment ? Number(a.limit) : Infinity
  const maxPrice = (cash || a.mode === 'Purchase price') && a.limit ? Number(a.limit) : Infinity
  const available = a.unknownFunds || !a.funds ? Infinity : Number(a.funds)
  const downOnly = !cash && a.fundsUse === 'down'
  const example = termsFor(a, 1, hoa)
  const fixed = monthlyFixed(example)
  const pi = estimate(example).pi
  const factor = (example.percent + (downOnly ? 0 : example.closing)) / 100
  // Protect whole-dollar boundaries from floating point error, then check
  // the forward estimate before returning a purchasable search price.
  const floor = (n: number) => Math.max(0, Math.floor(n + 1e-7))
  const paymentCap = pi > 0 ? floor((monthly - fixed) / pi) : Infinity
  const target = Math.min(paymentCap, maxPrice)
  const cashCap = factor > 0 ? floor(available / factor) : Infinity
  let cap = Math.min(target, cashCap)
  if (Number.isFinite(cap) && cap > 0) {
    const m = estimate(termsFor(a, cap, hoa))
    if (m.monthly > monthly + 1e-7 || (downOnly ? m.down : m.cash) > available + 1e-7 || cap > maxPrice)
      cap--
  }
  const terms = termsFor(a, Number.isFinite(cap) ? cap : a.terms.price, hoa)
  const goalTerms = Number.isFinite(target) && target > 0 ? termsFor(a, target, hoa) : null
  const goal = goalTerms ? estimate(goalTerms) : null
  const shortfall = goal ? Math.max(0, (downOnly ? goal.down : goal.cash) - available) : 0
  return {
    cap,
    terms,
    cost: estimate(terms),
    available,
    fixed,
    target,
    goalTerms,
    goal,
    cashCap,
    shortfall,
    downOnly,
  }
}
export function paymentForHome(h: Home, plan?: Buyer) {
  const terms = termsFor(plan ?? newBuyer(), h.price, h.hoa)
  return { terms, ...estimate(terms) }
}
export function fitsLimits(a: Buyer, h: Home) {
  return h.price <= budget(a, h.hoa).cap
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
        fitsLimits(a, h),
    )
    .sort((x, y) => rank(y) - rank(x) || x.price - y.price)
}
export function describeBuyer(a: Buyer) {
  const { cap, downOnly, terms, cost } = budget(a)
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
      ...(a.funds && !a.unknownFunds
        ? { [downOnly ? 'Down payment budget' : 'Total cash for purchase']: money(Number(a.funds)) }
        : {}),
      ...(a.mode === 'Cash purchase'
        ? {}
        : {
            ...(a.stage === stages[3] ? {} : { Financing: a.stage }),
            ...(a.help ? { Question: 'Interested in down payment help' } : {}),
          }),
      ...(Number.isFinite(cap) && cap > 0
        ? {
            'Example search price': money(cap),
            'Monthly estimate': money(cost.monthly),
            'Upfront estimate': money(cost.cash),
          }
        : {}),
      'Cost assumptions':
        (a.mode === 'Cash purchase'
          ? 'Cash purchase'
          : +terms.percent.toFixed(3) + '% down, ' + terms.rate + '% fixed for ' + terms.years + ' years') +
        ', ' +
        terms.closing +
        '% closing costs',
      'Monthly cost inputs':
        money(terms.tax / 12) +
        ' property tax, ' +
        money(terms.insurance / 12) +
        ' home insurance, ' +
        money(cost.mi) +
        ' mortgage insurance, ' +
        money(terms.hoa) +
        ' HOA',
    },
  }
}
