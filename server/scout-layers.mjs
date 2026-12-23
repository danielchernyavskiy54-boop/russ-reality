// Fixed government services. No raw URLs, filenames, user text or credentials pass through.
import { bboxClip } from '@turf/bbox-clip'
import { booleanPointInPolygon } from '@turf/boolean-point-in-polygon'
import { bounds, regionalPoint } from '../src/desk/region.ts'

const city = 'https://services1.arcgis.com/aOss8CrQf3pARS5q/arcgis/rest/services/'
const services = {
  flood: [
    'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28',
    'FLD_ZONE,ZONE_SUBTY,SFHA_TF',
  ],
  wet: [
    'https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0',
    'WETLAND_TYPE',
  ],
  sink: ['https://gis.dnr.mo.gov/host/rest/services/geology/sinkholes/MapServer/1', 'HACCURACY'],
  sgfSink: [city + 'Sinkhole_Boundaries/FeatureServer/27', 'OBJECTID'],
  sgf: [city + 'Springfield_Zoning/FeatureServer/18', 'ZONE'],
  tract: [city + 'Legal_Tracts_of_Record/FeatureServer/41', 'OBJECTID'],
  sewer: [city + 'Sewer_Pipes/FeatureServer/33', 'OBJECTID'],
  nixa: [
    'https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/Zoning_2026/FeatureServer/3',
    'ZONING,LOT_NUMBER,SUBDIVISION',
  ],
}
const aerial = {
  recent:
    'https://stateimagery.msdis.missouri.edu/arcgis/rest/services/Missouri_6inch_Statewide_2023_2024_Dynamic/ImageServer',
  prior: 'https://imagery.msdis.missouri.edu/arcgis/rest/services/NAIP/NAIP2020/ImageServer',
}
const inBox = ([x, y], [west, south, east, north]) => x >= west && x <= east && y >= south && y <= north
export const nearSpringfield = (p) => inBox(p, [-93.47, 37.08, -93.12, 37.34])
export const nearNixa = (p) => inBox(p, [-93.38, 36.97, -93.18, 37.11])

// Fixed-size LRU with request coalescing and no personal or office metadata.
const pending = new Map(),
  cache = new Map()
