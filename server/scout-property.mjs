// Site checks use public map layers only. A record must match the selected address
// AND its position. An arbitrary pin can still show an area, district or mapped lot.
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { addressWords } from '../src/desk/address.ts'
import { countyTaxLookup } from '../src/desk/property.ts'
import { regionalPoint } from '../src/desk/region.ts'
import {
  collectorSearch,
  distance,
  nearNixa,
  nearSpringfield,
  officialQuery,
  recordRequest,
  resource,
} from './scout-layers.mjs'

const nixa = 'https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/'
const sgf = 'https://services1.arcgis.com/aOss8CrQf3pARS5q/arcgis/rest/services/'
const census = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/'
const taneyUrl =
  'https://services2.arcgis.com/kNS2ppBA4rwAQQZy/arcgis/rest/services/Taney_County_NG911_Tax_Parcels/FeatureServer/0/query'
const jasperUrl =
  'https://www.joplingis.org/hosting/rest/services/Hosted/Jasper091526_view/FeatureServer/0/query'
const collections = {
  school: [census + 'School/MapServer/0', 'NAME'],
  parcel: [nixa + 'Lots_and_addresses_Hosted_WFL1/FeatureServer/0', 'FULL_ADDRE,POSTAL_COM,ZIP,PARCEL_ID'],
  building: [
    nixa + 'Residential_Structures/FeatureServer/0',
    'FULL_ADDRE,Struc_Type,Number_Of_Units,LOT_NUMBER',
  ],
  permit: [nixa + 'Residential_Building_Permits_2025/FeatureServer/0', 'Address,Lot,Date'],
  plat: [sgf + 'Springfield_Subdivisions/FeatureServer/17', 'SUBNAME,PLATDATE'],
  history: [
    sgf + 'City_of_Springfield_Parcels___Existing/FeatureServer/0',
    'PIN,PROPADR,ACRES,YRBLT,YRREMOD,SFLA,STORIES,RMBED,FIXBATH,FIXHALF,SUBDIV,D_BSMT,SALEDT,P_VALASM3,P_VALAPR3,TOTLAND,TOTBLDG,TOTASDLAND,TOTASDBLDG',
  ],
}
const clean = (v) => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined
  const s = String(v).trim().replace(/\s+/g, ' ')
  if (
    !s ||
    s.length > 105 ||
    /[<>\u0000-\u001f]/.test(s) ||
    /^(?:unknown|n\/a|none|null|0|not available)$/i.test(s)
  )
    return undefined
  return s
}
const id = (v) => (typeof v === 'string' && /^(?=.*[1-9])[\d.-]{6,30}$/.test(v.trim()) ? v.trim() : undefined)
const number = (v, max, min = 1) => (Number.isFinite(v) && v >= min && v <= max ? v : undefined)
const whole = (v, max, min) => (Number.isInteger(v) ? number(v, max, min) : undefined)
const year = (v) => whole(v, 2023, 1750)
function date(ms, min, max) {
  if (!Number.isSafeInteger(ms) || ms === 0 || Math.abs(ms) > 1e13) return
  const day = new Date(ms).toISOString().slice(0, 10)
  return day >= min && day <= max ? day : undefined
}
const only = (rows) => (rows.length === 1 ? rows[0] : undefined)
const polygon = (geometry) => ['MultiPolygon', 'Polygon'].includes(geometry?.type)
const inside = (point, geometry) =>
  polygon(geometry) && booleanPointInPolygon(point, geometry, { ignoreBoundary: true })
const sameRoad = (a, b) => a && b && addressWords(a).join(' ') === addressWords(b).join(' ')

// A rounded box is shared by nearby pins. No typed address, saved title, or office
// data is included in a third-party query. Require a single district for the box.
function query(key, point) {
  if (key === 'lot') return officialQuery('nixa', point)
  const [base, fields] = collections[key]
  const names = key === 'school'
  const [x, y] = point.map((v) => Math.round(v * 1000) / 1000)
  const r = names ? 0.0005 : 0.0012
  return (
    base +
    '/query?' +
    new URLSearchParams({
      f: names ? 'json' : 'geojson',
      where: '1=1',
      outFields: fields,
      returnGeometry: names ? 'false' : 'true',
      geometryType: 'esriGeometryEnvelope',
      geometry: [x - r, y - r, x + r, y + r].map((v) => v.toFixed(6)).join(','),
      spatialRel: 'esriSpatialRelIntersects',
      inSR: '4326',
      outSR: '4326',
      geometryPrecision: '6',
    })
  )
}

