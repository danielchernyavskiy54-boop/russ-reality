import { matches, money, type Home } from './data.ts'
import { defaults, estimate, paymentBreakdown, maxPriceWhere, type Loan } from './math.ts'
import { planAmounts, planLoanAt, type PlanLoan } from './planCosts.ts'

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
  terms: PlanLoan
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
  return planLoanAt(a.terms, price, a.mode === 'Cash purchase', hoa)
}
function limitsFor(a: Buyer) {
  const cash = a.mode === 'Cash purchase'
  const monthly = a.mode === 'Monthly payment' ? Number(a.limit) : Infinity
  const maxPrice = (cash || a.mode === 'Purchase price') && a.limit ? Number(a.limit) : Infinity
  const available = a.unknownFunds || !a.funds ? Infinity : Number(a.funds)
  const downOnly = !cash && a.fundsUse === 'down'
  // Reducing the price below a fixed down payment would silently turn
  // a loan into an all-cash purchase. Flag a shortfall instead.
  const down = cash ? 0 : (a.terms.fixedDown ?? 0)
  const minimum = down + (downOnly ? 0 : (a.terms.fixedClosing ?? (down * a.terms.closing) / 100))
  const fixedGap = minimum > available + 1e-7
  return { monthly, maxPrice, available, downOnly, fixedGap }
}
function withinLimits(terms: Loan, limits: ReturnType<typeof limitsFor>) {
  if (limits.fixedGap || terms.price > limits.maxPrice) return false
  const m = estimate(terms)
  return m.monthly <= limits.monthly + 1e-7 && (limits.downOnly ? m.down : m.cash) <= limits.available + 1e-7
}
// Keep the monthly target independent of the cash the buyer has saved.
export function budget(a: Buyer, hoa = a.terms.hoa) {
  const limits = limitsFor(a)
  const { monthly, maxPrice, available, downOnly } = limits
  const example = termsFor(a, 0, hoa)
  // Fixed amounts and percentages can be mixed. Use the same forward
  // calculation as a listing, even when the loan crosses 20% down.
  const at = (price: number) => estimate(termsFor(a, price, hoa))
  const paymentCap = !Number.isFinite(monthly)
    ? Infinity
    : monthly <= 0
      ? 0
      : maxPriceWhere((price) => at(price).monthly <= monthly + 1e-7)
  const target = Math.min(paymentCap, maxPrice)
  const cashCap = limits.fixedGap
    ? 0
    : !Number.isFinite(available)
      ? Infinity
      : maxPriceWhere((price) => {
          const cost = at(price)
          return (downOnly ? cost.down : cost.cash) <= available + 1e-7
        })
  const cap = Math.min(target, cashCap)
  const terms = termsFor(a, Number.isFinite(cap) ? cap : a.terms.price, hoa)
  const goalTerms = Number.isFinite(target) && target > 0 ? termsFor(a, target, hoa) : null
  const goal = goalTerms ? estimate(goalTerms) : null
  const shortfall = goal ? Math.max(0, (downOnly ? goal.down : goal.cash) - available) : 0
  return {
    cap,
    terms,
    cost: estimate(terms),
    available,
    minimumMonthly:
      estimate(example).monthly + (!a.terms.fixedDown && example.percent < 20 ? (example.mi ?? 0) : 0),
    target,
    goalTerms,
    goal,
    cashCap,
    fixedGap: limits.fixedGap,
    shortfall,
    downOnly,
  }
}
export function paymentForHome(h: Home, plan?: Buyer) {
  const terms = termsFor(plan ?? newBuyer(), h.price, h.hoa)
  return { terms, ...estimate(terms) }
}
export function fitsLimits(a: Buyer, h: Home) {
  // The listing already has a price. Avoid a reverse calculation for each home.
  return withinLimits(termsFor(a, h.price, h.hoa), limitsFor(a))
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
  const { cap, downOnly, terms, cost, goal } = budget(a)
  const { down, closing } = planAmounts(a.terms)
  const parts = paymentBreakdown(!cap && goal ? goal : cost)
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
          : down + ' down, ' + terms.rate + '% fixed for ' + terms.years + ' years') +
        ', ' +
        closing +
        ' closing costs',
      'Monthly cost inputs':
        money(parts.tax) +
        ' property tax, ' +
        money(parts.insurance) +
        ' home insurance, ' +
        money(parts.mi) +
        ' mortgage insurance, ' +
        money(parts.hoa) +
        ' HOA',
    },
  }
}