let used = 0
async function fetchBytes(url, max, timeout) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'RussRealtyScout/1.0 (russrealty417.com)' },
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok || Number(response.headers.get('content-length') || 0) > max) {
    await response.body?.cancel()
    const temporary = [502, 503, 504].includes(response.status) && !response.headers.has('retry-after')
    throw Object.assign(Error('Map service unavailable'), { temporary })
  }
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    total += chunk.length
    if (total > max) throw Error('Map response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
// A record is for the current lookup only. Keep it out of the map cache.
// One short retry fits alongside the 8.3s map check within the 16s office request.
async function recordBytes(url, max) {
  try {
    return await fetchBytes(url, max, 3500)
  } catch (error) {
    const network = ['EAI_AGAIN', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_SOCKET'].includes(error?.cause?.code)
    if (!error?.temporary && error?.name !== 'TimeoutError' && !network) throw error
    await new Promise((resolve) => setTimeout(resolve, 350))
    return fetchBytes(url, max, 2700)
  }
}
export async function recordRequest(url) {
  return JSON.parse((await recordBytes(url, 12000)).toString('utf8'))
}
export async function collectorSearch(url) {
  if (!/^https:\/\/greenemo\.devnetwedge\.com\/search\/quick\?q=88\d{10}$/.test(url))
    throw Error('Invalid record')
  return (await recordBytes(url, 52000)).toString('utf8')
}
export async function resource(url, image = false) {
  const known = cache.get(url)
  if (known && known.until > Date.now()) {
    cache.delete(url)
    cache.set(url, known)
    return known.body
  }
  if (pending.has(url)) return pending.get(url)
  if (pending.size >= 28) throw Error('Busy')
  const loading = (async () => {
    const bytes = await fetchBytes(url, image ? 1500000 : 10000000, image ? 11000 : 8300)
    let body = bytes
    if (image) {
      // ArcGIS can append a compressed no-data mask after JPEG's end marker.
      const end = bytes.indexOf(Buffer.from([255, 217]), 2)
      if (bytes[0] !== 255 || bytes[1] !== 216 || end < 100) throw Error('Missing imagery')
      body = bytes.subarray(0, end + 2)
    } else {
      body = JSON.parse(bytes.toString('utf8'))
      if (body.error || (!body.features && !body.samples)) throw Error('Missing geography')
    }
    if (known && cache.delete(url)) used -= known.size
    const size = image ? bytes.length : bytes.length * 6
    if (size < 21000000) {
      while (cache.size && (used + size > 54000000 || cache.size >= 360)) {
        const first = cache.keys().next().value
        used -= cache.get(first).size
        cache.delete(first)
      }
      used += size
      cache.set(url, { body, size, until: Date.now() + 900000 })
    }
    return body
  })()
  pending.set(url, loading)
  try {
    return await loading
  } finally {
    pending.delete(url)
  }
}

export function validTile(z, x, y, image = false) {
  if (![z, x, y].every(Number.isInteger) || z < (image ? 10 : 6) || z > (image ? 18 : 15)) return false
  const max = 2 ** z
  if (x < 0 || y < 0 || x >= max || y >= max) return false
  const lat = (i) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * i) / max))) * 180) / Math.PI
  return (
    ((x + 1) / max) * 360 - 180 >= bounds[0] &&
    (x / max) * 360 - 180 <= bounds[2] &&
    lat(y) >= bounds[1] &&
    lat(y + 1) <= bounds[3]
  )
}
export function photoUrl(source, z, x, y) {
  if (!Object.hasOwn(aerial, source) || !validTile(z, x, y, true)) throw Error('Outside the map')
  const m = 20037508.342789244,
    side = (2 * m) / 2 ** z
  const box = [x * side - m, m - (y + 1) * side, (x + 1) * side - m, m - y * side]
  return (
    aerial[source] +
    '/exportImage?' +
    new URLSearchParams({
      bbox: box.map((v) => v.toFixed(3)).join(','),
      bboxSR: 3857,
      imageSR: 3857,
      size: '512,512',
      interpolation: 'RSP_BilinearInterpolation',
      format: 'jpg',
      compressionQuality: '85',
      f: 'image',
    })
  )
}
export const photoTile = (source, z, x, y) => resource(photoUrl(source, z, x, y), true)

const feet = (m) => Math.round((m * 3.28084) / 5) * 5
const label = (s, n = 55) =>
  typeof s === 'string'
    ? s
        .replace(/[\u0000-\u001f<>]/g, '')
        .slice(0, n)
        .trim()
    : ''
const row = (key, value, note, shapes = [], available = true) => ({ key, value, note, shapes, available })
const missing = (key, note = 'The source did not return a complete map. Try again later.') =>
  row(key, 'Unavailable', note, [], false)
export function officialQuery(key, p) {
  const [url, fields] = services[key]
  // Request a neighborhood grid cell. Never send the site name, address, notes, or specific parcel.
  const cell = key === 'tract' ? 0.001 : 0.003
  const [x, y] = p.map((n) => Math.round(n / cell) * cell)
  const dx = cell / 2 + 0.0018,
    dy = cell / 2 + 0.00145
  return (
    url +
    '/query?' +
    new URLSearchParams({
      f: 'geojson',
      geometryType: 'esriGeometryEnvelope',
      geometry: [x - dx, y - dy, x + dx, y + dy].map((v) => v.toFixed(6)).join(','),
      inSR: '4326',
      outSR: '4326',
      returnGeometry: 'true',
      where: '1=1',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: fields,
      geometryPrecision: '6',
      maxAllowableOffset: '0.000002',
    })
  )
}

