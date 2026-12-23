// Annual planning assumptions. These are editable proxies, not quotes.
// Use a separate insurance allowance for inexpensive homes because their
// rebuilding cost can be much higher than their sale price.
export const assumptions = {
  taxPercent: 0.95,
  insurancePercent: 0.72,
  insuranceAllowance: 1400,
  miPercent: 0.6,
}
export const defaults = {
  price: 250000,
  percent: 5,
  rate: 6.5, // Illustrative fallback for terms without a weekly benchmark.
  customRate: false,
  years: 30,
  // null follows the price or loan. A buyer-entered $0 is intentional.
  tax: null as number | null,
  insurance: null as number | null,
  mi: null as number | null,
  hoa: 0,
  closing: 3,
}
export type Loan = typeof defaults
// Use the same conventional example on every route. Manual cost inputs are estimates.
export function exampleLoan(price = defaults.price, percent = defaults.percent, hoa = defaults.hoa): Loan {
  return { ...defaults, price, percent, hoa }
}
export function asPercent(amount: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, (100 * amount) / total)) : 0
}
export function amountAt(s: Loan, price: number, percent = s.percent): Loan {
  // Keep the entered mortgage insurance available if the buyer toggles
  // back to a lower down payment. Only the active payment drops it.
  return { ...s, price, percent }
}
// Keep the amortization identical for the calculator and a comparison
// that also includes a lender's financed insurance or funding fee.
export function monthlyPrincipalInterest(loan: number, rate: number, years: number) {
  const n = years * 12
  const r = rate / 1200
  return r === 0 ? loan / n : (loan * r) / -Math.expm1(-n * Math.log1p(r))
}

export function estimate(s: Loan) {
  const down = (s.price * s.percent) / 100,
    loan = s.price - down,
    n = s.years * 12,
    r = s.rate / 1200
  const pi = monthlyPrincipalInterest(loan, s.rate, s.years)
  const annualTax = s.tax ?? (s.price * assumptions.taxPercent) / 100
  const annualInsurance =
    s.insurance ?? Math.max(assumptions.insuranceAllowance, (s.price * assumptions.insurancePercent) / 100)
  const mi = s.percent < 20 && loan > 0 ? (s.mi ?? (loan * assumptions.miPercent) / 1200) : 0
  const monthly = pi + annualTax / 12 + annualInsurance / 12 + mi + s.hoa
  const closing = (s.price * s.closing) / 100
  return {
    down,
    loan,
    pi,
    firstInterest: loan * r,
    firstPrincipal: pi - loan * r,
    annualTax,
    annualInsurance,
    hoa: s.hoa,
    monthly,
    closing,
    cash: down + closing,
    interest: Math.max(0, pi * n - loan),
    mi,
  }
}

// Round only for display. Keep the down payment equal to the amount in
// the input, and make the visible rows reconcile with both totals.
export function upfrontBreakdown(m: ReturnType<typeof estimate>) {
  const down = Math.round(m.down)
  return { down, closing: Math.round(m.cash) - down, loan: Math.round(m.loan + m.down) - down }
}

// Give the remaining dollars to the largest
// fractions so the visible rows always add up to the displayed payment.
export function paymentBreakdown(m: ReturnType<typeof estimate>) {
  const amounts = [m.pi, m.annualTax / 12, m.annualInsurance / 12, m.mi, m.hoa]
  const rounded = amounts.map(Math.floor)
  const extra = Math.round(m.monthly) - rounded.reduce((sum, n) => sum + n, 0)
  const order = amounts.map((n, i) => ({ i, fraction: n - rounded[i] }))
  order.sort((a, b) => b.fraction - a.fraction)
  for (const { i } of order.slice(0, extra)) rounded[i]++
  const [pi, tax, insurance, mi, hoa] = rounded
  const principal = Math.min(pi, Math.round(m.firstPrincipal))
  return { pi, tax, insurance, mi, hoa, principal, interest: pi - principal }
}

// Find the last whole-dollar price within the monthly budget. Use the
// calculator itself so quotes, the insurance allowance and PMI apply in
// exactly the same way when solving in either direction.
export function priceForPayment(s: Loan, limit: number) {
  if (!Number.isFinite(limit)) return Infinity
  if (limit <= 0) return 0
  return maxPriceWhere((price) => estimate({ ...s, price }).monthly <= limit + 1e-7)
}

export function maxPriceWhere(fits: (price: number) => boolean) {
  let low = 0
  let high = 1
  while (fits(high)) {
    low = high
    high *= 2
    if (!Number.isSafeInteger(high)) return Infinity
  }
  while (high - low > 1) {
    const mid = low + Math.floor((high - low) / 2)
    if (fits(mid)) low = mid
    else high = mid
  }
  return low
}
