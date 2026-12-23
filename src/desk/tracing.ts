// Only the independent street list crosses into the paid workflow.
export const traceLimit = 25
export const listLimit = 1000
export const traceCents = 4
export const traceCredits = 2
export const tracePrice = (count: number) => '$' + ((count * traceCents) / 100).toFixed(2)
export type TraceAddress = { address: string; city: string; state: string; zip: string }
export type TraceJob = {
  id: string
  created: number
  count: number
  status: 'uncertain' | 'queued' | 'ready' | 'empty'
  credits: number | null
  queue: string | null
}
export type TraceRow = {
  site: string
  result: 'match' | 'unconfirmed' | 'missing'
  name?: string
  mailing?: string
  phone?: string
  email?: string
}
export type TraceView = {
  connected: boolean
  jobs: TraceJob[]
  nextCheck?: number
  selected?: string
  results?: TraceRow[]
  warning?: string
}
const states = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(
    ' ',
  ),
)
const clean = (s: string) => s.trim().replace(/[ \u00a0]+/g, ' ')
export const addressKey = (s: string) => clean(s.toUpperCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' '))
// Keep unit numbers. ZIP is optional and does not create a second billable address.
const suffixes = new Map(
  Object.entries({
    STREET: 'ST',
    ROAD: 'RD',
    AVENUE: 'AVE',
    BOULEVARD: 'BLVD',
    DRIVE: 'DR',
    PLACE: 'PL',
    TERRACE: 'TER',
    LANE: 'LN',
    CIRCLE: 'CIR',
    COURT: 'CT',
    PARKWAY: 'PKWY',
    TRAIL: 'TRL',
    HIGHWAY: 'HWY',
  }),
)
export const streetKey = (s: string) =>
  addressKey(s).replace(/\b[A-Z]+(?=$| (?:APT|UNIT|SUITE|STE|#))/g, (w) => suffixes.get(w) ?? w)
export const propertyKey = (a: TraceAddress) =>
  [streetKey(a.address), addressKey(a.city), a.state.toUpperCase()].join('|')
export const streetLine = (a: TraceAddress) =>
  [a.address, a.city, [a.state, a.zip].filter(Boolean).join(' ')].join(', ')
export function validAddress(a: unknown): a is TraceAddress {
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false
  const row = a as TraceAddress
  return (
    Object.keys(row).length === 4 &&
    ['address', 'city', 'state', 'zip'].every((k) => {
      const v = row[k as keyof TraceAddress]
      return Object.hasOwn(row, k) && typeof v === 'string' && v === clean(v)
    }) &&
    /^\d[\p{L}\d .,'#&/’()-]{1,95}$/u.test(row.address) &&
    /\p{L}/u.test(row.address) &&
    /^[\p{L}][\p{L} .’'-]{0,49}$/u.test(row.city) &&
    states.has(row.state) &&
    /^(?:\d{5})?$/.test(row.zip) &&
    new TextEncoder().encode(JSON.stringify(row)).length <= 280
  )
}

// Copy columns A–D from a sheet, or enter a US address on each line. Never
// forward unparsed input, headers, or trailing notes to the office or vendor.
function columns(line: string) {
  if (line.includes('\t')) return line.split('\t').map(clean)
  const fields: string[] = []
  let quoted = false,
    field = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (quoted || !field.trim()) quoted = !quoted
      else return []
    } else if (c === ',' && !quoted) {
      fields.push(clean(field))
      field = ''
    } else field += c
  }
  return quoted ? [] : [...fields, clean(field)]
}
export function parseAddresses(text: string) {
  const seen = new Map<string, TraceAddress>()
  const issues: string[] = []
  let duplicates = 0
  for (const [i, raw] of text
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .entries()) {
    if (!raw.trim()) continue
    const cells = columns(raw)
    if (!seen.size && /^city$/i.test(cells[1]) && /^state$/i.test(cells[2])) continue
    if (cells.length === 3) {
      const match = /^([a-z]{2})(?:\s+(\d{5}))?$/i.exec(cells[2])
      if (match) cells.splice(2, 1, match[1], match[2] || '')
    }
    const row = { address: cells[0], city: cells[1], state: cells[2]?.toUpperCase(), zip: cells[3] }
    if (cells.length !== 4 || !validAddress(row)) {
      issues.push('Line ' + (i + 1) + ' needs street, city, two-letter state and an optional 5-digit ZIP.')
      continue
    }
    const key = propertyKey(row)
    const prior = seen.get(key)
    if (prior) {
      if (prior.zip && row.zip && prior.zip !== row.zip)
        issues.push('Line ' + (i + 1) + ' repeats a property with a different ZIP.')
      else {
        duplicates++
        prior.zip ||= row.zip
      }
    } else seen.set(key, row)
  }
  const rows = Array.from(seen.values())
  if (rows.length > listLimit) issues.push('Use up to 1,000 addresses per list.')
  return { rows, issues, duplicates }
}

// Keep any remainder in the tab. Avoid stranding a single row after a full batch.
export function nextBatch(addresses: TraceAddress[]) {
  const rows = addresses.slice(0, addresses.length === traceLimit + 1 ? traceLimit - 1 : traceLimit)
  const rest = addresses.slice(rows.length)
  return { rows, rest, remaining: rest.map((r) => [r.address, r.city, r.state, r.zip].join('\t')).join('\n') }
}