function features(key, data) {
  if (
    !Array.isArray(data?.features) ||
    data.error ||
    data.exceededTransferLimit ||
    data.properties?.exceededTransferLimit ||
    data.features.length >= 1000
  )
    throw Error('Incomplete layer')
  const names = key === 'school'
  for (const f of data.features) {
    if (names ? !f?.attributes : !f?.properties || !f?.geometry?.coordinates) throw Error('Missing fields')
  }
  return data.features
}

// Use the full lot polygon, never a clipping of the area currently on screen.
export function mappedFeet(point, geometry) {
  if (!polygon(geometry)) return
  const xScale = Math.cos((point[1] * Math.PI) / 180) * 111320
  const area = (ring) => {
    let sum = 0
    if (ring.length < 4 || ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return NaN
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1],
        [c, d] = ring[i]
      sum += (a - point[0]) * (d - point[1]) - (c - point[0]) * (b - point[1])
    }
    return (Math.abs(sum) * xScale * 111132) / 2
  }
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const meters = polys.reduce(
    (v, [outer, ...holes]) => v + area(outer) - holes.reduce((n, h) => n + area(h), 0),
    0,
  )
  return number(Math.round((meters * 10.76391) / 10) * 10, 43560000, 100)
}

// A total is useful only when both underlying components agree with it.
function total(value, land, improvements) {
  if (!Number.isSafeInteger(land) || land < 0 || !Number.isSafeInteger(improvements) || improvements < 0)
    return
  if (land + improvements === value) return whole(value, 10_000_000_000)
}
function history(p) {
  const built = year(p.YRBLT),
    remodel = year(p.YRREMOD)
  const acres = number(p.ACRES, 10000, 0.0005)
  return {
    parcel: id(p.PIN),
    assessed: total(p.P_VALASM3, p.TOTASDLAND, p.TOTASDBLDG),
    appraised: total(p.P_VALAPR3, p.TOTLAND, p.TOTBLDG),
    acres: acres && +acres.toFixed(3),
    subdivision: clean(p.SUBDIV),
    built,
    remodeled: remodel && (!built || remodel > built) ? remodel : undefined,
    living: whole(p.SFLA, 500000, 50),
    stories: number(p.STORIES, 100),
    beds: whole(p.RMBED, 100),
    baths: whole(p.FIXBATH, 100),
    halfBaths: whole(p.FIXHALF, 100),
    basement: clean(p.D_BSMT),
    sale: date(p.SALEDT, '1800-01-01', '2023-07-19'),
  }
}

// The city and county maps are for reference. Fetch one public feature by ID,
// never a person search. Recheck the parcel and street in case an ID has changed.
async function mapName(p, parcel, address, request, source = 'taney') {
  if (!Number.isSafeInteger(p.OBJECTID) || p.OBJECTID < 1) return
  const city = source === 'nixa'
  const response = await request(
    (city ? collections.parcel[0] + '/query' : taneyUrl) +
      '?' +
      new URLSearchParams({
        f: 'json',
        objectIds: String(p.OBJECTID),
        returnGeometry: 'false',
        outFields: city
          ? 'OBJECTID,FULL_ADDRE,POSTAL_COM,ZIP,PARCEL_ID,PARCEL_OWN'
          : 'OBJECTID,PropertyNumber,SitusAddress,OwnerName',
      }),
  )
  if (response?.error || response?.exceededTransferLimit || !Array.isArray(response?.features))
    throw Error('County record unavailable')
  const row = only(response.features)?.attributes
  if (!row || row.OBJECTID !== p.OBJECTID) return
  if (city) {
    if (
      id(row.PARCEL_ID) !== parcel ||
      !sameRoad(clean(row.FULL_ADDRE), clean(p.FULL_ADDRE)) ||
      !sameRoad(address, row.FULL_ADDRE + ' ' + row.POSTAL_COM + ' MO ' + row.ZIP)
    )
      return
  } else if (clean(row.PropertyNumber) !== parcel || !sameRoad(address, clean(row.SitusAddress))) return
  return recordName(city ? row.PARCEL_OWN : row.OwnerName)
}
function recordName(value) {
  const name = clean(value)
  if (
    !name ||
    !/\p{L}/u.test(name) ||
    /@|https?:|[*#]|\d{6}|redact|withheld|protect|confidential|suppress|anonymous|restricted|not public|unavailable|unknown|exempt|do not (?:show|publish|display)|privacy/i.test(
      name,
    )
  )
    return
  return name
}

