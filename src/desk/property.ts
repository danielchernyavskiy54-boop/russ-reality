import { addressWords, matchesAddress } from './address.ts'
import { pinKey, pinOf, type Pin, type PropertyFacts } from './region.ts'
import type { Site, Atlas } from './scouting.ts'
import type { Lead } from './model.ts'

// A block is less precise than an address. When the typed ZIP only returns
// a street range, also offer matching points whose source omits the ZIP.
export const confirmZip = (text: string, p: Pin) =>
  p.zoom === 17 && /\b\d{5}(?:-\d{4})?$/.test(text) && !/\d{5}(?:-\d{4})?$/.test(p.title)
export async function addressOptions(text: string, query: (s: string) => Promise<Pin[]>) {
  const rows = await query(text)
  if (rows.some((p) => p.zoom === 17) || !/\b\d{5}(?:-\d{4})?$/.test(text)) return rows
  const shorter = text.replace(/\b\d{5}(?:-\d{4})?$/, '').trim()
  if (shorter.length < 4 || !/^\d.*[a-z]/i.test(shorter)) return rows
  const candidates = (await query(shorter)).filter(
    (p) => confirmZip(text, p) && matchesAddress(shorter, p.title),
  )
  return [...candidates, ...rows].slice(0, 9)
}

// Return a single home automatically only for a full, unambiguous address.
export function addressChoice(typed: string, rows: Pin[]) {
  const exact = rows.filter(
    (p) => !['Census street', 'Parcel map'].includes(p.source) && matchesAddress(typed, p.title),
  )
  if (exact.length !== 1) return
  const street = addressWords(exact[0].title.split(',')[0]).join(' ')
  if (
    rows.some(
      (p) =>
        p !== exact[0] &&
        addressWords(p.title.split(',')[0])
          .join(' ')
          .startsWith(street + ' '),
    )
  )
    return
  return exact[0]
}
export function savedAt(atlas: Atlas, sites: Site[], pin: Pin) {
  if (pin.saved) return sites.find((s) => s.id === pin.saved?.id)
  const here = sites.filter((s) => {
    const p = pinOf(atlas, s)
    return p && pinKey(p) === pinKey(pin.point)
  })
  const byTitle = here.filter((s) => s.title === pin.title)
  if (byTitle.length === 1) return byTitle[0]
  // Two apartments can have a shared marker. Never open a different unit's notes.
  if (here.length === 1 && !/^\d/.test(pin.title)) return here[0]
}

