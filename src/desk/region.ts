import type { Atlas, Point, Site, Street, ScoutDraft, Frame } from './scouting.ts'
import { draftFor, location } from './scouting.ts'
import { emptyNotes, lotKey, lotName, type Lot } from './research.ts'

// All geographic coordinates here use [longitude, latitude]. Nixa's historical
// street frames continue to use their original x,y values in thousandths.
export const bounds = [-94.65, 36.48, -91.5, 38.5] as const
export function regionalPoint(p: unknown): p is Point {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    p[0] >= bounds[0] &&
    p[0] <= bounds[2] &&
    p[1] >= bounds[1] &&
    p[1] <= bounds[3]
  )
}
export const rounded = ([lng, lat]: Point): Point => [+lng.toFixed(5), +lat.toFixed(5)]
export const degrees = ([lng, lat]: Point) => lat.toFixed(5) + ', ' + lng.toFixed(5)
export function parseLocation(text: string): Point | null {
  const m = text.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (!m) return null
  const p: Point = Number(m[1]) < 0 ? [+m[1], +m[2]] : [+m[2], +m[1]]
  return regionalPoint(p) ? rounded(p) : null
}
export function framePoint(frame: Frame, x: number, y: number): Point {
  const [lat, lng] = location(frame, x, y).split(',').map(Number)
  return [lng, lat]
}
export function pinOf(atlas: Atlas, s: Site): Point | null {
  if (s.pin && regionalPoint(s.pin)) return s.pin
  const street = atlas.streets.find((r) => r.id === s.street)
  if (!street || s.x == null || s.y == null) return null
  return framePoint(atlas.areas[street.area], s.x, s.y)
}
export type Place = {
  title: string
  point: Point
  source: string
  zoom?: number
  range?: string
  roadLine?: Point[]
}
export type Pin = Place & { lot?: Lot; street?: Street; saved?: Site }
export type MapLayers = {
  addresses: boolean
  parcels: boolean
  buildings: boolean
  noOutline: boolean
}
export const regionalCenter: Pin = {
  title: 'Southwest Missouri',
  point: [-93.105, 37.32],
  source: 'Region',
  zoom: 7.15,
}
export function markerPin(tags: Record<string, unknown>): Pin | undefined {
  if (!Number.isInteger(tags.x) || !Number.isInteger(tags.y)) return
  const point: Point = [Number(tags.x) / 1e6, Number(tags.y) / 1e6]
  if (!regionalPoint(point)) return
  if (Number(tags.count) > 1) return { point, title: 'Shared address point', source: 'Map', zoom: 18 }
  if (
    typeof tags.title !== 'string' ||
    typeof tags.source !== 'string' ||
    !tags.title ||
    tags.title.length > 134
  )
    return
  return { point, title: tags.title, source: tags.source, zoom: 17 }
}
export function parcelPin(atlas: Atlas, lot: Lot): Pin {
  const street = atlas.streets.find((s) => s.id === lot.street)!
  return {
    title: lotName(lot, street) + ', Nixa',
    source: 'Nixa lot',
    point: framePoint(atlas.areas[street.area], lot.x, lot.y),
    lot,
    street,
  }
}
export function parcelRing(atlas: Atlas, pin: Pin): Point[] {
  if (!pin.lot || !pin.street) return []
  const frame = atlas.areas[pin.street.area]
  return [...pin.lot.outline.matchAll(/([0-9.]+),([0-9.]+)/g)].map((m) => framePoint(frame, +m[1], +m[2]))
}
export function lotDraft(lot: Lot, street: Street): ScoutDraft {
  return {
    ...draftFor(street, [lot.x, lot.y]),
    title: lotName(lot, street) + ', Nixa',
    step: 'Check county records',
    study: { ...emptyNotes, reference: lotKey(lot), county: 'Christian' },
    notes:
      lot.subdivision +
      ' · Lot ' +
      lot.lot +
      ' on the Nixa map. Verify the current parcel and site before relying on the map.',
  }
}
export const pinKey = (p: Point) => rounded(p).join(',')
export const streetView = (p: Point) =>
  'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=' + encodeURIComponent(p[1] + ',' + p[0])
export const driveTo = (p: Point) =>
  'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' +
  encodeURIComponent(p[1] + ',' + p[0])

export const mapEditions = {
  history: 'Springfield · July 2023',
  jasper: 'Jasper County · Sep 2026',
  taney: 'Taney County · Dec 2026',
  nixa: 'Nixa · Oct 2026',
  newton: 'Newton County · Sep 2026',
  mcdonald: 'McDonald County · Nov 2024',
  barry: 'Monett · Barry County · Q4 2024',
  lawrence: 'Monett · Lawrence County · Q4 2024',
  vernon: 'Nevada · Vernon County · Dec 2026',
  howell: 'West Plains · June 2023',
  texas: 'Mountain Grove · Nov 2023',
  wright: 'Mountain Grove · Oct 2023',
}