// The collector's public quick search has one row per result. Accept only its
// single-parcel layout, and compare both the linked ID and the full site address.
// Never follow links into bills, personal property, or payment information.
export async function greeneTax(property, read = collectorSearch, today = new Date()) {
  const parcel = property.history?.parcel
  const url = countyTaxLookup(property.county, parcel)
  const addr = property.matched?.match(/^(\d[^,]+),\s*([a-z .'-]+?)(?:,\s*|\s+)MO(?:\s+\d{5})?$/i)
  if (!url || !addr) return
  const html = await read(url)
  if (typeof html !== 'string' || html.length > 52000 || !html.includes('<span>1-1 of 1</span>')) return
  const sections = html.split('<tbody>')
  if (sections.length !== 2 || !sections[1].includes('</tbody>')) return
  const body = sections[1].split('</tbody>')[0].replace(/\s+/g, ' ').trim()
  const cells = body.split('<td>')
  if (cells.length !== 6 || cells[5] !== 'Parcel</td> </tr>') return
  const year = Number(/^(\d{4})<\/td> $/.exec(cells[1])?.[1])
  if (!Number.isInteger(year) || year > today.getUTCFullYear() || year < today.getUTCFullYear() - 1) return
  const href =
    '/search/ViewQuickSearchResult?row=1&amp;property_key=' +
    parcel +
    '&amp;year=' +
    year +
    '&amp;property_type=Parcel'
  if (
    cells[0] !== '<tr data-url="' + href + '" class=""> ' ||
    cells[2] !== ' <a href="' + href + '" class="link">' + parcel + '</a> </td> '
  )
    return
  const single = (cell) => /^ <ul class="single"> <li>([^<>]{1,160})<\/li> <\/ul> <\/td> $/.exec(cell)?.[1]
  const street = single(cells[4])
  if (!street || !sameRoad(addr[1] + ' ' + addr[2], street)) return
  const raw = single(cells[3])
  if (!raw || /&(?!amp;|quot;|#39;|#x27;|apos;)/i.test(raw)) return
  const name = recordName(
    raw
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&(?:apos|#39|#x27);/gi, "'"),
  )
  if (name) return { year, name }
}

// Some county labels omit a direction or a street type (602 MAIN). Only
// describe the lot containing the pin in that case. Never look up an owner
// from a shortened label, a different direction, or a neighboring unit.
function shortenedStreet(road, label) {
  if (!road || !label || /[#/]/.test(road + label)) return false
  const [house, ...parts] = addressWords(road)
  if (!/^\d+[a-z]?$/.test(house) || parts.some((w) => /^(unit|ste|apt|lot|bldg|floor|fl|trailer)$/.test(w)))
    return false
  const heading = /^(n|s|e|w|nw|ne|sw|se)$/.test(parts[0])
  const suffix = /^(ave|blvd|cir|ct|dr|ln|pkwy|pl|rd|st|ter|trl|way)$/.test(parts.at(-1))
  const candidate = addressWords(label).join(' ')
  for (const start of heading ? [0, 1] : [0]) {
    for (const end of suffix ? [parts.length - 1, parts.length] : [parts.length]) {
      const rest = parts.slice(start, end)
      if (rest.length && [house, ...rest].join(' ') === candidate) return true
    }
  }
  return false
}

export function jasperMatch(p, road) {
  const street = clean(p?.address)
  const exact = sameRoad(road, street)
  if (!exact && !shortenedStreet(road, street)) return
  const parcel = id(clean(p.fullpin))
  if (
    !parcel ||
    !/^\d\d-\d\.\d-\d\d-\d\d-\d{3}-\d{3}\.\d{3}$/.test(parcel) ||
    parcel.replace(/\D/g, '') !== clean(p.pin)
  )
    return
  const acres = number(p.legal_ac, 10000, 0.0005)
  return { parcel, acres: acres && +acres.toFixed(3), ...(!exact && { mapStreet: street }) }
}

async function jasperName(p, road, request) {
  if (!Number.isSafeInteger(p.fid) || p.fid < 1) return
  const response = await request(
    jasperUrl +
      '?' +
      new URLSearchParams({
        f: 'json',
        objectIds: String(p.fid),
        returnGeometry: 'false',
        outFields: 'fid,address,pin,fullpin,own_name',
      }),
  )
  if (response?.error || response?.exceededTransferLimit || !Array.isArray(response?.features))
    throw Error('County record unavailable')
  const row = only(response.features)?.attributes
  if (
    row?.fid !== p.fid ||
    row.fullpin !== p.fullpin ||
    row.pin !== p.pin ||
    !sameRoad(road, clean(row.address))
  )
    return
  return recordName(row.own_name)
}

export function taneyMatch(p, road) {
  if (!p || !sameRoad(road, clean(p.SitusAddress))) return
  const parcel = id(clean(p.PropertyNumber))
  if (
    !parcel ||
    parcel !== clean(p.uniformparcel_key) ||
    !/^\d{2}-\d\.\d-\d{2}-\d{3}-\d{3}-\d{3}\.\d{3}$/.test(parcel)
  )
    return
  const raw = p.DateRecord
  const day =
    typeof raw === 'string' && /^\d{4}-\d\d-\d\d$/.test(raw)
      ? date(Date.parse(raw + 'T00:00:00Z'), '1800-01-01', '2026-12-03')
      : undefined
  const acres = number(p.acres, 10000, 0.001)
  return {
    parcel,
    assessed: whole(p.AssessedTotal, 10_000_000_000),
    recorded: day === raw ? day : undefined,
    acres: acres && +acres.toFixed(3),
    subdivision: clean(p.subdivision),
  }
}

// This is a separate, local outline lookup. A close-by roof, a point right
// along a wall, or two overlapping structures cannot identify one building.
export function buildingAt(point, db) {
  if (!db || !regionalPoint(point)) return
  const [x, y] = point
  const hits = db
    .prepare('SELECT source,shape FROM outline WHERE west<=? AND east>=? AND south<=? AND north>=? LIMIT 9')
    .all(x, x, y, y)
  if (hits.length >= 9) return
  const match = only(
    hits
      .map((r) => ({ source: r.source, geometry: JSON.parse(r.shape) }))
      .filter((f) => inside(point, f.geometry)),
  )
  if (!match || match.geometry.type !== 'Polygon') return
  const outline = match.geometry.coordinates
  if (
    !outline.every((r) => r.every((v) => regionalPoint(v))) ||
    distance(point, { type: 'MultiLineString', coordinates: outline }) < 1
  )
    return
  const feet = mappedFeet(point, match.geometry)
  if (!feet || feet < 200) return
  return { source: match.source, outline, sqft: Math.round(feet / 100) * 100 }
}

export async function propertyAt(point, vicinity, load = resource, local, request = recordRequest) {
  if (!regionalPoint(point)) throw Error('Outside region')
  const { county, near } = vicinity
  const matched =
    near &&
    near.feet <= 3 &&
    /^\d/.test(near.title) &&
    near.title.includes(',') &&
    distance(point, { type: 'Point', coordinates: near.point }) <= 1
      ? near.title
      : undefined
  const road = matched?.split(',')[0]
  const christian = county === 'Christian' && near?.source === 'Nixa' && !!road
  const greene = county === 'Greene' && near?.source === 'Springfield' && !!road
  const taney = county === 'Taney' && ['US DOT', 'Taney GIS'].includes(near?.source) && !!road && !!local
  const jasper =
    county === 'Jasper' &&
    ['US DOT', 'Missouri', 'Joplin', 'OpenStreetMap'].includes(near?.source) &&
    !!road &&
    !!local
  const nixaArea = nearNixa(point) && county === 'Christian'
  const sgfArea = nearSpringfield(point) && county === 'Greene'
  const result = { county, matched, missing: [] }
  const tasks = [
    ...(vicinity.boundaries?.district || vicinity.boundaries?.districtEdge ? [] : ['school']),
    ...(christian ? ['parcel'] : []),
    ...(greene ? ['history'] : []),
    ...(taney ? ['taney'] : []),
    ...(jasper ? ['jasper'] : []),
    ...(sgfArea ? ['plat'] : []),
    ...(nixaArea ? ['lot'] : []),
    ...(nixaArea && christian ? ['building', 'permit'] : []),
  ]
  const sources = Object.fromEntries(
    await Promise.all(
      tasks.map(async (key) => {
        try {
          const fromDisk = local?.(key, point)
          if (key === 'jasper' && !fromDisk) return [key, []]
          return [key, features(key, fromDisk ?? (await load(query(key, point))))]
        } catch {
          result.missing.push(key)
          return [key, []]
        }
      }),
    ),
  )
  const rows = (key, predicate) => {
    try {
      return only((sources[key] || []).filter(predicate))
    } catch {
      result.missing.push(key)
      return undefined
    }
  }
  const at = (key) => rows(key, (f) => inside(point, f.geometry))
  if (vicinity.boundaries) result.boundaries = vicinity.boundaries
  result.district = vicinity.boundaries?.district || clean(only(sources.school || [])?.attributes.NAME)
  const lot = at('lot')
  if (lot) {
    result.lot = {
      number: clean(lot.properties.LOT_NUMBER),
      subdivision: clean(lot.properties.SUBDIVISION),
      sqft: mappedFeet(point, lot.geometry),
      // Only a small single lot can be usefully drawn at house scale.
      outline:
        lot.geometry.type === 'Polygon' &&
        lot.geometry.coordinates.flat().length <= 350 &&
        lot.geometry.coordinates.every((r) => r.every((v) => regionalPoint(v)))
          ? lot.geometry.coordinates
          : undefined,
    }
  }
  const plat = at('plat')?.properties
  if (plat)
    result.plat = {
      subdivision: clean(plat.SUBNAME),
      recorded: date(plat.PLATDATE, '1800-01-01', new Date().toISOString().slice(0, 10)),
    }
  const historic = at('history')
  const old = historic?.properties
  if (old && sameRoad(road, clean(old.PROPADR))) result.history = history(old)
  const mappedParcel = taney ? at('taney') : null
  if (taney) {
    const polygon = mappedParcel?.properties
    const record = taneyMatch(polygon, road)
    if (record) {
      result.taney = record
      try {
        record.owner = await mapName(polygon, record.parcel, road, request)
      } catch {
        result.missing.push('taneyName')
      }
    }
  }
  const jasperLot = jasper ? at('jasper') : null
  const reference = jasperMatch(jasperLot?.properties, road)
  if (reference) {
    result.jasperMap = reference
    if (!reference.mapStreet) {
      try {
        const name = await jasperName(jasperLot.properties, road, request)
        if (name) reference.owner = name
      } catch {
        result.missing.push('jasperName')
      }
    }
  }
  const boundary = reference
    ? jasperLot.geometry
    : result.taney
      ? mappedParcel?.geometry
      : result.history?.parcel
        ? historic?.geometry
        : undefined
  if (
    boundary?.type === 'Polygon' &&
    boundary.coordinates.flat().length <= 350 &&
    boundary.coordinates.every((r) => r.every((v) => regionalPoint(v)))
  )
    result.parcelOutline = boundary.coordinates
  const addr = rows(
    'parcel',
    (f) => f.geometry.type === 'Point' && distance(point, f.geometry) <= 1,
  )?.properties
  if (
    addr &&
    sameRoad(road, clean(addr.FULL_ADDRE)) &&
    clean(addr.POSTAL_COM) &&
    clean(addr.ZIP) &&
    sameRoad(matched, addr.FULL_ADDRE + ' ' + addr.POSTAL_COM + ' MO ' + addr.ZIP)
  ) {
    result.parcel = id(addr.PARCEL_ID)
    if (christian && local && result.parcel) {
      try {
        const owner = await mapName(addr, result.parcel, matched, request, 'nixa')
        if (owner) result.nixaOwner = owner
      } catch {
        result.missing.push('nixaName')
      }
    }
  }
  const onLot = (f) => lot && booleanPointInPolygon(f.geometry.coordinates, lot.geometry)
  const structure = rows(
    'building',
    (f) =>
      sameRoad(road, clean(f.properties.FULL_ADDRE)) &&
      (inside(point, f.geometry) ||
        (lot &&
          clean(f.properties.LOT_NUMBER) &&
          clean(f.properties.LOT_NUMBER) === result.lot.number &&
          distance(point, f.geometry) < 25)),
  )?.properties
  if (structure)
    result.building = { type: clean(structure.Struc_Type), units: whole(structure.Number_Of_Units, 10000) }
  const permit = rows(
    'permit',
    (f) =>
      sameRoad(road, clean(f.properties.Address)) &&
      f.geometry.type === 'Point' &&
      onLot(f) &&
      distance(point, f.geometry) <= 60,
  )?.properties
  if (permit) result.permit = date(permit.Date, '2025-01-01', '2025-12-31')
  result.missing.sort()
  return result
}
