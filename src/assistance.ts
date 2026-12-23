import { estimate, monthlyPrincipalInterest, type Loan } from './math.ts'
import { money } from './data.ts'
import type { Buyer } from './buyer.ts'

// MHDC First Place and Next Step, 2026 single-family purchase limits.
// Recheck both limits against the program manuals before changing the model.
export const mhdc = {
  limits: 'https://mhdc.com/media/1aoaer2e/2026-income-and-purchase-price-limits-1.pdf',
  regular: 566354,
  max: 692211,
  first: 'https://mhdc.com/services/homebuyer-programs/first-place/',
  next: 'https://mhdc.com/services/homebuyer-programs/next-step/',
  manuals: 'https://mhdc.com/services/lender-resources/',
  lenders: 'https://lenders.mhdc.com/',
  phone: '816-759-6600',
  fraction: 0.04,
}
export const sampleRate = 7.5
export const loanTypes = ['Conventional', 'FHA', 'VA', 'USDA Guaranteed'] as const
export type LoanType = (typeof loanTypes)[number]

// Blank means unknown. Never substitute a conventional rate or PMI for a
// different product. A VA funding fee exemption is an explicit pair of zeros.
export type ProgramQuote = {
  type: LoanType
  assistedRate: string
  baseRate: string
  financed: string
  atClosing: string
  insurance: string
  rates?: Partial<Record<'financed' | 'atClosing' | 'insurance', number>>
}
export function newQuote(type: LoanType = 'Conventional'): ProgramQuote {
  return {
    type,
    assistedRate: type === 'Conventional' ? sampleRate.toFixed(2) : '',
    baseRate: '',
    financed: '',
    atClosing: '',
    insurance: '',
  }
}
const validCost = (s: string) => /^\d+(?:\.\d{0,2})?$/.test(s) && +s <= 1000000
const validRate = (s: string) => /^\d+(?:\.\d{0,3})?$/.test(s) && +s > 0 && +s <= 100
const positive = (n: number) => Number.isFinite(n) && n > 0
const cents = (value: number) => Math.round(value * 100) / 100

export function sameQuoteBasis(a: Loan, b: Loan) {
  return a.price === b.price && a.percent === b.percent && a.years === b.years
}

export function remainingAid(amount: number, months: number) {
  const forgiven = Math.min(60, Math.max(0, Math.floor(months) - 60))
  return cents((amount * (60 - forgiven)) / 60)
}

export function comparisonIssue(s: Loan, investment: boolean) {
  if (investment)
    return 'This example is for a home you’ll live in. Ask a lender about loans for rental properties.'
  if (
    !positive(s.price) ||
    !(s.percent >= 0 && s.percent <= 100) ||
    ![s.hoa, s.closing, s.tax ?? 0, s.insurance ?? 0, s.mi ?? 0].every((n) => Number.isFinite(n) && n >= 0)
  )
    return 'Check your home price, down payment and costs in the calculator.'
  if (s.percent === 100) return 'This help requires a mortgage. Your calculator is set to pay in cash.'
  if (s.years !== 30) return 'Set the loan length to 30 years to compare Missouri assistance.'
  if (s.price > mhdc.max)
    return (
      'The price is above the 2026 single-family limit of ' +
      money(mhdc.max) +
      ' for this example. Ask a certified lender about other options.'
    )
  return ''
}

// This is deliberately a separate scenario. Never pass the reduced cash
// figure or a second loan into budget(), fitsLimits() or the plan draft.
export function compareAid(s: Loan, quote = newQuote(), investment = false) {
  const issue = comparisonIssue(s, investment)
  if (issue) return { issue } as const
  const { type, assistedRate, baseRate, insurance, financed, atClosing } = quote
  const conventional = type === 'Conventional'
  if (!loanTypes.includes(type)) return { issue: 'Choose a loan type from the list.' } as const
  if (conventional && s.percent < 3)
    return {
      issue:
        'This conventional loan example starts at 3% down. Set the calculator to 3% or ask your lender about another loan.',
    } as const
  if (type === 'FHA' && s.percent < 3.5)
    return {
      issue: 'To see this FHA example, enter at least 3.5% in the calculator’s down payment field.',
    } as const
  const rate = conventional ? s.rate : +baseRate
  if (!conventional) {
    if (
      !validRate(baseRate) ||
      !validRate(assistedRate) ||
      !validCost(financed) ||
      !validCost(atClosing) ||
      (type !== 'VA' && (!validCost(insurance) || +insurance <= 0 || +financed + +atClosing <= 0))
    )
      return {
        issue:
          type === 'VA'
            ? 'Enter both interest rates and both parts of the funding fee. Use zero for any part you won’t pay.'
            : 'Enter both rates, both parts of the upfront fee and the monthly cost. If the full fee goes in one field, enter 0 in the other.',
      } as const
  }
  if (!positive(rate) || rate > 100)
    return { issue: 'Enter a positive interest rate in the calculator.' } as const
  if (!validRate(assistedRate))
    return {
      issue: 'Enter the rate with help. Use a rate above 0% with up to three decimal places.',
    } as const

  const m = estimate(s)
  const fee = conventional ? 0 : +financed
  const paid = conventional ? 0 : +atClosing
  const monthlyFee = conventional ? m.mi : type === 'VA' ? 0 : +insurance
  const principal = m.loan + fee
  const carrying = m.annualTax / 12 + m.annualInsurance / 12 + m.hoa + monthlyFee
  const cost = (r: number) => monthlyPrincipalInterest(principal, r, s.years) + carrying
  const upfront = m.cash + paid
  const second = cents(principal * mhdc.fraction)
  if (second < 0.01) return { issue: 'This mortgage is too small to illustrate a second loan.' } as const
  const after = Math.max(0, upfront - second)
  const monthly = Math.round(conventional ? m.monthly : cost(rate))
  const assistedMonthly = Math.round(
    conventional ? estimate({ ...s, rate: +assistedRate }).monthly : cost(+assistedRate),
  )
  return {
    result: {
      type,
      rate,
      assistedRate: +assistedRate,
      second,
      principal,
      fee,
      paid,
      monthlyFee,
      upfront: Math.round(upfront),
      after: Math.round(after),
      capped: second >= upfront,
      reduction: Math.round(upfront) - Math.round(after),
      monthly,
      assistedMonthly,
      change: assistedMonthly - monthly,
    },
  } as const
}

export type Comparison = NonNullable<ReturnType<typeof compareAid>['result']>
// A "down payment only" budget is not comparable to all cash at closing.
export function overPlan(v: Comparison, plan?: Buyer) {
  const monthly =
    plan?.mode === 'Monthly payment' && plan.limit ? Math.max(0, v.assistedMonthly - Number(plan.limit)) : 0
  const cash =
    plan?.fundsUse === 'total' && plan.funds && !plan.unknownFunds
      ? Math.max(0, v.after - Number(plan.funds))
      : 0
  return { monthly, cash }
}
export const russNumber = '417-501-5311'
export const introText =
  'Hi Russ, could you help me find a lender who can show me what I’d pay with and without Missouri down payment help?'
export function estimateText(price: number, v: Comparison) {
  return (
    'My ' +
    v.type +
    ' example at ' +
    money(price) +
    ' showed ' +
    money(v.upfront) +
    ' upfront and ' +
    money(v.monthly) +
    '/mo without assistance, or ' +
    money(v.after) +
    ' upfront and ' +
    money(v.assistedMonthly) +
    '/mo with a possible ' +
    money(v.second) +
    ' second loan. Can we check the rates, costs and repayment terms?'
  )
}
