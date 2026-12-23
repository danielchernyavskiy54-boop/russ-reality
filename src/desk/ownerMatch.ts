import type { Site } from './scouting.ts'
import { streetKey } from './tracing.ts'
import { countyName, emptyOwner, locationFields, savedOwner, type OwnerRow } from './ownerRecords.ts'

const fold = (s: string) => s.normalize('NFC').toUpperCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
const parcelKey = (s: string) => fold(s).replace(/[ .-]/g, '')
const directions: Record<string, string> = {
  NORTH: 'N',
  SOUTH: 'S',
  EAST: 'E',
  WEST: 'W',
  NORTHEAST: 'NE',
  NORTHWEST: 'NW',
  SOUTHEAST: 'SE',
  SOUTHWEST: 'SW',
}
const suffix = /^(JR|SR|II|III|IV|V)$/
const group =
  /(?:&|\/|\+|;|\b(?:AND|OR|ET AL|ET UX|TRUST|TRUSTEE|TRUSTEES|TR|LLC|LLP|LP|LTD|INC|CO|COMPANY|CORP|CORPORATION|FAMILY|HOLDINGS|FOUNDATION|REVOCABLE)\b)/
// Use explicit legal wording only. "Real Estate" in a company name is common.
const estate = /^(?:THE )?ESTATE OF\s+\S|\bESTATE$/
function nameKey(s: string) {
  const raw = fold(s).replaceAll('.', '')
  const entity = group.test(raw) || raw.split(',').length > 2
  const hasEstate = estate.test(raw) && !/\bREAL ESTATE$/.test(raw)
  const title = hasEstate ? raw.replace(/^(?:THE )?ESTATE OF | ESTATE$/g, '') : raw
  const parts = title.split(',').map((x) => x.trim())
  const direct =
    !entity && parts.length === 2 && parts[1] && !suffix.test(parts[1])
      ? parts[1] + ' ' + parts[0]
      : parts.join(' ')
  const names = direct.split(/\s+/).filter(Boolean)
  const base = names.filter((w) => !suffix.test(w))
  const incomplete =
    base.length < 2 ||
    !base.every((w) => /^[\p{L}'-]+$/u.test(w)) ||
    base[0]?.length === 1 ||
    base.at(-1)?.length === 1
  // County exports sometimes omit the comma in LAST FIRST MIDDLE.
  // Treat that order as a possible lookup only, never an exact agreement.
  const pair = base.length >= 2 ? [base[0], base.at(-1)].sort().join(' ') : ''
  const alternate =
    base.length === 3 && !raw.includes(',') && base[2].length === 1 ? [base[0], base[1]].sort().join(' ') : ''
  return { full: names.join(' '), pair, alternate, entity, hasEstate, incomplete }
}

function keys(row: OwnerRow) {
  const name = nameKey(row.owner)
  const address = fold(row.address).replace(
    /\s*(?:#|\b(?:APARTMENT|APT|STE|SUITE|UNIT)\b\.?\s*#?)\s*([\w-]+)$/,
    ' UNIT $1',
  )
  const [base, unit = ''] = address.split(' UNIT ')
  const street = streetKey(base).replace(
    /^(\d+[A-Z]? )([A-Z]+)(?= )/,
    (_, number, w) => number + (directions[w] || w),
  )
  return {
    row,
    name,
    street,
    unit,
    city: fold(row.city),
    county: /^(?:other|unknown|n\/a)$/i.test(row.county) ? '' : fold(countyName(row.county)),
    parcel: parcelKey(row.parcel),
  }
}
type Entry = ReturnType<typeof keys>
type Lookup = Map<string, Entry[]>
const add = (map: Lookup, k: string, v: Entry) => {
  if (!k) return
  if (!map.has(k)) map.set(k, [])
  map.get(k)!.push(v)
}
const distinctKey = (r: Entry) =>
  JSON.stringify([
    r.name.full,
    r.name.hasEstate,
    r.street,
    r.unit,
    r.city,
    r.county,
    r.parcel,
    r.row.zip,
    r.row.joint,
  ])
const parcelTag = (r: Entry) => (r.county && r.parcel ? r.county + '|' + r.parcel : '')
const addressTag = (r: Entry) => (r.street && r.city ? r.street + '|' + r.unit + '|' + r.city : '')

export function ownerIndex(sites: Site[], imported: OwnerRow[]) {
  const streets: Lookup = new Map(),
    parcels: Lookup = new Map(),
    names: Lookup = new Map()
  const seen = new Set<string>(),
    blockedParcel = new Set<string>(),
    blockedStreet = new Set<string>()
  const siteAddresses = new Map<string, number[]>()
  const siteParcels = new Map<string, number[]>()
  const saved: OwnerRow[] = []
  const estates: OwnerRow[] = []
  for (const site of sites) {
    const r = keys({
      ...emptyOwner,
      ...locationFields(site.title),
      parcel: site.study?.parcel || '',
      county: site.study?.county || '',
    })
    if (site.study?.doNotContact) {
      if (r.parcel) blockedParcel.add(r.parcel)
      if (r.street) blockedStreet.add(r.street)
      continue
    }
    const address = addressTag(r),
      parcel = parcelTag(r)
    if (address) siteAddresses.set(address, [...(siteAddresses.get(address) || []), site.id])
    if (parcel) siteParcels.set(parcel, [...(siteParcels.get(parcel) || []), site.id])
    const record = savedOwner(site)
    if (record) saved.push(record)
  }
  let skipped = 0,
    duplicates = 0,
    checked = 0
  for (const row of [...saved, ...imported]) {
    const r = keys(row)
    if (blockedParcel.has(r.parcel) || blockedStreet.has(r.street)) {
      skipped++
      continue
    }
    const key = distinctKey(r)
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    if (row.siteId) checked++
    if (r.name.hasEstate && !r.name.entity) estates.push(row)
    add(streets, r.street, r)
    add(streets, addressTag(r), r)
    add(parcels, r.parcel, r)
    add(parcels, parcelTag(r), r)
    for (const key of new Set([r.name.full, r.name.pair, r.name.alternate])) add(names, key, r)
  }
  return {
    streets,
    parcels,
    names,
    estates,
    count: seen.size,
    checked,
    duplicates,
    skipped,
    blockedParcel,
    blockedStreet,
    siteAddresses,
    siteParcels,
  }
}
export type OwnerIndex = ReturnType<typeof ownerIndex>
export const outcomes = {
  agree: 'Names agree',
  review: 'Needs review',
  different: 'Different name',
  missing: 'No record',
  found: 'Owner on file',
  withheld: 'Withheld',
}
export type Outcome = keyof typeof outcomes
export type OwnerCheck = {
  query: OwnerRow
  status: Outcome
  reason: string
  rows: OwnerRow[]
  reviewSite?: number
}

// A search by name can find candidate records. It cannot establish identity.
// For agreement require a separately supplied address + city or parcel + county.
export function checkOwner(index: OwnerIndex, query: OwnerRow): OwnerCheck {
  const q = keys(query)
  const answer = (status: Outcome, reason: string, hits: Entry[] = []): OwnerCheck => ({
    query,
    status,
    reason,
    rows: hits.slice(0, 6).map((h) => h.row),
  })
  if (index.blockedStreet.has(q.street) || index.blockedParcel.has(q.parcel))
    return answer('withheld', 'Possible do-not-contact match. This property is excluded from review.')
  const missing = (): OwnerCheck => {
    // An unverified site is a place to check, never ownership evidence.
    const ids = new Set([
      ...(index.siteAddresses.get(addressTag(q)) || []),
      ...(index.siteParcels.get(parcelTag(q)) || []),
    ])
    if (ids.size > 1) return answer('review', 'Multiple saved sites fit. Check the property in Saved.')
    if (ids.size)
      return {
        ...answer('missing', 'Already in Saved. Check the county record to finish this site.'),
        reviewSite: [...ids][0],
      }
    return answer('missing', 'No matching property in the records loaded here.')
  }
  let hits: Entry[]
  if (!q.parcel && !q.street) {
    if (!q.name.full) return missing()
    const byName = new Set(
      [q.name.full, q.name.pair, q.name.alternate].flatMap((k) => index.names.get(k) || []),
    )
    hits = [...byName].filter((r) => !q.county || !r.county || q.county === r.county)
    if (!hits.length) return answer('missing', 'No matching name in the records loaded here.')
    return answer(
      'review',
      hits.length > 6
        ? 'Several possible records. Add the street or parcel to narrow the search.'
        : 'A name alone is not enough. Compare the address or parcel with a separate source.',
      hits,
    )
  }
  const byParcel = index.parcels.get(parcelTag(q)) || index.parcels.get(q.parcel) || []
  const byStreet = index.streets.get(addressTag(q)) || index.streets.get(q.street) || []
  if (byStreet.length + byParcel.length > 250)
    return answer('review', 'Too many possible properties. Add the county and parcel or narrow the file.')
  const candidates = new Set([...byParcel, ...byStreet])
  hits = [...candidates].filter(
    (r) =>
      !(q.county && r.county && q.county !== r.county) &&
      !(q.city && r.city && q.city !== r.city && !(q.parcel && r.parcel === q.parcel)),
  )
  if (!hits.length) return missing()
  if (q.unit) {
    const specific = hits.filter((r) => !r.unit || r.unit === q.unit || (q.parcel && q.parcel === r.parcel))
    if (!specific.length)
      return answer('review', 'The building is on file, but that unit is missing. Check the unit number.')
    hits = specific
  }
  const review = (reason: string) => answer('review', reason, hits)
  if (hits.length > 1)
    return review(
      hits.length > 6
        ? 'More than six records fit. Add the parcel or narrow the file.'
        : 'Multiple records fit this property. Check the unit, parcel and most recent deed.',
    )
  const r = hits[0]
  if (q.parcel && r.parcel && q.parcel !== r.parcel)
    return review('The address lines up but the parcel numbers differ.')
  if (q.street && r.street && q.street !== r.street)
    return review('The parcel lines up but the street addresses differ.')
  if (q.unit !== r.unit && q.street && r.street)
    return review('Check the unit number. It is different or missing.')
  if ((q.city && r.city && q.city !== r.city) || (query.zip && r.row.zip && query.zip !== r.row.zip))
    return review('The city or ZIP differs. Verify the property location.')
  const byId = !!parcelTag(q) && parcelTag(q) === parcelTag(r)
  const byAddress = !!addressTag(q) && addressTag(q) === addressTag(r) && /^\d+[A-Z]?\s+\S+/.test(q.street)
  if (!byId && !byAddress)
    return review('Confirm the street and city or the parcel number and county on both records.')
  if (r.name.entity || q.name.entity || query.joint || r.row.joint)
    return review('A joint owner, trust or organization may be involved. Read the ownership record.')
  if (!q.name.full)
    return answer('found', 'Recorded name only. Check the latest deed before relying on it.', hits)
  if (q.name.incomplete || r.name.incomplete) return review('Check the full first and last names.')
  if (q.name.full !== r.name.full) {
    if (q.name.pair === r.name.pair || q.name.pair === r.name.alternate || q.name.alternate === r.name.pair)
      return review('Check the middle name, suffix and name order.')
    return answer(
      'different',
      'The owner on file has a different name. Check for a transfer or spelling difference.',
      hits,
    )
  }
  if (r.name.hasEstate || q.name.hasEstate)
    return review('The names line up, but one record refers to an estate. Verify who holds title.')
  return answer('agree', byId ? 'Same name, parcel and county.' : 'Same name, street and city.', hits)
}
