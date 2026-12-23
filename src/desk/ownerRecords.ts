import type { Site } from './scouting.ts'
import { hasRecord } from './research.ts'

// Only the columns needed for a property check are kept. Files stay in this tab.
export type OwnerRow = {
  owner: string
  address: string
  city: string
  county: string
  parcel: string
  zip: string
  asOf: string
  joint: boolean
  siteId?: number
  source?: string
}

export const emptyOwner: OwnerRow = {
  owner: '',
  address: '',
  city: '',
  county: '',
  parcel: '',
  zip: '',
  asOf: '',
  joint: false,
}
export const ownerHeader = 'Owner,Address,City,County,Parcel,State,ZIP,As of'
export const maxOwnerBytes = 5 * 1024 * 1024
export const ownerLimits = { records: 25000, checks: 1000 }
export type FileKind = keyof typeof ownerLimits
const clean = (s: string) => s.trim().replace(/\s+/g, ' ')
export const countyName = (s: string) =>
  clean(s)
    .replace(/,?\s+(?:MO|MISSOURI)$/i, '')
    .replace(/\s+COUNTY$/i, '')
    .trim()

// The mailing address can belong to an unrelated taxpayer. Never substitute it
// for the site address. Keep parcel IDs as text, including all leading zeroes.
const headings = {
  owner: [
    'owner',
    'ownername',
    'ownerofrecord',
    'propertyowner',
    'recordowner',
    'owner1',
    'owner1name',
    'owner1fullname',
    'ownername1',
    'fullname',
    'name',
    'estatename',
    'nameofdecedent',
    'decedent',
    'decedentname',
  ],
  first: ['first', 'firstname', 'ownerfirstname', 'owner1firstname'],
  middle: ['middle', 'middlename', 'middleinitial', 'ownermiddlename', 'owner1middlename'],
  last: ['last', 'lastname', 'surname', 'ownerlastname', 'owner1lastname'],
  suffix: ['suffix', 'ownersuffix', 'owner1suffix'],
  joint: ['owner2', 'ownername2', 'owner2name', 'coowner', 'coownername', 'owner2lastname', 'secondowner'],
  address: [
    'address',
    'street',
    'streetaddress',
    'propertyaddress',
    'propertyaddress1',
    'situs',
    'situsaddress',
    'situsstreetaddress',
    'siteaddress',
    'physicaladdress',
    'propertylocation',
    'propertylocationaddress',
    'fulladdress',
  ],
  unit: ['unit', 'apt', 'apartment', 'unitnumber', 'propertyunit', 'situsunit', 'suite'],
  city: ['city', 'sitecity', 'propertycity', 'situscity', 'physicalcity', 'propertyaddresscity'],
  state: ['state', 'sitestate', 'propertystate', 'situsstate', 'physicalstate', 'propertyaddressstate'],
  zip: [
    'zip',
    'zipcode',
    'propertyzip',
    'propertyzipcode',
    'sitezip',
    'situszip',
    'postalcode',
    'situszipcode',
  ],
  county: ['county', 'countyname', 'propertycounty', 'situscounty', 'sitecounty'],
  parcel: [
    'parcel',
    'parcelid',
    'parcelnumber',
    'parcelno',
    'apn',
    'taxid',
    'taxparcel',
    'taxparcelid',
    'taxparcelnumber',
    'assessorparcelnumber',
    'assessorsparcelnumber',
    'parcelnum',
    'propertyid',
  ],
  asOf: [
    'asof',
    'asofdate',
    'recorddate',
    'recordeddate',
    'recordingdate',
    'checked',
    'checkeddate',
    'verifiedon',
  ],
}

