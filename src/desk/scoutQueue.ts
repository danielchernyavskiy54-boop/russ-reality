import { countyKey } from './county.ts'
import { locationFields } from './ownerRecords.ts'
import { parcelPin, pinKey, pinOf } from './region.ts'
import { hasRecord, lotKey, lotName, lotResults, trend, unreviewed } from './research.ts'
import { isPin, sortedSites, type Atlas, type Site, type Street } from './scouting.ts'

type Task = { site: Site; section?: 'records' | 'condition'; pending: number }
type Stop = { street: Street; remaining: number; recent: number; previous: number; delta: number }

function streetAddress(title: string) {
  const loc = locationFields(title)
  // Incomplete street-only entries are enough to suppress a possible duplicate
  // on the Nixa list. They are never enough to identify the owner or county.
  const key = countyKey({ ...loc, city: loc.city || 'Nixa' })
  return key && key.number + '|' + key.street
}

function siteKeys(atlas: Atlas, site: Site) {
  const study = site.study
  const point = pinOf(atlas, site)
  const address = streetAddress(site.title)
  const parcel = study?.parcel.toUpperCase().replace(/[ .-]/g, '')
  return [
    study?.reference && 'ref:' + study.reference,
    point && 'pin:' + pinKey(point),
    address && 'address:' + address,
    parcel && 'parcel:' + parcel,
    site.street && !isPin(site) && 'watch:' + site.street,
  ].filter((key): key is string => !!key)
}

// A reminder always outranks a suggestion. Respect the owner's request even
// when the same site was saved twice under different titles.
export function nextTasks(atlas: Atlas, sites: Site[], today: string) {
  const blocked = new Set(sites.filter((s) => s.study?.doNotContact).flatMap((s) => siteKeys(atlas, s)))
  const tasks: Task[] = []
  const streets = new Map(atlas.streets.map((street) => [street.id, street]))
  for (const site of sortedSites(sites)) {
    const r = site.study
    if (site.done || r?.doNotContact || (site.due && site.due > today)) continue
    const keys = siteKeys(atlas, site)
    if (keys.some((k) => blocked.has(k))) continue
    const s = streets.get(site.street)
    const pending = s && !isPin(site) && r?.watchThrough ? unreviewed(s, r.watchThrough) : 0
    const individual = (!site.street || isPin(site)) && !r?.reference.startsWith('work-')
    const records =
      individual &&
      (site.step === 'Check county records' ||
        (site.step === 'Check the property' && !!streetAddress(site.title) && (!r || !hasRecord(r))))
    const condition = individual && site.step === 'Check site condition'
    if (
      !site.due &&
      !pending &&
      !(records && (!r || !hasRecord(r))) &&
      !(condition && (!r?.observed || r.observation === 'Could not tell'))
    )
      continue
    tasks.push({ site, pending, section: records ? 'records' : condition ? 'condition' : undefined })
    keys.forEach((k) => blocked.add(k))
  }
  return tasks.sort(
    (a, b) =>
      Number(!!b.site.due) - Number(!!a.site.due) ||
      a.site.due.localeCompare(b.site.due) ||
      b.pending - a.pending,
  )
}

// Only count unreviewed map candidates. Avoid re-suggesting a manual address,
// regional pin or a completed or excluded lot with a different saved title.
export function remainingLots(atlas: Atlas, sites: Site[], query = '') {
  const hidden = new Set(
    sites.filter((s) => s.street && !isPin(s) && s.study?.doNotContact).map((s) => s.street),
  )
  const known = new Set(sites.flatMap((site) => siteKeys(atlas, site)))
  return lotResults(atlas, query, sites, 'Not saved').filter(({ lot, street }) => {
    if (hidden.has(street.id)) return false
    if (known.has('ref:' + lotKey(lot))) return false
    if (known.has('address:' + streetAddress(lotName(lot, street) + ', Nixa'))) return false
    return !known.has('pin:' + pinKey(parcelPin(atlas, lot).point))
  })
}

export function suggestedStreets(atlas: Atlas, sites: Site[]) {
  const groups = new Map<string, Stop>()
  for (const { street } of remainingLots(atlas, sites)) {
    const stop = groups.get(street.id) || { street, ...trend(street), remaining: 0 }
    stop.remaining++
    groups.set(street.id, stop)
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.recent - a.recent ||
      b.delta - a.delta ||
      b.remaining - a.remaining ||
      a.street.name.localeCompare(b.street.name),
  )
}
