import { money } from './data.ts'

export type SellingPlan = {
  city: string
  kind: string
  beds: string
  baths: string
  size: string
  condition: string
  updates: string[]
  timing: string
  priority: string
  buying: string
}
export const emptySale: SellingPlan = {
  city: '',
  kind: '',
  beds: '',
  baths: '',
  size: '',
  condition: '',
  updates: [],
  timing: '',
  priority: '',
  buying: '',
}
export type SaleFields = { price: string; payoff: string; fees: string; closing: string; credits: string }
export type AlternativeOffer = Pick<SaleFields, 'price' | 'credits'>
export const emptyAlternative: AlternativeOffer = { price: '', credits: '' }
export const emptyProceeds: SaleFields = { price: '', payoff: '', fees: '', closing: '', credits: '' }

// Fees are negotiated amounts in dollars. A blank cost is unknown, never
// silently represented as a seller's actual cost of zero.
export function proceeds(s: SaleFields) {
  const hasPrice = +s.price > 0
  const loan = +s.payoff
  const expenses = +s.fees + +s.closing + +s.credits
  const complete =
    hasPrice && Object.values(s).every((x) => x.trim() !== '' && Number.isFinite(+x) && +x >= 0)
  const net = +s.price - loan - expenses
  return { hasPrice, expenses, complete, net, positive: complete && net > 0 }
}
export function compareOffer(s: SaleFields, alternative: AlternativeOffer) {
  const first = proceeds(s)
  const second = proceeds({ ...s, ...alternative })
  if (!first.complete || !second.complete) return null
  return { net: second.net, difference: second.net - first.net }
}
export function proceedsSummary(s: SaleFields, alternative = emptyAlternative) {
  const m = proceeds(s)
  if (!m.complete) return null
  const other = compareOffer(s, alternative)
  return {
    'Example sale price': money(+s.price),
    'Estimated payoff': money(+s.payoff),
    'Selling costs': money(m.expenses),
    'Estimated proceeds': money(m.net),
    ...(other
      ? {
          'Second offer price': money(+alternative.price),
          'Second offer credits and repairs': money(+alternative.credits),
          'Second offer net with the same fixed costs': money(other.net),
        }
      : {}),
  }
}
export function sellerSummary(s: SellingPlan): Record<string, string> {
  const land = s.kind === 'Land'
  return {
    Location: s.city,
    'Property type': s.kind,
    ...(!land ? { Bedrooms: s.beds, Bathrooms: s.baths } : {}),
    [land ? 'Lot size' : 'Living area']: s.size,
    Condition: s.condition,
    Updates: s.updates.join(', '),
    Timing: s.timing,
    Priority: s.priority,
    'Next purchase': s.buying,
  }
}
