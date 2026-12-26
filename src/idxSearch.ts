import type { GridDisplay, VerifiedRefresh } from './idxDisclosure.ts'

export const missouriBounds: Box = [-96, 35.9, -89, 40.8]
// Use the actual screen ratio in Web Mercator. The first result list must
// include the same rectangle of Springfield and nearby towns as the map.
export function openingArea(width: number, height: number): Box {
  const rad = Math.PI / 180
  const lat = (y: number) => Math.atan(Math.sinh(y * rad)) / rad
  const center = Math.asinh(Math.tan(37.147 * rad)) / rad
  const aspect = Math.min(3, Math.max(0.4, width / height || 1))
  const w = Math.max(0.399, 0.383 * aspect)
  const h = w / aspect
  return [-93.33 - w / 2, lat(center - h / 2), -93.33 + w / 2, lat(center + h / 2)].map((n) =>
    Number(n.toFixed(6)),
  ) as Box
}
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
export type Pin = { point: Point; count: number; id?: string; price?: number; box?: Box; homes?: Located[] }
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
export type FeaturedResult = ResponseMeta & { items: Listing[] }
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
// Build groups by physical proximity, independent of the map origin and
// the order of the results. No rectangular cells or snapped locations.
// Only the homes already shown on this page can be cross-highlighted.
export function cluster(rows: Located[], box: Box, compact: boolean, page: string[] = []): Pin[] {
  if (!rows.length) return []
  const [w, s, e, n] = box
  const aspect = Math.cos(((n + s) * Math.PI) / 360)
  const limit = compact ? 45 : 60
  const sorted = rows.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const onPage = new Set(page.slice(0, perPage))
  const distance = (a: Point, b: Point) => ((a[0] - b[0]) * aspect) ** 2 + (a[1] - b[1]) ** 2
  type Group = { point: Point; homes: Located[] }
  let groups: Group[] = []
  // Scale the neighborhood with the view. If packing would exceed the
  // response limit, widen the radius and regroup without dropping a home.
  let radius = Math.max(1e-7, ((e - w) * aspect) / (compact ? 5.1 : 8.1), (n - s) / (compact ? 7 : 7.5))
  for (;;) {
    groups = []
    for (const home of sorted) {
      let nearest: Group | undefined,
        best = radius * radius
      for (const group of groups) {
        const d = distance(home.point, group.point)
        if (d <= best) {
          nearest = group
          best = d
        }
      }
      if (!nearest) {
        groups.push({ point: [...home.point], homes: [home] })
        if (groups.length > limit) break
      } else {
        nearest.homes.push(home)
        const center = nearest.point
        center[0] += (home.point[0] - center[0]) / nearest.homes.length
        center[1] += (home.point[1] - center[1]) / nearest.homes.length
      }
    }
    if (groups.length <= limit) break
    radius *= 1.18
  }
  // The last points visited can start a new neighborhood. Reassign once
  // to the final centers so a late point does not become an isolated price
  // in the middle of a dense street.
  for (const g of groups) g.homes = []
  for (const home of sorted) {
    let closest = groups[0],
      best = Infinity
    for (const g of groups) {
      const d = distance(home.point, g.point)
      if (d < best) {
        best = d
        closest = g
      }
    }
    closest.homes.push(home)
  }
  // One real home from each populated area, then page matches and a
  // stable sample of the rest. At most 81 actual map records are returned.
  // Zooming or moving the map reruns selection against all matches in view.
  const selected = new Set<string>()
  const batches = groups.filter((g) => g.homes.length > 0)
  for (const { point, homes } of batches) {
    let primary = homes[0]
    for (const h of homes) {
      if (distance(h.point, point) < distance(primary.point, point)) primary = h
      if (onPage.has(h.id)) selected.add(h.id)
    }
    selected.add(primary.id)
  }
  for (const h of sorted) {
    if (selected.size >= 81) break
    selected.add(h.id)
  }
  return batches.map(({ homes }) => {
    const count = homes.length
    if (count === 1) {
      const { point, id, price } = homes[0]
      return { point, id, price, count }
    }
    // Never serialize the private catalog row.
    const shown = homes
      .filter((h) => selected.has(h.id))
      .map(({ point, id, price }) => ({ point, id, price }))
    return { count, point: shown[0].point, box: extent(homes)!, homes: shown }
  })
}