// CRM properties are free text. Require the entire street, direction, unit and
// town. A city without a ZIP can match, but two contradictory ZIPs never can.
export function sameProperty(label: string, property: string) {
  const parts = /^(\d[^,]*),\s*([a-z .'-]+?)(?:,\s*|\s+)MO(?:\s+(\d{5}))?$/i.exec(label)
  if (!parts || /\bcounty$/i.test(parts[2]) || !property) return false
  const normalize = (s: string) => addressWords(s.replace(/#\s*(?=\w)/g, ' ste ')).join(' ')
  const place = normalize(parts[1] + ' ' + parts[2])
  const input = normalize(property.trim())
  return (
    input === place ||
    input === place + ' mo' ||
    (!!parts[3] && (input === place + ' ' + parts[3] || input === place + ' mo ' + parts[3]))
  )
}

export function contactBlocked(atlas: Atlas, sites: Site[], pin: Pin, address?: string) {
  return sites.some((s) => {
    if (!s.study?.doNotContact) return false
    if (pin.saved?.id === s.id || (address && sameProperty(address, s.title))) return true
    const point = pinOf(atlas, s)
    return point && pinKey(point) === pinKey(pin.point)
  })
}

export function relatedLeads(people: Lead[], sites: Site[], address?: string, saved?: Site) {
  const blocked = new Set(sites.filter((s) => s.study?.doNotContact).map((s) => s.person))
  return people.filter(
    (p) =>
      !blocked.has(p.id) &&
      (p.id === saved?.person || (address && p.active.some((d) => sameProperty(address, d.property)))),
  )
}

export function officePhone(number: string) {
  const [digits, ext] = number.split('x')
  return {
    label:
      '(' +
      digits.slice(0, 3) +
      ') ' +
      digits.slice(3, 6) +
      '-' +
      digits.slice(6) +
      (ext ? ' ext. ' + ext : ''),
    href: 'tel:+1' + digits + (ext ? ';ext=' + ext : ''),
  }
}
export function factsFor(pin: Pin, raw?: PropertyFacts) {
  if (pin.source === 'Parcel map' && raw) {
    // A mapped point can fall on an unrelated address marker or shared entrance.
    // Keep lot and area data separate from any person's record at that location.
    const {
      boundaries,
      county,
      missing,
      district,
      reference,
      assessor,
      collector,
      recorder,
      assessorEmail,
      recorderEmail,
    } = raw
    return {
      boundaries,
      county,
      missing,
      district,
      reference,
      assessor,
      collector,
      recorder,
      assessorEmail,
      recorderEmail,
    }
  }
  if (
    !raw ||
    !raw.matched ||
    raw.matched === pin.title ||
    pin.source === 'Map' ||
    pin.source === 'Coordinates'
  )
    return raw
  if (pin.saved && !/^\d/.test(pin.title)) return raw
  // Don't attach address-specific fields from a different record at the same coordinates.
  const {
    boundaries,
    county,
    missing,
    district,
    lot,
    plat,
    assessor,
    collector,
    assessorEmail,
    recorder,
    recorderEmail,
  } = raw
  return {
    boundaries,
    county,
    missing,
    district,
    lot,
    plat,
    ...(assessor && { assessor }),
    ...(collector && { collector }),
    ...(recorder && { recorder }),
    ...(recorderEmail && { recorderEmail }),
    ...(assessorEmail && { assessorEmail }),
  }
}
export function siteAddress(pin: Pin, facts?: PropertyFacts) {
  if (facts?.matched) return facts.matched
  if (
    !pin.saved &&
    [
      'OpenStreetMap',
      'Springfield',
      'Nixa',
      'US DOT',
      'Missouri',
      'Joplin',
      'West Plains',
      'Taney GIS',
      'Barry GIS',
      'Lebanon GIS',
      'Monett GIS',
    ].includes(pin.source) &&
    /^\d/.test(pin.title)
  )
    return pin.title
}
export function cityLimits(area?: PropertyFacts['boundaries']) {
  if (!area) return
  if (area.limits === 'inside' && area.municipality) return 'Inside ' + area.municipality
  return area.limits === 'outside' ? 'Outside mapped city limits' : 'Near a boundary · verify locally'
}

// Show only the record for the selected location. A taxpayer, business at the
// address or CRM contact is never used to fill in a missing owner.
export function propertyRecord(facts?: PropertyFacts) {
  const county = facts?.county
  const id =
    facts?.matched &&
    (county === 'Christian'
      ? facts.parcel
      : county === 'Taney'
        ? facts.taney?.parcel
        : county === 'Jasper'
          ? facts.jasperMap?.parcel
          : county === 'Greene'
            ? facts.history?.parcel
            : undefined)
  const parcel = id || undefined
  if (
    facts?.missing.some((k) =>
      [
        'records',
        'parcel',
        'taney',
        'jasper',
        'history',
        'nixaName',
        'taneyName',
        'jasperName',
        'greeneTax',
      ].includes(k),
    )
  ) {
    return { parcel, status: 'retry', note: 'The property record didn’t load.' } as const
  }
  if (!facts?.matched) return { status: 'missing', note: 'No exact address match at this pin.' } as const
  if (!parcel) {
    const covered = ['Christian', 'Taney', 'Greene', 'Jasper'].includes(county || '')
    return {
      status: 'missing',
      note: covered
        ? 'No matching parcel for this address.'
        : 'Scout has no ownership records for this area yet.',
    } as const
  }
  if (county === 'Greene') {
    const tax = facts.greeneTax
    if (tax?.name && countyTaxLookup(county, parcel)) {
      return {
        status: 'tax',
        name: tax.name,
        label: 'Name on ' + tax.year + ' tax record',
        parcel,
        note: 'The bill may list only one name. Ownership may differ.',
      } as const
    }
    return { status: 'missing', parcel, note: 'No matching name on the county tax record.' } as const
  }
  if (county === 'Jasper' && facts.jasperMap?.mapStreet) {
    return {
      status: 'partial',
      parcel,
      note: 'The map uses a shorter street address. Ownership is unconfirmed.',
    } as const
  }
  const name =
    county === 'Christian'
      ? facts.nixaOwner
      : county === 'Taney'
        ? facts.taney?.owner
        : facts.jasperMap?.owner
  if (name) {
    const label = county === 'Christian' ? 'Owner on Nixa map' : 'Owner on ' + county + ' County map'
    return { status: 'owner', name, label, parcel } as const
  }
  return { status: 'missing', parcel, note: 'No owner name returned for this parcel.' } as const
}

export function savedOwnerFor(site: Site | undefined, parcel?: string) {
  const entry = site?.study
  if (!entry?.owner?.trim()) return
  const normalize = (s: string) => s.toLowerCase().replace(/[\s.-]/g, '')
  if (parcel && entry.parcel && normalize(parcel) !== normalize(entry.parcel)) return
  return { name: entry.owner.trim(), date: entry.checked, source: entry.record }
}

export const sourceName = (source: string) =>
  (
    ({
      'US DOT': 'US DOT address map',
      'Parcel map': 'Parcel map · pin inside lot',
      Missouri: 'Missouri address map',
      Joplin: 'City of Joplin address map',
      'West Plains': 'City of West Plains address map',
      'Taney GIS': 'Taney County address map',
      'Barry GIS': 'Barry County Emergency Services address map',
      'Lebanon GIS': 'City of Lebanon address map · December 2026',
      'Monett GIS': 'City of Monett address map · December 2026',
      Springfield: 'Springfield address map',
      Nixa: 'Nixa address map',
      OpenStreetMap: 'OpenStreetMap',
      Saved: 'Saved site',
      Map: 'Map pin',
    }) as Record<string, string>
  )[source] || source

export const dateLabel = (day: string) =>
  new Date(day.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
export const comma = (value: number) => value.toLocaleString('en-US')
export const sizeLabel = (feet: number) =>
  'About ' + comma(feet) + ' sq ft · ' + comma(+(feet / 43560).toFixed(2)) + ' acres'

export const lookupLinks = {
  assessors: 'https://stc.mo.gov/directories/',
  permits: 'https://www.nixa.com/building-permit-data-reports/',
  springfield: 'https://ecity.springfieldmo.gov/',
  archive: 'https://www.arcgis.com/home/item.html?id=649080d285ef45b7aa954b98324a4503',
  jasper: 'https://www.joplingis.org/portal/home/item.html?id=2a3e7ad15a8e4a6cb1481fa82d64b667',
  nixa: 'https://www.arcgis.com/home/item.html?id=fd64dd1089c64d1593b0369349b38834',
  taney: 'https://www.arcgis.com/home/item.html?id=7002789c164a4046b642d31f144f607f',
  fema: 'https://msc.fema.gov/portal/home',
}
export const webAddress = (address: string) =>
  'https://www.google.com/search?q=' +
  encodeURIComponent('"' + address.split(',')[0] + '" ' + address.split(',').slice(1).join(',').trim())

// Municipal codes are local. Explain only the codes in the published city legends.
const nixaCodes: Record<string, string> = {
  'R-1': 'Detached homes',
  'R-3': 'Multifamily housing',
  'R-4': 'Attached homes and duplexes',
  'R-5': 'Townhouses',
  CC: 'City center',
  GC: 'General commercial',
  NC: 'Neighborhood commercial',
  HC: 'Highway commercial',
  'M-1': 'Light industrial',
  O: 'Transitional office',
  AG: 'Agricultural',
}
const springfieldCodes: Record<string, string> = {
  'R-SF': 'Single-family homes',
  'R-TH': 'Townhouses',
  'R-LD': 'Low-density multifamily',
  'R-MD': 'Medium-density multifamily',
  'R-HD': 'High-density multifamily',
  'R-MHC': 'Manufactured homes',
  CC: 'Center city',
  GI: 'Government and institutions',
  PD: 'Planned development',
  LB: 'Limited business',
  GR: 'General retail',
  HC: 'Highway commercial',
  CS: 'Commercial services',
  RI: 'Restricted industrial',
  LI: 'Light industrial',
  GM: 'General manufacturing',
  HM: 'Heavy manufacturing',
  IC: 'Industrial and commercial',
}
export function zoneName(code: string, city: string) {
  const codes = city === 'Nixa' ? nixaCodes : city === 'Springfield' ? springfieldCodes : null
  return codes && Object.hasOwn(codes, code) ? codes[code] + ' (' + code + ')' : code
}

type Portal = { parcel: string; taxes?: string; deeds?: string }
const portals: Record<string, Portal> = {
  Barton: {
    parcel: 'https://countyofbarton.gov/assessor',
    deeds: 'https://countyofbarton.gov/recorder-of-deeds',
  },
  Bates: {
    parcel: 'https://batescounty.net/bates-county-assessors-office/',
    deeds: 'https://batescounty.net/bates-county-recorder/',
  },
  Camden: {
    deeds: 'https://camdencountymo.gov/departments/recorder/',
    parcel:
      'https://camdencountymo.gov/departments/assessor/real-estate-parcel-information-parcel-maps-and-subdivision-books/',
  },
  Cedar: {
    parcel: 'https://cedar.missouriassessors.com/search/res/',
    deeds: 'https://cedarcountymo.gov/recorder',
  },
  Dade: {
    parcel: 'https://www.dadecountymo.gov/assessor',
    deeds: 'https://www.dadecountymo.gov/recorder-of-deeds',
  },
  Dallas: { parcel: lookupLinks.assessors, taxes: 'https://www.dallascountymocollector.com/' },
  Hickory: { parcel: 'https://hickorycomo.net/assessor/' },
  Howell: { parcel: 'https://howell.missouriassessors.com/search/res/' },
  Laclede: {
    parcel: 'https://laclede.missouriassessors.com/',
    deeds: 'https://lacledecountymissouri.org/county-departments/',
  },
  Lawrence: { parcel: lookupLinks.assessors, deeds: 'https://www.lawrencecountymo.org/recorder-of-deeds' },
  Maries: { parcel: 'https://maries.missouriassessors.com/' },
  Miller: { parcel: 'https://miller.missouriassessors.com/' },
  Ozark: { parcel: 'https://ozarkcountyassessor.com/' },
  Phelps: {
    parcel: 'https://phelps.missouriassessors.com/',
    deeds: 'https://www.phelpscounty.org/directory/recorder-of-deeds/',
  },
  Pulaski: { parcel: 'https://pulaski.missouriassessors.com/' },
  'St Clair': {
    parcel: 'https://www.stclaircomo.com/assessor',
    deeds: 'https://www.stclaircomo.com/recorder-deeds',
  },
  Texas: { parcel: 'https://www.texascountymissouri.gov/government/elected-officials/assessor/' },
  Vernon: {
    parcel: 'https://vernon.missouriassessors.com/',
    deeds: 'https://vernoncountymo.org/?page_id=36',
  },
  Jasper: { parcel: 'https://www.jaspercountymo.gov/gis', deeds: 'https://www.jaspercountymo.gov/recorder' },
  Stone: {
    deeds: 'https://stonecountymo.gov/Recorder.htm',
    parcel: 'https://www.stonecountymo.gov/Assessor.htm',
    taxes: 'https://stonecountycollector.com/real-estate-look-up',
  },
  Taney: {
    parcel: 'https://www.taneycounty.org/index.php?department=2&section=departments',
    taxes: 'https://www.taneycounty.org/index.php?department=10&section=departments',
    deeds: 'https://www.taneycounty.org/index.php?department=18&page=10350&section=departments',
  },
  Webster: {
    parcel: 'https://webstercountymo.gov/service-center/assessors-office/',
    deeds: 'https://webstercountymo.gov/recorders-office/',
  },
  Barry: { parcel: 'https://barrycountyassessor.com/', deeds: 'https://www.barrycountyrecorder.com/' },
  Polk: {
    parcel: 'https://polkcountymo.gov/assessors-office/',
    deeds: 'https://polkcountymo.gov/polk-county-recorder-of-deeds/',
  },
  Newton: {
    parcel: 'https://www.newtoncountymo.com/offices.html',
    deeds: 'https://www.ncrecorder.org/contactus/',
  },
  Wright: {
    parcel: 'https://www.wrightcountymo.gov/government/assessor/',
    deeds: 'https://www.wrightcountymo.gov/government/recorder/',
  },
  McDonald: { parcel: 'https://mcdonaldcountymo.gov/maps/' },
}
export const countyPortal = (county: string) => (Object.hasOwn(portals, county) ? portals[county] : undefined)

// The collector's public search form accepts a 12-digit property number. Keep
// names, typed addresses and customer data out of this link.
export function countyTaxLookup(county?: string | null, parcel?: string) {
  if (county === 'Greene' && parcel && /^88\d{10}$/.test(parcel)) {
    return 'https://greenemo.devnetwedge.com/search/quick?q=' + parcel
  }
}
