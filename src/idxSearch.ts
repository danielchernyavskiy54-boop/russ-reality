import type { GridDisplay, VerifiedRefresh } from './idxDisclosure.ts'

export const missouriBounds: Box = [-96, 35.9, -89, 40.8]
export const perPage = 12
export const resultLimit = 500
export const saveLimit = 40
export const publicId = /^[a-f0-9]{24}$/
export const propertyTypes = [
  'House',
  'Condo or townhome',
  'Land',
  'Multifamily',
  'Commercial',
  'Farm',
  'Other',
] as const
export const sorts = [
  'Newest',
  'Lowest price',
  'Highest price',
  'Most land',
  'Newest build',
  'Most garage space',
  'Most living area',
] as const
export type AreaType = (typeof propertyTypes)[number]
export type Point = [number, number]
export type Box = [number, number, number, number]
export type Pin = { point: Point; count: number; id?: string; price?: number; box?: Box }
export type Listing = {
  id: string
  number: string
  price: number
  city: string
  firm: string
  contact: string
  timestamp: string
  status: 'Active'
  type?: string
  subtype?: string
  address?: string
  street?: string
  state?: string
  zip?: string
  county?: string
  beds?: number
  fullBaths?: number
  halfBaths?: number
  acres?: number
  yearBuilt?: number
  garageSpaces?: number
  subdivision?: string
  remarks?: string
  entered?: string
  annualTax?: number
  fee?: number
  frequency?: string
  photos: string[]
}
export type DisplaySettings = GridDisplay & { officialIcon: string }
export type ResponseMeta = { config: DisplaySettings; refresh: VerifiedRefresh; serverTime: number }
export type Results = ResponseMeta & {
  items: Listing[]
  count: number
  available: number
  withLocation: number
  distant: number
  pins: Pin[]
  box: Box | null
  page: number
}
export type ListingResult = ResponseMeta & { item: Listing }
export const displayAddress = (r: Listing) => r.address || r.street || r.city
export const locality = (r: Listing) =>
  [r.city, [r.state, r.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
export const normalized = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function category(row: Pick<Listing, 'type' | 'subtype'>): AreaType {
  const kind = normalized((row.type || '') + ' ' + (row.subtype || ''))
  if (
    /\b(multi family|multifamily|duplex|triplex|fourplex|quadruplex|apartments?|multi unit|residential income)\b/.test(
      kind,
    )
  )
    return 'Multifamily'
  if (/\b(commercial|industrial|office|retail|business)\b/.test(kind)) return 'Commercial'
  if (/\b(farm|ranch|farmhouse|agricultural)\b/.test(kind) && !/residential/.test(kind)) return 'Farm'
  if (/\b(land|lot|lots|acreage|vacant)\b/.test(kind)) return 'Land'
  if (/\b(condo|condominium|townhome|town house|townhouse|patio home)\b/.test(kind))
    return 'Condo or townhome'
  if (/\b(residential|single family|house|manufactured|mobile home)\b/.test(kind)) return 'House'
  return 'Other'
}
export function parseBox(s: string | null): Box | null {
  if (!s || !/^-?\d{1,3}(\.\d{1,7})?(,-?\d{1,3}(\.\d{1,7})?){3}$/.test(s)) return null
  const [w, south, e, n] = s.split(',').map(Number)
  return w < e && south < n && w >= -180 && south >= -90 && e <= 180 && n <= 90 ? [w, south, e, n] : null
}
export const inside = (p: Point, b: Box) => p[0] >= b[0] && p[1] >= b[1] && p[0] <= b[2] && p[1] <= b[3]
export function listingPoint(p: unknown): p is Point {
  return Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && inside(p as Point, missouriBounds)
}
export type Located = { id: string; point: Point; price: number }
export function extent(rows: Located[]): Box | null {
  if (!rows.length) return null
  const [x, y] = rows[0].point
  const b: Box = [x, y, x, y]
  for (const {
    point: [x, y],
  } of rows) {
    b[0] = Math.min(b[0], x)
    b[1] = Math.min(b[1], y)
    b[2] = Math.max(b[2], x)
    b[3] = Math.max(b[3], y)
  }
  return b
}
// Aggregate on the server. Broad searches expose no directory of addresses,
// prices or raw coordinates. At street scale a price opens its own detail.
export function cluster(rows: Located[], box: Box, compact: boolean): Pin[] {
  const [w, s, e, n] = box
  const buckets = new Map<string, Located[]>()
  // At most 81 map markers plus 12 result cards in one response.
  const cols = compact ? 5 : 9,
    lines = 9
  for (const row of rows) {
    const [x, y] = row.point
    const col = Math.min(cols - 1, Math.floor(((x - w) / Math.max(e - w, 0.000001)) * cols))
    const line = Math.min(lines - 1, Math.floor(((y - s) / Math.max(n - s, 0.000001)) * lines))
    const key = col + ' ' + line
    const group = buckets.get(key)
    if (group) group.push(row)
    else buckets.set(key, [row])
  }
  return [...buckets.values()].map((group) => {
    const count = group.length
    if (count === 1) {
      const { point, id, price } = group[0]
      return { count, point, id, price }
    }
    const b = extent(group)!
    const point: Point = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
    return { count, point, box: b }
  })
}

type DisplayPin = Pin & { offset: Point }
const half = (p: Pin) => (p.id ? 39 : p.count > 999 ? 31 : 25)

// Move only the label. The underlying coordinate, cluster bounds and listing
// stay unchanged. Leave room for the count, zoom buttons, scale and credits.
function labelOffset(pin: Pin, [x, y]: Point, size?: Point): Point {
  if (!size || !size[0] || !size[1]) return [0, 0]
  const [w, h] = size
  const gap = half(pin) + 3
  let left = Math.max(gap, Math.min(w - gap, x))
  let top = Math.max(26, Math.min(h - 55, y))
  const right = w - 62 - gap
  if (left > right && top < 173) {
    if (left - right < 173 - top) left = right
    else top = 173
  }
  if (left < 222 + gap) top = Math.max(80, top)
  return [left - x, top - y]
}

// Combine adjacent cells at the actual camera scale after allowing for
// controls. Every property remains reachable even on a narrow screen.
export function packPins(pins: Pin[], project: (point: Point) => Point, size?: Point) {
  const result: DisplayPin[] = []
  const boxOf = ({ box, point: [x, y] }: Pin): Box => box ?? [x, y, x, y]
  for (const original of pins) {
    let p = original
    for (;;) {
      const point = project(p.point)
      const offset = labelOffset(p, point, size)
      const x = point[0] + offset[0],
        y = point[1] + offset[1]
      const match = result.findIndex((q) => {
        const [u, v] = project(q.point)
        return Math.abs(x - u - q.offset[0]) < half(p) + half(q) && Math.abs(y - v - q.offset[1]) < 46
      })
      if (match < 0) {
        result.push({ ...p, offset })
        break
      }
      const [q] = result.splice(match, 1)
      const a = boxOf(p),
        b = boxOf(q)
      const box: Box = [
        Math.min(a[0], b[0]),
        Math.min(a[1], b[1]),
        Math.max(a[2], b[2]),
        Math.max(a[3], b[3]),
      ]
      p = { count: p.count + q.count, box, point: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] }
    }
  }
  return result
}