// Use comma or tab delimiters, quoted commas, embedded newlines and doubled
// quotes. Reject broken rows rather than moving a name to the wrong property.
function* table(input: string) {
  if (input.length > maxOwnerBytes || new TextEncoder().encode(input).length > maxOwnerBytes)
    throw Error('Use a file up to 5 MB.')
  if (input.includes('\0') || input.includes('\uFFFD')) throw Error('Save the file as UTF-8 CSV first.')
  const text = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+/, '')
  const delimiter = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n')).includes('\t')
    ? '\t'
    : ','
  let cells: string[] = [],
    field = '',
    quote = false,
    done = false,
    line = 1,
    start = 1
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quote) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quote = false
          done = true
        }
      } else {
        field += c
        if (c === '\n') line++
      }
    } else if (c === delimiter || c === '\n') {
      cells.push(clean(field))
      if (cells.length > 200) throw Error('Keep only the property columns and try again.')
      field = ''
      done = false
      if (c === '\n') {
        if (cells.some(Boolean)) yield { cells, line: start }
        line++
        start = line
        cells = []
      }
    } else if (c === '"' && !field.trim() && !done) {
      quote = true
      field = ''
    } else if (c === '"' || (done && c.trim())) {
      throw Error('Check quotation marks on line ' + start + '.')
    } else field += c
    if (field.length > 8192)
      throw Error('A field is too long on line ' + start + '. Keep just the property columns.')
  }
  if (quote) throw Error('Close the quotation mark on line ' + start + '.')
}