function meters(p, [x, y]) {
  return [(x - p[0]) * 111320 * Math.cos((p[1] * Math.PI) / 180), (y - p[1]) * 111132]
}
// Local planar measurement over a few hundred feet. Never infer legal boundaries from it.
export function distance(p, geometry) {
  const { type, coordinates: c } = geometry
  if (type === 'Point') return Math.hypot(...meters(p, c))
  if (type === 'Polygon' || type === 'MultiPolygon') if (booleanPointInPolygon(p, geometry)) return 0
  const lines = type === 'MultiPolygon' ? c.flat() : type === 'LineString' ? [c] : c
  let minimum = Infinity
  for (const line of lines) {
    if (line.length < 2) continue
    let [a, b] = meters(p, line[0])
    for (let i = 1; i < line.length; i++) {
      const [u, v] = meters(p, line[i])
      const dx = u - a,
        dy = v - b
      const t = Math.max(0, Math.min(1, -(a * dx + b * dy) / (dx * dx + dy * dy || 1)))
      minimum = Math.min(minimum, Math.hypot(a + t * dx, b + t * dy))
      a = u
      b = v
    }
  }
  return minimum
}

function nearby(raw, p) {
  if (
    raw.error ||
    raw.exceededTransferLimit ||
    raw.properties?.exceededTransferLimit ||
    !Array.isArray(raw.features) ||
    raw.features.length >= 2000
  )
    throw Error('Incomplete layer')
  const [x, y] = p
  const box = [x - 0.00175, y - 0.0014, x + 0.00175, y + 0.0014]
  const out = []
  for (const item of raw.features) {
    const original = item.geometry
    if (
      !original ||
      !['Point', 'MultiPolygon', 'Polygon', 'LineString', 'MultiLineString'].includes(original.type)
    )
      throw Error('Unsupported geometry')
    if (original.type === 'Point' && !inBox(original.coordinates, box)) continue
    const shape = original.type === 'Point' ? original : bboxClip(original, box).geometry
    // Turf retains an empty array per part outside the window. A multipart
    // feature entirely outside the window has no distance to calculate.
    if (shape.type === 'MultiPolygon') shape.coordinates = shape.coordinates.filter((rings) => rings.length)
    if (!shape.coordinates.length) continue
    const d = distance(p, shape)
    if (!Number.isFinite(d)) throw Error('Invalid distance')
    out.push({ d, shape, props: item.properties || {} })
  }
  return out.sort((a, b) => a.d - b.d)
}
function separation(d) {
  if (!Number.isFinite(d) || d > 121.92) return 'None mapped within 400 ft'
  if (d < 1.52) return 'At or near pin'
  return '~' + feet(d).toLocaleString('en-US') + ' ft from pin'
}
const mapDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
// Use only as a dated reference when the live FEMA query fails. Evaluate the
// pin against the full padded polygons before clipping the nearby map display.
function savedFlood(point, read) {
  if (!read) return
  try {
    const { data, edition, fetched } = read() || {}
    const date = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toISOString().slice(0, 10) === s
    if (
      !date(edition) ||
      !date(fetched) ||
      edition > fetched ||
      fetched > new Date().toISOString().slice(0, 10)
    )
      return
    if (!Array.isArray(data?.features) || data.features.length >= 2000) return
    const hits = data.features.filter((f) => booleanPointInPolygon(point, f.geometry))
    if (!hits.length) return
    const { geometry, properties } = hits[0]
    const zone = properties.FLD_ZONE
    if (!/^(?:A(?:E|H|O|R|[0-9]{1,2})?|[BCDX]|V(?:E|[0-9]{1,2})?)$/.test(zone)) return
    const edge = distance(point, {
      type: 'MultiLineString',
      coordinates: geometry.type === 'MultiPolygon' ? geometry.coordinates.flat() : geometry.coordinates,
    })
    const uncertain = hits.length !== 1 || !Number.isFinite(edge) || edge < 6
    const high = nearby(data, point)
      .filter((f) => f.props.SFHA_TF === 'T')
      .map((f) => f.shape)
    const shapes = JSON.stringify(high).length < 600_000 ? high : []
    const subtype = label(properties.ZONE_SUBTY)
    const detail = uncertain
      ? 'The pin is close to a boundary or more than one zone covers it. '
      : subtype === 'FLOODWAY'
        ? 'The pin is in a mapped floodway. '
        : subtype === '0.2 PCT ANNUAL CHANCE FLOOD HAZARD'
          ? 'The map shows a 0.2% annual chance of flooding here. '
          : zone === 'D'
            ? 'Flood risk is undetermined here. '
            : ''
    return row(
      'flood',
      (uncertain ? 'Check boundary' : 'Zone ' + zone) + ' · ' + edition.slice(0, 4) + ' map',
      'Live check unavailable. FEMA map from ' +
        mapDate.format(new Date(edition)) +
        ', saved ' +
        mapDate.format(new Date(fetched)) +
        '. ' +
        detail +
        (shapes.length ? 'Blue shows FEMA special flood hazard areas nearby. ' : '') +
        'Check the whole parcel with FEMA. Flooding can occur outside mapped hazard areas.',
      shapes,
    )
  } catch {
    // A damaged file must never be read as an all-clear.
    return
  }
}

