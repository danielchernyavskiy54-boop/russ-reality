export const defaults = {
  price: 350000,
  percent: 10,
  rate: 6.5,
  years: 30,
  tax: 3000,
  insurance: 1800,
  mi: 110,
  hoa: 0,
  closing: 3,
}
export type Loan = typeof defaults
export function estimate(s: Loan) {
  const down = (s.price * s.percent) / 100,
    loan = s.price - down,
    n = s.years * 12,
    r = s.rate / 1200
  const pi = r === 0 ? loan / n : (loan * r) / -Math.expm1(-n * Math.log1p(r))
  const mi = loan > 0 ? s.mi : 0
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