export const mapNames = {
  flood: 'Flood zones',
  wet: 'Wetlands',
  sink: 'Sinkholes',
  zone: 'Zoning',
  water: 'Water area',
  sewerDistrict: 'Sewer district',
  plat: 'Subdivision',
  sewer: 'Sewer lines',
  lots: 'Lot lines',
} as const
export type LayerKey = keyof typeof mapNames
export const colors: Record<LayerKey, string> = {
  flood: '#65b9ff',
  wet: '#42d4af',
  sink: '#fa996a',
  zone: '#dbaeeb',
  water: '#81d6ee',
  sewerDistrict: '#c8bd81',
  plat: '#b2e4ab',
  sewer: '#f6ce6d',
  lots: '#fff5e2',
}
export type MapShape = {
  type: 'Point' | 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString'
  coordinates: unknown
}
export type LayerRead = {
  key: LayerKey
  edition?: string
  city?: string
  description?: string
  estimated?: boolean
  date?: string
  year?: number
  value: string
  note: string
  available: boolean
  shapes: MapShape[]
}
export type Inspection = {
  layers: LayerRead[]
  terrain: { rise: number; grade: number; year: string } | null
  asOf: string
  property?: PropertyFacts
}
export type ListedOffice = {
  name: string
  official?: boolean
  phone?: string
  website?: string
  email?: string
}
export type PropertyFacts = {
  county: string | null
  boundaries?: {
    limits: 'inside' | 'outside' | 'check'
    municipality?: string
    township?: string
    district?: string
    districtEdge: boolean
  }
  reference?: {
    layer: keyof typeof mapEditions
    filing?: {
      match: 'edge' | 'street' | 'pin' | 'address'
      assessed?: number
      acres?: number
      acquired?: string
      saleLabel?: string
      taxDistrict?: number
      deed?: string
    }
    parcel?: string
    mapId?: string
    lot?: string
    subdivision?: string
    zoning?: string
    buildings?: number
    edge?: boolean
    sqft?: number
    outline?: Point[][]
  }
  matched?: string
  assessor?: string
  collector?: string
  recorder?: string
  recorderEmail?: string
  assessorEmail?: string
  greeneTax?: { year: number; name: string }
  nixaOwner?: string
  organizations?: ListedOffice[]
  missing: string[]
  district?: string
  footprint?: { outline: Point[][]; sqft: number; source: string }
  lot?: {
    number?: string
    subdivision?: string
    sqft?: number
    outline?: Point[][]
  }
  plat?: { subdivision?: string; recorded?: string }
  parcel?: string
  parcelOutline?: Point[][]
  jasperMap?: {
    parcel: string
    acres?: number
    mapStreet?: string
    owner?: string
  }
  taney?: {
    parcel: string
    owner?: string
    assessed?: number
    recorded?: string
    acres?: number
    subdivision?: string
  }
  building?: { type?: string; units?: number }
  permits?: { id: string; type: string; month: number; page: number }[]
  permitHistory?: { id: string; type: string; period: string; url: string }[]
  permit?: string
  history?: {
    parcel?: string
    assessed?: number
    appraised?: number
    acres?: number
    subdivision?: string
    built?: number
    remodeled?: number
    living?: number
    stories?: number
    beds?: number
    baths?: number
    halfBaths?: number
    basement?: string
    sale?: string
  }
}
export type Journey = {
  stops: number[]
  miles: number
  minutes: number
  line: Point[]
  offsets: number[]
  legs: { miles: number; minutes: number }[]
}
export type MapInfo = {
  region?: {
    addresses: number
    markers: number
    parcels: number
    buildings: number
    tiles: number
    withoutOutline: number
    counties: {
      name: string
      x: number
      y: number
      points: number
      parcels: number
      buildings: number
      withoutOutline: number
    }[]
  }
  directoryRelease?: string
  addressRelease?: string
  outlineRelease?: string
  springfield: string
  indexDate: string
  streets: string
  route: boolean
  notices?: string
}

export const minCostParts = ['price', 'repairs', 'closing', 'rent', 'expenses', 'loan'] as const
export type Costs = Record<(typeof minCostParts)[number], number>
export function rentalMath(c: Costs) {
  if (minCostParts.some((k) => !Number.isFinite(c[k]) || c[k] < 0 || c[k] > 1e9) || !c.price) return null
  const basis = c.price + c.repairs + c.closing
  const net = c.rent - c.expenses
  return {
    basis,
    net,
    monthly: net - c.loan,
    annual: (net - c.loan) * 12,
    yieldPct: (100 * net * 12) / basis,
  }
}
