import { money } from './data.ts'
import { asPercent, type Loan } from './math.ts'

// A plan can be used on many homes. Store the unit the buyer actually
// entered, then resolve a regular loan for each listing or trial price.
export type PlanLoan = Loan & {
  fixedDown?: number
  fixedClosing?: number
  taxRate?: number
  insuranceRate?: number
  miRate?: number
}

export function planLoanAt(input: PlanLoan, price: number, cash = false, hoa = input.hoa): Loan {
  const { fixedDown, fixedClosing, taxRate, insuranceRate, miRate, ...terms } = input
  const percent = cash ? 100 : fixedDown === undefined ? terms.percent : asPercent(fixedDown, price)
  const loan = price - (price * percent) / 100
  return {
    ...terms,
    price,
    hoa,
    percent,
    closing: fixedClosing === undefined ? terms.closing : price ? (fixedClosing * 100) / price : 0,
    tax: taxRate === undefined ? terms.tax : (price * taxRate) / 100,
    insurance: insuranceRate === undefined ? terms.insurance : (price * insuranceRate) / 100,
    mi: miRate === undefined ? terms.mi : (loan * miRate) / 1200,
  }
}

export function planAmounts(terms: PlanLoan) {
  return {
    down: terms.fixedDown === undefined ? +terms.percent.toFixed(4) + '%' : money(terms.fixedDown),
    closing: terms.fixedClosing === undefined ? +terms.closing.toFixed(4) + '%' : money(terms.fixedClosing),
  }
}
