// A unit change is display-only. Round to cents only when a percentage is
// actually entered, never by converting the rounded value shown on screen.
export function hasBase(base: number) {
  return Number.isFinite(base) && base > 0
}

export function dollarsAt(rate: number, base: number, periods = 1) {
  if (!hasBase(base)) return ''
  const cents = (base * rate) / periods
  return String(Math.round(cents + Number.EPSILON * cents) / 100)
}

export function percentageOf(amount: string, base: number, periods = 1) {
  return amount !== '' && hasBase(base) ? (+amount * 100 * periods) / base : undefined
}

export function priced(amount: string, rate: number | undefined, base: number) {
  return rate === undefined ? amount : dollarsAt(rate, base)
}

export function readAmount(input: string, percent: boolean) {
  const raw = input.trim().replace(percent ? /%$/ : /^\$\s*/, '')
  if (raw === '') return ''
  const number = raw.startsWith('.') ? '0' + raw : raw
  const valid = percent ? /^\d+(?:\.\d{0,4})?$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/
  return valid.test(number) ? number.replaceAll(',', '') : null
}