export async function inspect(point, load = resource, readFlood) {
  if (!regionalPoint(point)) throw Error('Outside region')
  const optional = (key) =>
    load(officialQuery(key, point))
      .then((data) => {
        if (key === 'wet' && data.features?.length >= 500) throw Error('Incomplete')
        return nearby(data, point)
      })
      .catch(() => null)
  const sgf = nearSpringfield(point)
  const nixa = nearNixa(point)
  const [flood, wet, sink, citySink, zone, sewer, tracts, local, terrain] = await Promise.all([
    optional('flood'),
    optional('wet'),
    optional('sink'),
    sgf ? optional('sgfSink') : [],
    sgf ? optional('sgf') : null,
    sgf ? optional('sewer') : null,
    sgf ? optional('tract') : null,
    nixa ? optional('nixa') : null,
    ground(point, load).catch(() => null),
  ])
  const layers = []
  const geoms = (items) => items.map((v) => v.shape)
  const zoneLabels = [
    ...new Set(
      (flood || [])
        .filter((f) => f.d === 0)
        .map((f) => label(f.props.FLD_ZONE, 15))
        .filter(Boolean),
    ),
  ]
  const high = flood?.filter((f) => f.props.SFHA_TF === 'T') || []
  const subtype = flood?.find((f) => f.d === 0)?.props.ZONE_SUBTY
  layers.push(
    !flood
      ? (savedFlood(point, readFlood) ?? missing('flood'))
      : row(
          'flood',
          zoneLabels.length ? 'Zone ' + zoneLabels.join(' / ') : 'No zone at pin',
          (subtype ? label(subtype).toLowerCase() + '. ' : '') +
            (high.length ? 'Blue shows FEMA special flood hazard areas nearby. ' : '') +
            'Check the whole parcel with FEMA. Flooding can occur outside mapped hazard areas.',
          geoms(high),
          !!zoneLabels.length || high.length > 0,
        ),
  )
  layers.push(
    !wet
      ? missing('wet')
      : row(
          'wet',
          separation(wet[0]?.d),
          (wet.length && wet[0].d <= 121.92 ? label(wet[0].props.WETLAND_TYPE) + '. ' : '') +
            'The federal inventory is a screening map. Confirm boundaries on site.',
          geoms(wet),
        ),
  )
  const points = [...(sink || []), ...(citySink || [])].sort((a, b) => a.d - b.d)
  const sinkPartial = !sink || !citySink
  const nearest = points[0]
  const accuracy = Number(nearest?.props.HACCURACY)
  const precision = accuracy > 0 && accuracy < 5000 && nearest?.d <= 121.92
  const uncertainty = precision
    ? 'DNR estimates the marker’s accuracy at about ' + Math.max(5, feet(accuracy)) + ' ft. '
    : ''
  const sinkValue = precision && nearest.d <= accuracy ? 'Near a mapped point' : separation(nearest?.d)
  layers.push(
    sinkPartial && (!points.length || points[0].d > 121.92)
      ? missing('sink')
      : row(
          'sink',
          sinkValue,
          (sinkPartial ? 'Partial coverage. ' : '') +
            uncertainty +
            'Known or possible sinkholes. Distances are to map features. Confirm conditions on site.' +
            (sgf ? ' Includes city outlines where available.' : ''),
          geoms(points),
        ),
  )
  const districts = local?.some((f) => f.d === 0) ? local : zone
  const current = districts?.find((f) => f.d === 0)
  const code = label(current?.props.ZONING || current?.props.ZONE, 32)
  const districtTitle = current?.props.ZONING ? 'Nixa' : 'Springfield'
  if (sgf || nixa) {
    layers.push(
      !code
        ? missing('zone', 'No district confirmed here. Check the city map.')
        : row(
            'zone',
            code,
            districtTitle + ' zoning at this point. Confirm permitted uses with the city.',
            geoms(districts.filter((f) => f.d === 0)),
          ),
    )
    if (local?.length && nearNixa(point)) {
      const lot = local.find((f) => f.d === 0)?.props
      layers.push(
        row(
          'lots',
          lot?.LOT_NUMBER ? 'Lot ' + label(String(lot.LOT_NUMBER), 22) : 'Mapped outlines',
          (lot?.SUBDIVISION ? label(lot.SUBDIVISION) + '. ' : '') +
            'Nixa zoning outlines can differ from recorded parcels.',
          geoms(local),
        ),
      )
    } else if (sgf)
      layers.push(
        tracts?.length
          ? row(
              'lots',
              'Tract lines',
              'Springfield legal tracts. Verify the recorded plat with the county.',
              geoms(tracts),
            )
          : missing('lots'),
      )
    if (sgf)
      layers.push(
        sewer?.length
          ? row(
              'sewer',
              separation(sewer[0].d),
              'Nearest mapped Springfield sewer pipe. Ask about service, capacity and connection costs.',
              geoms(sewer),
            )
          : missing('sewer', 'No pipe data returned for this area. Confirm with the utility.'),
      )
  }
  return { layers, terrain, asOf: new Date().toISOString() }
}

