import { priced } from './amounts.ts'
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
export type SaleCost = 'fees' | 'closing' | 'credits'
export type SaleFields = {
  price: string
  payoff: string
  fees: string
  closing: string
  credits: string
  rates?: Partial<Record<SaleCost, number>>
}
export type AlternativeOffer = Pick<SaleFields, 'price' | 'credits'> & { creditRate?: number }
export const emptyAlternative: AlternativeOffer = { price: '', credits: '' }
export const emptyProceeds: SaleFields = { price: '', payoff: '', fees: '', closing: '', credits: '' }

// Reprice only costs entered as a percentage. A blank cost is unknown
// until the seller explicitly enters an amount, including zero.
export function saleAmounts(s: SaleFields) {
  return {
    ...s,
    fees: priced(s.fees, s.rates?.fees, +s.price),
    closing: priced(s.closing, s.rates?.closing, +s.price),
    credits: priced(s.credits, s.rates?.credits, +s.price),
  }
}
export function proceeds(entry: SaleFields) {
  const s = saleAmounts(entry)
  const hasPrice = +s.price > 0
  const loan = +s.payoff
  const expenses = +s.fees + +s.closing + +s.credits
  const complete =
    hasPrice &&
    [s.price, s.payoff, s.fees, s.closing, s.credits].every(
      (x) => x.trim() !== '' && Number.isFinite(+x) && +x >= 0,
    )
  const net = Math.round((+s.price - loan - expenses) * 100) / 100
  return { hasPrice, expenses, complete, net, positive: complete && net > 0 }
}
export function compareOffer(s: SaleFields, alternative: AlternativeOffer) {
  const first = proceeds(s)
  const second = proceeds({
    ...s,
    price: alternative.price,
    credits: alternative.credits,
    rates: { ...s.rates, credits: alternative.creditRate },
  })
  if (!first.complete || !second.complete) return null
  return { net: second.net, difference: Math.round((second.net - first.net) * 100) / 100 }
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
          'Second offer credits and repairs': money(
            +priced(alternative.credits, alternative.creditRate, +alternative.price),
          ),
          'Second offer net': money(other.net),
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
