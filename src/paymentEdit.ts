import { money } from './data.ts'
import { estimate, maxPriceWhere } from './math.ts'
import { planLoanAt, type PlanLoan } from './planCosts.ts'

export const paymentNames = {
  monthly: 'Monthly budget',
  cash: 'Upfront cash',
  pi: 'Principal & interest',
  tax: 'Property tax',
  insurance: 'Home insurance',
  mi: 'Mortgage insurance',
  hoa: 'HOA dues',
  down: 'Down payment',
  closing: 'Closing costs',
  loan: 'Loan amount',
  price: 'Purchase price',
}
export type PaymentField = keyof typeof paymentNames
export type PaymentUnit = 'monthly' | 'yearly' | 'percent' | 'dollars'

export function paymentUnits(field: PaymentField): PaymentUnit[] {
  switch (field) {
    case 'tax':
    case 'insurance':
    case 'mi':
      return ['monthly', 'yearly', 'percent']
    case 'hoa':
      return ['monthly', 'yearly']
    case 'down':
    case 'closing':
      return ['dollars', 'percent']
    case 'monthly':
    case 'pi':
      return ['monthly']
    default:
      return ['dollars']
  }
}

// Keep the original unit with each input. The calculator, funding page and
// comparisons can all read the resolved dollar amounts for this exact price.
export function calculatorTerms(input: PlanLoan): PlanLoan {
  return { ...input, ...planLoanAt(input, input.price) }
}

export function paymentValue(s: PlanLoan, field: PaymentField, unit: PaymentUnit) {
  const m = estimate(s)
  if (field === 'price') return s.price
  if (field === 'down') return unit === 'percent' ? s.percent : m.down
  if (field === 'closing') return unit === 'percent' ? s.closing : m.closing
  if (field === 'tax' || field === 'insurance' || field === 'mi' || field === 'hoa') {
    const annual = field === 'tax' ? m.annualTax : field === 'insurance' ? m.annualInsurance : m[field] * 12
    if (unit === 'percent') {
      const base = field === 'mi' ? m.loan : s.price
      return base > 0 ? (annual * 100) / base : 0
    }
    return unit === 'yearly' ? annual : annual / 12
  }
  return m[field]
}

const maxPrice = 99999999
const epsilon = 1e-7
const cents = (amount: number) => Math.round((amount + Number.EPSILON * amount) * 100) / 100

// A target changes the trial price, never the amortization formula or an
// individual bill. Search whole-dollar prices using the actual forward estimate.
function priceAtTarget(s: PlanLoan, field: 'pi' | 'monthly' | 'cash', target: number): PlanLoan | string {
  const cash = s.percent === 100
  if (field === 'pi' && cash) return 'A cash purchase has no loan payment.'
  const at = (price: number) => calculatorTerms({ ...s, price, fixedDown: cash ? undefined : s.fixedDown })
  const amount = (price: number) => estimate(at(price))[field]
  const minimum = cash ? 1 : Math.floor(s.fixedDown ?? 0) + 1
  if (field === 'monthly' && cash && amount(maxPrice) === amount(minimum))
    return 'These costs are fixed. Change the tax, insurance or HOA amount to update your monthly total.'
  if (target < amount(minimum) - epsilon)
    return field === 'monthly'
      ? 'That budget won’t cover these costs. Check your taxes, insurance, dues and down payment.'
      : 'Enter a higher amount to cover this purchase.'
  if (target > amount(maxPrice) + epsilon)
    return 'This amount would take the price above ' + money(maxPrice) + '.'
  const price = maxPriceWhere((p) => p <= maxPrice && amount(p) <= target + epsilon)
  // At 20% down with a fixed dollar deposit there can be a gap between
  // achievable payments. Do not apply a materially different payment silently.
  if (field === 'monthly' && s.fixedDown !== undefined && Math.abs(amount(price) - target) > 0.5)
    return (
      'This estimate adds mortgage insurance below 20% down. Try ' +
      money(Math.floor(amount(price))) +
      ' or less, or ' +
      money(Math.ceil(amount(price + 1))) +
      ' or more.'
    )
  return at(price)
}

export function editPayment(
  s: PlanLoan,
  field: PaymentField,
  unit: PaymentUnit,
  value: number,
): PlanLoan | string {
  const percent = unit === 'percent'
  if (!paymentUnits(field).includes(unit) || !Number.isFinite(value) || value < 0)
    return 'Enter zero or a positive amount.'
  if (percent && value > 100) return 'Enter a percentage from 0 to 100.'
  if (field === 'monthly' || field === 'pi' || (field === 'cash' && s.percent === 100))
    return priceAtTarget(s, field, value)

  const set = (change: Partial<PlanLoan>) => calculatorTerms({ ...s, ...change })
  switch (field) {
    case 'tax':
    case 'insurance':
    case 'mi':
    case 'hoa': {
      if (field === 'mi' && s.percent >= 20)
        return 'This example uses $0 for mortgage insurance at 20% down or more.'
      const monthly = field === 'mi' || field === 'hoa'
      const amount = unit === 'yearly' ? (monthly ? value / 12 : value) : monthly ? value : cents(value * 12)
      if (!percent && amount > 1000000) return 'Enter up to $1,000,000 per ' + (monthly ? 'month.' : 'year.')
      if (field === 'hoa') return set({ hoa: amount })
      return set({ [field]: percent ? null : amount, [field + 'Rate']: percent ? value : undefined })
    }
    case 'down':
      if (percent) return set({ percent: value, fixedDown: undefined })
      if (value > s.price) return 'Your down payment can’t be more than ' + money(s.price) + '.'
      return set({ fixedDown: value })
    case 'loan':
      if (value > s.price) return 'You can’t borrow more than the home price of ' + money(s.price) + '.'
      return set({ fixedDown: cents(s.price - value) })
    case 'closing':
      if (percent) return set({ closing: value, fixedClosing: undefined })
      if (value > s.price) return 'Closing costs can’t be more than ' + money(s.price) + '.'
      return set({ fixedClosing: value })
    case 'cash': {
      const closing = estimate(s).closing
      if (value < closing - epsilon)
        return 'Allow at least ' + money(Math.ceil(closing)) + ' for closing costs.'
      if (value > closing + s.price + epsilon)
        return 'Enter up to ' + money(Math.floor(closing + s.price)) + ' including closing costs.'
      return set({ fixedDown: cents(value - closing) })
    }
    case 'price':
      if (value < 1 || value > maxPrice || !Number.isInteger(value))
        return 'Enter a price in whole dollars from $1 to ' + money(maxPrice) + '.'
      return set({ price: value, fixedDown: undefined })
  }
}

export function restoreCost(s: PlanLoan, field: 'tax' | 'insurance' | 'mi') {
  return calculatorTerms({ ...s, [field]: null, [field + 'Rate']: undefined })
}