export function mapHomes(pins: Pin[]): Located[] {
  const result: Located[] = []
  for (const pin of pins) {
    if (pin.id && pin.price) result.push({ id: pin.id, price: pin.price, point: pin.point })
    else if (pin.homes) result.push(...pin.homes)
  }
  return result
}

export type LabelBox = { x: number; y: number; w: number; h: number }
export type DisplayPin = Located & { tag: boolean; stack: number; offset: Point }
const intersects = (a: LabelBox, b: LabelBox) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2

// Give every price and dot a specific, selectable listing. When the screen
// gets crowded, the street stays visible and nearby homes emerge on zoom.
export function packPrices(
  homes: Located[],
  project: (point: Point) => Point,
  [w, h]: Point,
  emphasis = '',
  reserved: LabelBox[] = [],
): DisplayPin[] {
  if (!w || !h) return []
  const controls: LabelBox[] = [
    { x: w - 33, y: 81, w: 60, h: 162 },
    { x: 126, y: 31, w: 252, h: 62 },
    { x: 80, y: h - 50, w: 160, h: 100 },
    { x: w / 2, y: h - 12, w, h: 24 },
  ]
  const available = homes.map((home) => ({ home, xy: project(home.point) }))
  const chosen = available.filter((p) => p.home.id === emphasis)
  const ordered = chosen.concat(available.filter((p) => p.home.id !== emphasis))
  const occupied: LabelBox[] = []
  const result: DisplayPin[] = []
  const dots: typeof available = []
  const maxLabels = Math.max(4, Math.min(20, Math.round((w * h) / 24500)))
  const taken = (r: LabelBox) =>
    occupied.some((a) => intersects(r, a)) || controls.some((a) => intersects(r, a))
  const draw = (home: Located, tag: boolean, offset: Point) => {
    const stack = homes.filter(
      (p) =>
        Math.abs(p.point[0] - home.point[0]) < 0.000002 && Math.abs(p.point[1] - home.point[1]) < 0.000002,
    ).length
    result.push({ ...home, tag, offset, stack })
  }
  for (const it of ordered) {
    const {
      home,
      xy: [x, y],
    } = it
    const active = home.id === emphasis
    const label = { x, y: y - 21, w: home.price >= 1000000 ? 78 : 70, h: 43 }
    if (
      x < label.w / 2 + 2 ||
      x > w - label.w / 2 - 2 ||
      y < 44 ||
      y > h - 26 ||
      taken(label) ||
      (!active && (result.length >= maxLabels || reserved.some((r) => intersects(r, label))))
    ) {
      dots.push(it)
      continue
    }
    // Give prices extra breathing room. A dot can still occupy a gap.
    if (!active && occupied.some((r) => intersects({ ...label, w: label.w + 34, h: label.h + 24 }, r))) {
      dots.push(it)
      continue
    }
    occupied.push(label)
    draw(home, true, [0, -20])
  }
  for (const {
    home,
    xy: [x, y],
  } of dots) {
    const r = { x, y, w: 25, h: 25 }
    if (
      x < 12 ||
      y < 12 ||
      x > w - 12 ||
      y > h - 27 ||
      taken(r) ||
      (home.id !== emphasis && reserved.some((b) => intersects(r, b)))
    )
      continue
    occupied.push(r)
    draw(home, false, [0, 0])
  }
  if (!result.length && reserved.length) return packPrices(homes, project, [w, h], emphasis)
  return result
}
