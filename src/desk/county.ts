import { countyName, type OwnerRow } from './ownerRecords.ts'
import { streetKey } from './tracing.ts'

export type LocalCounty = 'Christian' | 'Greene'
export type CountyIndex = {
  version: 1
  asOf: string
  notice: string
  count: number
  streets: Record<string, Record<string, string>>
}
type Location = Pick<OwnerRow, 'address' | 'city' | 'zip'> & { county?: string }
export type CountyAdvice = { county?: LocalCounty; issue?: string }
const directions = new Map(
  Object.entries({
    NORTH: 'N',
    SOUTH: 'S',
    EAST: 'E',
    WEST: 'W',
    NORTHEAST: 'NE',
    NORTHWEST: 'NW',
    SOUTHEAST: 'SE',
    SOUTHWEST: 'SW',
  }),
)

// A postal city can cross a county line. Match a full street and city against
// actual mapped points. Preserve units, fractions and directionals.
export function countyKey({ address, city }: Pick<Location, 'address' | 'city'>) {
  const town = city.trim().toUpperCase().replace(/\s+/g, ' ')
  const line = streetKey(address)
  const parts = /^(\d+[A-Z]?) ([A-Z0-9][A-Z0-9 '#&/()-]*)$/.exec(line)
  if (!parts || !/^[A-Z]+(?:[ '-][A-Z]+)*$/.test(town) || !/[A-Z]/.test(parts[2])) return
  const road = parts[2].replace(/^[A-Z]+(?= )/, (w) => directions.get(w) ?? w)
  return { street: town + '|' + road, number: parts[1] }
}

export function countyAdvice(index: CountyIndex | null | undefined, row: Location): CountyAdvice {
  if (!index) return {}
  const k = countyKey(row)
  const value = k && index.streets[k.street]?.[k.number]
  if (!value || !/^[CG]\d{5}$/.test(value)) return {}
  if (row.zip && row.zip !== value.slice(1))
    return { issue: 'The ZIP differs from the map. Check the address.' }
  const county = value[0] === 'C' ? 'Christian' : 'Greene'
  const supplied = countyName(row.county || '')
  if (supplied && supplied.toLowerCase() !== county.toLowerCase())
    return { issue: 'The county differs from the map. Check the parcel.' }
  return { county }
}

export function validCountyIndex(data: CountyIndex) {
  return (
    data?.version === 1 &&
    /^\d{4}-\d{2}-\d{2}$/.test(data.asOf) &&
    typeof data.notice === 'string' &&
    data.count > 0 &&
    !!data.streets &&
    typeof data.streets === 'object' &&
    !Array.isArray(data.streets)
  )
}

// Skip only duplicate plain addresses. Never collapse rows with names, units
// that differ, conflicting ZIP codes, or parcel information.
export function uniqueAddresses(rows: OwnerRow[]) {
  const seen = new Set<string>()
  return rows.filter((r) => {
    if (r.owner || r.parcel || r.county || r.joint || r.asOf || r.source || r.siteId) return true
    const k = countyKey(r)
    if (!k) return true
    const id = k.number + '|' + k.street + '|' + r.zip
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}
