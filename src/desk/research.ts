import type { Atlas, Point, Site, Street } from './scouting.ts'

export type Lot = {
  street: string
  number: number
  subdivision: string
  lot: string
  sqft: number
  x: number
  y: number
  outline: string
}

export type WorkArea = {
  name: string
  center: Point
  path: string
  records: { id: string; month: number; page: number }[]
}
export type Research = {
  dates: { lots: string; houses: string; addresses: string }
  addresses: number
  land: Lot[]
  work: WorkArea[]
}
export const counties = ['Christian', 'Greene', 'Other'] as const
export const records = ['County parcel map', 'Recorded deed', 'Owner provided'] as const
export const observations = [
  'No building visible',
  'Building already there',
  'Roof or gutter damage',
  'Broken window or door',
  'Siding or masonry damage',
  'Work in progress',
  'No visible issue',
  'Could not tell',
] as const
export const goals = ['Sell land', 'Build on owned land', 'Remodel'] as const
export const providers = [
  {
    id: 'bussell',
    name: 'Bussell Homes',
    goal: 'Sell land',
    why: 'Accepts land submissions. Ask which locations and lot sizes they’re considering.',
    href: 'https://bussell-homes.com/sell-land-to-bussell/',
  },
  {
    id: 'daher',
    name: 'Daher Construction',
    goal: 'Build on owned land',
    why: 'Builds custom homes in Nixa. Ask about access, slope and utility costs.',
    href: 'https://daherconstructiononline.com/nixa-mo/',
  },
  {
    id: 'arcnova',
    name: 'ArcNova Homes',
    goal: 'Build on owned land',
    why: 'Offers site walks for custom builds around Springfield and the Ozarks.',
    href: 'https://arcnovahomes.com/build-on-your-lot/',
  },
  {
    id: 'ha',
    name: 'H.A. Construction Design',
    goal: 'Remodel',
    why: 'Nixa firm offering residential repairs, additions and renovations.',
    href: 'https://haconstructiondesign.com/residential/',
  },
] as const
type Provider = (typeof providers)[number]
export type ResearchNotes = {
  reference: string
  county: (typeof counties)[number] | ''
  parcel: string
  record: (typeof records)[number] | ''
  owner: string
  checked: string
  observation: (typeof observations)[number] | ''
  observed: string
  goal: (typeof goals)[number] | ''
  builder: Provider['id'] | ''
  permission: string
  doNotContact: boolean
  watchThrough: number
}
export const emptyNotes: ResearchNotes = {
  reference: '',
  county: '',
  parcel: '',
  record: '',
  owner: '',
  checked: '',
  observation: '',
  observed: '',
  goal: '',
  builder: '',
  permission: '',
  doNotContact: false,
  watchThrough: 0,
}

export const lotKey = (lot: Lot) => 'lot-' + lot.street + '-' + lot.number
export const workKey = (area: WorkArea) => 'work-' + area.name.toLowerCase().replaceAll(' ', '-')
export const lotName = (lot: Lot, street: Street) => lot.number + ' ' + street.name
export const builderFor = (r: ResearchNotes) => providers.find((p) => p.id === r.builder && p.goal === r.goal)
export const hasRecord = (r: ResearchNotes) =>
  !!(r.county && r.parcel.trim() && r.owner.trim() && r.record && r.checked)
export const canIntroduce = (r: ResearchNotes) =>
  !r.doNotContact && hasRecord(r) && !!builderFor(r) && !!r.permission
// Intentionally omit names, addresses, parcel IDs, contact information and quotes.
export function introduction(r: ResearchNotes) {
  if (!canIntroduce(r)) return ''
  const subject =
    r.goal === 'Sell land'
      ? 'a landowner who is considering a sale'
      : r.goal === 'Build on owned land'
        ? 'an owner planning to build on their lot'
        : 'an owner considering a remodel'
  const question =
    r.goal === 'Sell land'
      ? 'What area and lot size are you looking for right now?'
      : 'Are you taking on projects there, and what would you need for a first look?'
  const area = !r.county || r.county === 'Other' ? '' : ' in ' + r.county + ' County'
  return (
    'Hi ' +
    builderFor(r)!.name +
    ' team, this is Russ with The Agency Real Estate. I have permission to connect you with ' +
    subject +
    area +
    '. ' +
    question
  )
}

export function changeNotes(prev: ResearchNotes, update: Partial<ResearchNotes>) {
  const next = { ...prev, ...update }
  if (
    next.county !== prev.county ||
    next.parcel !== prev.parcel ||
    next.owner !== prev.owner ||
    next.record !== prev.record
  ) {
    next.checked = ''
  }
  if (!next.county) {
    next.parcel = ''
    next.owner = ''
    next.record = ''
  }
  if (next.goal !== prev.goal) next.builder = ''
  if (
    next.owner !== prev.owner ||
    next.builder !== prev.builder ||
    next.goal !== prev.goal ||
    next.parcel !== prev.parcel ||
    next.county !== prev.county ||
    next.record !== prev.record ||
    next.checked !== prev.checked ||
    next.doNotContact ||
    !hasRecord(next) ||
    !builderFor(next)
  )
    next.permission = ''
  if (!next.observation) next.observed = ''
  return next
}

export function lotResults(
  atlas: Atlas,
  query: string,
  sites: Site[],
  filter: 'All' | 'Not saved' | 'Saved',
) {
  const lookup = new Map(atlas.streets.map((s) => [s.id, s]))
  const pins = new Map(
    sites.filter((s) => s.x != null).map((s) => [lookup.get(s.street)?.area + '/' + s.x + '/' + s.y, s]),
  )
  const refs = new Map(sites.filter((s) => s.study?.reference).map((s) => [s.study!.reference, s]))
  const tokens = query.toLowerCase().trim().split(/\s+/)
  return (atlas.research?.land ?? [])
    .flatMap((lot) => {
      const street = lookup.get(lot.street)
      if (!street) return []
      const saved = refs.get(lotKey(lot)) || pins.get(street.area + '/' + lot.x + '/' + lot.y)
      if ((filter === 'Not saved' && saved) || (filter === 'Saved' && !saved)) return []
      const haystack = [lotName(lot, street), lot.subdivision, 'Lot ' + lot.lot].join(' ').toLowerCase()
      if (!tokens.every((word) => haystack.includes(word))) return []
      return [{ lot, street, saved }]
    })
    .sort(
      (a, b) =>
        a.lot.subdivision.localeCompare(b.lot.subdivision) ||
        a.street.name.localeCompare(b.street.name) ||
        a.lot.number - b.lot.number,
    )
}
export function trend(street: Street) {
  const sum = (numbers: number[]) => numbers.reduce((n, v) => n + v, 0)
  const recent = sum(street.months.slice(-2))
  const previous = sum(street.months.slice(-4, -2))
  return { recent, previous, delta: recent - previous }
}
export function unreviewed(street: Street, through: number) {
  if (!through) return 0
  return street.months.slice(through).reduce((n, v) => n + v, 0)
}

// Suggestions are deliberately bounded. No model text becomes a site note.
export const photoHints = {
  unclear: 'This photo is hard to judge. Try a clear, closer view of one exterior.',
  none: 'No specific detail stood out. Check the original photo and confirm on site.',
  roof: 'Look closely at the roof covering. Check whether a gap is visible or just a shadow.',
  opening: 'Check the windows and doors for a broken or covered opening.',
  wall: 'Check the exterior wall for a gap in the siding or masonry.',
  work: 'Look for active construction. Check the latest permit before drawing conclusions.',
} as const
export type PhotoHint = keyof typeof photoHints