// Sample the center and four sides of an approximately 100-foot cross.
// Use the source's locationId. ArcGIS can omit points or return them out of order.
export async function ground(point, load = resource) {
  const [x, y] = point.map((n) => +n.toFixed(4))
  const dx = 15.24 / (111320 * Math.cos((y * Math.PI) / 180)),
    dy = 15.24 / 111132
  const points = [
    [x, y],
    [x - dx, y],
    [x + dx, y],
    [x, y - dy],
    [x, y + dy],
  ]
  const regions =
    nearNixa(point) || inBox(point, [-93.66, 36.8, -92.89, 37.115]) || x > -92.65
      ? ['Southern_2022_D22', 'FEMANRCS_2020_D20', 'FEMASouth_2017_D18']
      : ['FEMANRCS_2020_D20', 'Southwest_2021_D21', 'Southern_2022_D22']
  const q = new URLSearchParams({
    f: 'json',
    geometryType: 'esriGeometryMultipoint',
    geometry: JSON.stringify({ points, spatialReference: { wkid: 4326 } }),
    returnFirstValueOnly: 'true',
    interpolation: 'RSP_BilinearInterpolation',
  })
  const started = Date.now()
  for (const area of regions) {
    if (Date.now() - started > 3900) break
    const url =
      'https://lidar.msdis.missouri.edu/arcgis/rest/services/MO_' +
      area +
      '_DEM_UTM/ImageServer/getSamples?' +
      q
    const raw = await load(url).catch(() => null)
    if (!Array.isArray(raw?.samples) || raw.samples.length !== 5) continue
    const vals = [0, 1, 2, 3, 4].map((i) => raw.samples.find((s) => s.locationId === i)?.value)
    if (!vals.every((v) => v != null && String(v).trim() && Number.isFinite(+v) && +v > 0 && +v < 900))
      continue
    const grade = (Math.hypot(+vals[2] - vals[1], +vals[4] - vals[3]) / 30.48) * 100
    if (grade > 100) continue
    return {
      rise: Math.round((Math.max(...vals) - Math.min(...vals)) * 3.28084),
      grade: Math.round(grade * 10) / 10,
      year: area.split('_')[1],
    }
  }
  return null
}
