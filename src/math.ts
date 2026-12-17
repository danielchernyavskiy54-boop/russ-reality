export const defaults = {
  price: 250000,
  percent: 5,
  rate: 6.5,
  years: 30,
  tax: 3000,
  insurance: 1800,
  mi: 110,
  hoa: 0,
  closing: 3,
}
export type Loan = typeof defaults
// Use the same conventional example on every route. Manual cost inputs are estimates.
export function exampleLoan(price = defaults.price, percent = defaults.percent, hoa = defaults.hoa): Loan {
  return { ...defaults, price, percent, hoa }
}
export function monthlyFixed(s: Loan) {
  return s.tax / 12 + s.insurance / 12 + (s.percent >= 20 ? 0 : s.mi) + s.hoa
}
export function asPercent(amount: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, (100 * amount) / total)) : 0
}
export function amountAt(s: Loan, price: number, percent = s.percent): Loan {
  // Keep the entered mortgage insurance available if the buyer toggles
  // back to a lower down payment. Only the active payment drops it.
  return { ...s, price, percent }
}
export function estimate(s: Loan) {
  const down = (s.price * s.percent) / 100,
    loan = s.price - down,
    n = s.years * 12,
    r = s.rate / 1200
  const pi = r === 0 ? loan / n : (loan * r) / -Math.expm1(-n * Math.log1p(r))
  const mi = s.percent < 20 && loan > 0 ? s.mi : 0
  const monthly = pi + s.tax / 12 + s.insurance / 12 + mi + s.hoa
  const closing = (s.price * s.closing) / 100
  return {
    down,
    loan,
    pi,
    monthly,
    closing,
    cash: down + closing,
    interest: Math.max(0, pi * n - loan),
    mi,
  }
}
