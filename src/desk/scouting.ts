import type { Research, ResearchNotes } from './research.ts'

// Coordinates are image-relative thousandths. The Nixa frames keep fixed extents so a
// saved pin stays in the same place if we replace an aerial with a newer survey.
export type Point = [number, number]
export type Frame = {
  size: number
  center: Point
  nw: Point
  ne: Point
  sw: Point
  se: Point
  change?: { x: number; y: number; text: string }
}
export type Street = {
  id: string
  name: string
  months: number[]
  pages?: Record<number, number>
  area: string
  path: string
  cityPoint: Point
  projects?: { name: string; href: string }[]
  body?: string
  ask?: string
  warning?: string
}
export type Atlas = {
  research?: Research
  city: Frame
  reports: string[]
  streets: Street[]
  areas: Record<string, Frame>
  unmapped: number
}
export const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct']
export function reportUrl(atlas: Atlas, street: Street, i: number) {
  const page = street.pages?.[i] ?? (i === 3 ? 5 : 1)
  return atlas.reports[i] + (page > 1 ? '#page=' + page : '')
}
export const steps = [
  'Check the property',
  'Check zoning',
  'Confirm utilities',
  'Ask the city',
  'Check county records',
  'Check site condition',
  'Review new permits',
  'Talk to a builder',
  'Follow up',
] as const
export type ScoutDraft = {
  study?: ResearchNotes
  pin?: Point
  street: string
  x: number | null
  y: number | null
  title: string
  step: (typeof steps)[number]
  due: string
  notes: string
  person: number | null
  done: boolean
}
export type Site = ScoutDraft & {
  id: number
  revision: number
  updated: string
  actor: string
}

export const count = (street: Street, start = 0, end = street.months.length) =>
  street.months.slice(start, end).reduce((sum, n) => n + sum, 0)
export const recent = (s: Street) => count(s, 6)
export const emerging = (s: Street) => recent(s) > 0 && !count(s, 0, 6)
export type Period = 'All' | 'Jul–Oct' | 'New since July'
export const periods: Period[] = ['All', 'Jul–Oct', 'New since July']
export const inPeriod = (s: Street, period: Period) => (period === 'All' ? count(s) : recent(s))
export function rankedStreets(streets: Street[], period: Period, search = '') {
  const words = search.trim().toLowerCase().split(/\s+/)
  return streets
    .filter((s) => {
      const haystack = [s.name, ...(s.projects?.map((p) => p.name) || [])].join(' ').toLowerCase()
      return (
        (period !== 'New since July' || emerging(s)) &&
        inPeriod(s, period) > 0 &&
        words.every((w) => haystack.includes(w))
      )
    })
    .sort((a, b) => inPeriod(b, period) - inPeriod(a, period) || a.name.localeCompare(b.name))
}
export function sortedSites(sites: Site[]) {
  return [...sites].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      (a.done || !a.due ? 'z' : a.due).localeCompare(b.done || !b.due ? 'z' : b.due) ||
      b.updated.localeCompare(a.updated) ||
      b.id - a.id,
  )
}
export const dueSites = (sites: Site[], today: string) =>
  sortedSites(sites.filter((s) => !s.done && s.due && s.due <= today))
export const isPin = (s: Pick<ScoutDraft, 'x' | 'y'>) => s.x != null && s.y != null
export function sameView(atlas: Atlas, street: string, other: string) {
  const frame = atlas.streets.find((s) => s.id === street)?.area
  return !!frame && atlas.streets.some((s) => s.id === other && s.area === frame)
}
export function matchesSite(s: Site, q: string) {
  const r = s.study
  return [
    s.title,
    s.notes,
    s.step,
    s.street,
    r?.parcel,
    r?.owner,
    r?.county,
    r?.builder,
    r?.goal,
    r?.observation,
  ]
    .join(' ')
    .toLowerCase()
    .includes(q.trim().toLowerCase())
}
export function location(frame: Frame, x: number, y: number) {
  // Bilinear interpolation of the four WGS84 corners. Only for orientation.
  const at = (i: number) => {
    const mix = (a: number, b: number, t: number) => a + ((b - a) * t) / 1000
    return mix(mix(frame.nw[i], frame.ne[i], x), mix(frame.sw[i], frame.se[i], x), y).toFixed(5)
  }
  return at(1) + ', ' + at(0)
}
export function draftFor(street?: Street, point?: Point): ScoutDraft {
  return {
    title: street ? street.name + (point ? ' · pin' : '') + ', Nixa' : '',
    street: street?.id || '',
    x: point?.[0] ?? null,
    y: point?.[1] ?? null,
    person: null,
    due: '',
    step: street && !point ? 'Ask the city' : 'Check the property',
    notes: '',
    done: false,
  }
}
export function summary(s: Street) {
  const active = s.months.map((n, i) => (n ? months[i] : '')).filter(Boolean)
  const n = count(s)
  const times = active.length === 1 ? 'in ' + active[0] : 'from ' + active[0] + ' to ' + active.at(-1)
  return n === 1
    ? 'One new residential permit appeared in the ' + active[0] + ' report.'
    : n + ' new residential permits appeared ' + times + '.'
}

export type Cluster = { x: number; y: number; streets: Street[] }
// Merge points that would overlap on a phone. A marker represents an area, never a parcel.
export function clusters(ranked: Street[]) {
  const groups: Cluster[] = ranked.map((s) => ({ x: s.cityPoint[0], y: s.cityPoint[1], streets: [s] }))
  while (groups.length > 1) {
    let pair: [number, number] | null = null
    let smallest = 156
    for (let i = 0; i < groups.length; i++)
      for (let j = i + 1; j < groups.length; j++) {
        const d = Math.hypot(groups[i].x - groups[j].x, groups[i].y - groups[j].y)
        if (d < smallest) {
          smallest = d
          pair = [i, j]
        }
      }
    if (!pair) break
    const [a, b] = pair
    const list = [...groups[a].streets, ...groups[b].streets]
    const mid = (i: number) => list.reduce((sum, s) => sum + s.cityPoint[i], 0) / list.length
    groups[a] = { x: mid(0), y: mid(1), streets: list }
    groups.splice(b, 1)
  }
  return groups
}