export function locationFields(address: string, city = '', zip = '') {
  address = address.trim().replace(/,\s*(?:USA?|UNITED STATES(?: OF AMERICA)?)$/i, '')
  const parts = address.split(',').map(clean)
  const street = parts.shift() || ''
  const unit = /^(?:(?:APT|UNIT|SUITE|STE)\b\.?\s*#?|#)\s*[\w-]+$/i.test(parts[0]) ? ' ' + parts.shift() : ''
  const place = parts.join(', ').replace(/(?:,\s*|\s+)(?:MO|MISSOURI)(?:\s+(\d{5})(?:-\d{4})?)?$/i, '')
  const endZip = address.match(/(?:,|\s)(?:MO|MISSOURI)\s+(\d{5})(?:-\d{4})?$/i)
  return { address: street + unit, city: city || place, zip: zip || endZip?.[1] || '' }
}

export function ownerFile(input: string, kind: FileKind) {
  const rows: OwnerRow[] = []
  let columns = 0,
    walk = false
  const keys = Object.keys(headings) as (keyof typeof headings)[]
  const position = new Map<keyof typeof headings, number>()
  for (const { cells, line } of table(input)) {
    // Existing walk lists can be plain address lines without a header.
    if (!columns) walk = kind === 'checks' && /^\d/.test(cells[0])
    if (walk) {
      // Address lines copied from a phone often include a country, a unit
      // after a comma, or a state and ZIP in the same cell as the city.
      if (cells.length === 1 && cells[0].includes(',')) cells.splice(0, 1, ...cells[0].split(',').map(clean))
      if (/^(?:USA?|UNITED STATES(?: OF AMERICA)?)$/i.test(cells.at(-1) || '')) cells.pop()
      if (cells.length >= 3 && /^(?:(?:APT|UNIT|SUITE|STE)\b\.?\s*#?|#)\s*[\w-]+$/i.test(cells[1])) {
        cells[0] += ' ' + cells[1]
        cells.splice(1, 1)
      }
      const town = cells[1]?.match(/^(.+?)\s+(MO|MISSOURI|[A-Z]{2})\s+(\d{5}(?:-\d{4})?)$/i)
      if (cells.length === 2 && town) cells.splice(1, 1, town[1], town[2], town[3])
      if (cells.length === 3 && /^\d{5}(?:-\d{4})?$/.test(cells[2])) cells.splice(2, 0, '')
      if (/^(?:MO|MISSOURI|[A-Z]{2})(?:\s+\d{5}(?:-\d{4})?)?$/i.test(cells[1] || ''))
        throw Error('Line ' + line + ' needs a city after the street.')
      if (!/^\d/.test(cells[0]) || cells.length > 4)
        throw Error('Line ' + line + ' needs street, city, state and optional ZIP.')
      columns = cells.length
      position.set('address', 0)
      position.set('city', 1)
      position.set('state', 2)
      position.set('zip', 3)
    }
    if (!columns) {
      columns = cells.length
      const headers = cells.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
      for (const k of keys) {
        const matches = headers.flatMap((h, i) => (headings[k].includes(h) ? [i] : []))
        if (matches.length > 1)
          throw Error('Keep just one ' + k + ' column. Use the property location, not a mailing address.')
        if (matches.length) position.set(k, matches[0])
      }
      if (kind === 'records' && !position.has('owner') && !(position.has('first') && position.has('last')))
        throw Error('Add a header row with Owner, or First Name and Last Name.')
      if (!position.has('address') && !(position.has('county') && position.has('parcel')))
        throw Error('Include a property Address or both County and Parcel. Mailing addresses cannot be used.')
      continue
    }
    if (rows.length >= ownerLimits[kind])
      throw Error('Use up to ' + ownerLimits[kind].toLocaleString('en-US') + ' rows at a time.')
    const bad = (s: string): never => {
      throw Error('Line ' + line + ' ' + s)
    }
    if (cells.length !== columns)
      bad('has a different column count. Put quotes around names or addresses with commas.')
    const get = (k: keyof typeof headings) => cells[position.get(k) ?? -1] || ''
    const owner =
      get('owner') || [get('first'), get('middle'), get('last'), get('suffix')].filter(Boolean).join(' ')
    const stateZip = get('state').match(/^(MO|MISSOURI)\s+(\d{5}(?:-\d{4})?)$/i)
    const state = stateZip?.[1] || get('state')
    if (state && !/^(?:MO|MISSOURI)$/i.test(state)) bad('is outside Missouri. Use Missouri records only.')
    const county = countyName(get('county')),
      parcel = get('parcel')
    const zip = get('zip') || stateZip?.[2] || ''
    if (stateZip && stateZip[2].slice(0, 5) !== zip.slice(0, 5)) bad('has conflicting ZIP codes.')
    if (zip && !/^\d{5}(?:-\d{4})?$/.test(zip)) bad('needs a five-digit ZIP or a blank ZIP.')
    const loc = locationFields(get('address'))
    if (loc.city && get('city') && loc.city.toUpperCase() !== get('city').toUpperCase())
      bad('has conflicting cities. Check the property address.')
    if (loc.zip && zip && loc.zip !== zip.slice(0, 5)) bad('has conflicting ZIP codes.')
    loc.city ||= get('city')
    loc.zip ||= zip.slice(0, 5)
    const unit = get('unit').replace(/^(?:(?:UNIT|APT|SUITE|STE)\b\.?\s*#?|#)\s*/i, '')
    if (unit && loc.address) {
      const embedded = loc.address.match(/(?:\s(?:APARTMENT|APT|STE|SUITE|UNIT)\b\.?\s*#?|#)\s*([\w-]+)$/i)
      if (embedded && embedded[1].toUpperCase() !== unit.toUpperCase()) bad('has conflicting unit numbers.')
      if (!embedded) loc.address += ' Unit ' + unit
    }
    if ((kind === 'records' || owner) && !/\p{L}/u.test(owner)) bad('needs an owner name.')
    if (walk && (!loc.city || !/\p{L}/u.test(loc.city))) bad('needs a city after the street address.')
    if (!loc.address && !(county && parcel)) bad('needs a street address or a county and parcel number.')
    if (
      owner.length > 120 ||
      loc.address.length > 150 ||
      loc.city.length > 64 ||
      county.length > 64 ||
      parcel.length > 60 ||
      get('asOf').length > 32
    )
      bad('has an unusually long value. Check the column headings.')
    if (
      [owner, loc.address, loc.city, county, parcel, get('asOf')].some((s) =>
        /^[=@+]|\u202e|[\u0000-\u001f]/u.test(s),
      )
    )
      bad('contains an unsupported value. Paste plain text.')
    rows.push({ owner, ...loc, parcel, county, asOf: get('asOf'), joint: !!get('joint') })
  }
  if (!rows.length) throw Error('Include column names and at least one property row.')
  return rows
}

export function savedOwner(site: Site): OwnerRow | undefined {
  const r = site.study
  if (!r || !hasRecord(r) || r.doNotContact) return
  return {
    ...locationFields(site.title),
    owner: r.owner,
    county: r.county === 'Other' ? '' : r.county,
    parcel: r.parcel,
    asOf: r.checked,
    source: r.record,
    siteId: site.id,
    joint: false,
  }
}
