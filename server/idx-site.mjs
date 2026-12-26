// Read-only display. This module never loads a Grid credential or makes a network request.
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { check, Problem } from './store.mjs'
import { currentPhoto, currentRefresh } from './idx-read.mjs'
import { gridDisclosure, localMark } from '../src/idxDisclosure.ts'
import {
  category,
  cluster,
  extent,
  inside,
  listingPoint,
  normalized,
  parseBox,
  perPage,
  propertyTypes,
  publicId,
  resultLimit,
  saveLimit,
  sorts,
} from '../src/idxSearch.ts'
import { areaFilter, parseArea } from '../src/idxArea.ts'

const featuredPath = '/api/idx/featured'
const opaque = (value) => createHash('sha256').update(value).digest('hex').slice(0, 24)
const unavailable = () => new Problem(503, 'Listings are being updated. Please try again shortly.')
const missing = () => new Problem(404, 'This property is no longer available here.')
const allowed = new Set([
  'area',
  'q',
  'type',
  'min',
  'max',
  'beds',
  'baths',
  'land',
  'garage',
  'year',
  'sort',
  'page',
  'box',
  'compact',
  'saved',
  'city',
  'homeOnly',
  'fit',
])
const validText = (v) => typeof v === 'string' && v.trim().length > 0
const getId = (path) => (publicId.test(path) ? path : null)
function readOnly(file) {
  if (!file || !isAbsolute(file) || file !== realpathSync(file)) throw unavailable()
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.mode & 0o077 || stat.nlink !== 1)
    throw unavailable()
  const db = new DatabaseSync(file, { readOnly: true, timeout: 400 })
  db.exec('PRAGMA query_only=ON;PRAGMA trusted_schema=OFF;PRAGMA temp_store=MEMORY;PRAGMA cache_size=-4096')
  return db
}
// Query normalization only. The displayed address and price always come from the feed.
const wordsForAddress = new Map(
  Object.entries({
    north: 'n',
    south: 's',
    east: 'e',
    west: 'w',
    northeast: 'ne',
    northwest: 'nw',
    southeast: 'se',
    southwest: 'sw',
    lane: 'ln',
    street: 'st',
    drive: 'dr',
    highway: 'hwy',
    road: 'rd',
    court: 'ct',
    avenue: 'ave',
    terrace: 'ter',
    trail: 'trl',
    boulevard: 'blvd',
    parkway: 'pkwy',
    circle: 'cir',
    place: 'pl',
    missouri: 'mo',
  }),
)
const addressWords = (value) =>
  normalized(value)
    .split(' ')
    .filter(Boolean)
    .map((v) => wordsForAddress.get(v) || v)
function project({ key, data }) {
  const v = JSON.parse(data)
  if (
    !v ||
    ![key, v.number, v.firm, v.city, v.contact, v.timestamp].every(validText) ||
    v.status !== 'Active' ||
    !Number.isFinite(v.price) ||
    v.price <= 0 ||
    !Number.isFinite(Date.parse(v.timestamp))
  )
    return null
  const id = opaque('listing/' + key)
  const entry = {
    id,
    status: 'Active',
    number: v.number,
    price: v.price,
    city: v.city,
    firm: v.firm,
    contact: v.contact,
    timestamp: v.timestamp,
  }
  // Keep the response an allowlist even after a future private schema expansion.
  for (const k of [
    'address',
    'street',
    'state',
    'zip',
    'county',
    'type',
    'subtype',
    'subdivision',
    'entered',
  ])
    if (validText(v[k])) entry[k] = v[k]
  for (const k of ['beds', 'fullBaths', 'halfBaths', 'acres', 'yearBuilt', 'garageSpaces'])
    if (Number.isFinite(v[k]) && v[k] >= 0) entry[k] = v[k]
  if (/\b(?:lease|rental|rentals|for rent)\b/i.test((v.type || '') + ' ' + (v.subtype || ''))) return null
  const kind = category(entry)
  const place =
    ' ' +
    addressWords(
      [v.address, v.street, v.city, v.state, v.zip, v.county, v.subdivision].filter(Boolean).join(' '),
    ).join(' ') +
    ' '
  const extra = {}
  if (validText(v.remarks)) extra.remarks = v.remarks
  if (Number.isFinite(v.annualTax) && v.annualTax >= 0) extra.annualTax = v.annualTax
  if (Number.isFinite(v.fee) && v.fee >= 0 && validText(v.frequency))
    Object.assign(extra, { fee: v.fee, frequency: v.frequency })
  return {
    id,
    key,
    // The local feed retains the primary agent's name, not an agent ID.
    // Match both fields exactly and keep the identity out of public records.
    isRuss:
      validText(v.listingAgent) &&
      v.listingAgent.trim().toLowerCase() === 'ruslan prisyazhnyuk' &&
      v.firm.trim().toLowerCase() === 'the agency real estate',
    entry,
    extra,
    kind,
    place,
    price: v.price,
    point: listingPoint(v.point) ? v.point : null,
    area: Number.isFinite(v.livingArea) ? v.livingArea : 0,
    date: Date.parse(v.entered) || 0,
    city: normalized(v.city),
  }
}
// A single distant coordinate can shrink an entire town to one marker.
// Only adjust the opening camera on an exact town or ZIP search. The full
// list and all original positions remain available, including the far ones.
function townView(points) {
  if (points.length < 20) return points
  const trim = Math.ceil(points.length / 40)
  const range = (axis) => {
    const sorted = points.map((r) => r.point[axis]).sort((a, b) => a - b)
    return [sorted[trim], sorted[sorted.length - trim - 1]]
  }
  const [west, east] = range(0),
    [south, north] = range(1)
  // Near southwest Missouri a degree of longitude spans about 80% of
  // the distance of a degree of latitude. Leave room for rural addresses.
  const span = ([w, s, e, n]) => Math.max((e - w) * 0.8, n - s)
  const full = span(extent(points))
  const mid = Math.max(0.04, span([west, south, east, north]))
  if (full < mid * 2.5) return points
  const margin = mid * 0.6
  const central = [west - margin / 0.8, south - margin, east + margin / 0.8, north + margin]
  const near = points.filter((r) => inside(r.point, central))
  return near.length >= points.length * 0.95 && span(extent(near)) < full / 2 ? near : points
}

// Search suggestions are local place names, never street addresses, contact
// information, listing IDs or detailed property records.
function locations(rows, params) {
  const q = params.get('q')?.trim() || ''
  check(params.size === 1 && /^(?:\d{2,5}|[\p{L}][\p{L} .’'-]{1,39})$/u.test(q))
  const prefix = normalized(q)
  check(prefix.length >= 2)
  const digits = /^\d+$/.test(prefix)
  const entries = new Map()
  for (const { city, entry } of rows) {
    const zip = entry.zip?.slice(0, 5)
    if (digits ? !zip?.startsWith(prefix) || !/^\d{5}$/.test(zip) : !city.startsWith(prefix)) continue
    const key = digits ? zip : city
    const existing = entries.get(key)
    if (existing) {
      existing.matches++
      if (digits && existing.hint !== entry.city) existing.hint = 'ZIP code'
      continue
    }
    entries.set(key, {
      value: digits ? zip : entry.city,
      hint: digits ? entry.city : 'City',
      matches: 1,
      exact: key === prefix,
    })
  }
  return [...entries.values()]
    .sort(
      (a, b) => Number(b.exact) - Number(a.exact) || b.matches - a.matches || a.value.localeCompare(b.value),
    )
    .slice(0, 5)
    .map(({ value, hint }) => ({ value, hint }))
}

function filter(rows, params) {
  for (const k of params.keys()) check(allowed.has(k) && params.getAll(k).length === 1)
  const str = (k) => params.get(k)?.trim() || ''
  const num = (k, otherwise = 0) => {
    const v = str(k)
    if (!v) return otherwise
    check(/^\d{1,12}(?:\.\d{1,3})?$/.test(v))
    return Number(v)
  }
  const min = num('min'),
    max = num('max', Infinity),
    beds = num('beds'),
    baths = num('baths'),
    land = num('land'),
    garage = num('garage'),
    year = num('year'),
    type = str('type'),
    order = str('sort') || 'Newest'
  check(min <= max && (propertyTypes.includes(type) || type === '') && sorts.includes(order))
  const requestedPage = num('page', 1)
  check(
    Number.isInteger(requestedPage) &&
      requestedPage >= 1 &&
      requestedPage <= Math.ceil(resultLimit / perPage),
  )
  const search = str('q')
  check(search.length <= 96 && str('city').length <= 80)
  const q = normalized(search.replace(/^mls\s*#?\s*/i, '').replace(/^SOM(?=\d)/i, ''))
  const words = addressWords(q)
  check(!search || words.length > 0)
  const byNumber = /^(mls\b|som\d|#\s*\d)/i.test(search) || /^\d{6,}$/.test(q)
  const town = q.replace(/ (mo|missouri)$/, '')
  const byCity = !byNumber && !!town && rows.some((r) => r.city === town)
  const byZip = !byNumber && /^\d{5}$/.test(q) && rows.some((r) => r.entry.zip?.slice(0, 5) === q)
  const city = normalized(str('city'))
  check(!params.has('fit') || str('fit') === 'all')
  const saved = params.has('saved') ? str('saved').split(',').filter(Boolean) : null
  if (saved) check(saved.length <= saveLimit && saved.every(getId))
  const box = parseBox(str('box'))
  check(!params.has('box') || box)
  const outline = parseArea(str('area'))
  check(!params.has('area') || !!outline)
  const within = outline && areaFilter(outline)
  const matches = rows.filter(({ entry: r, city: c, kind, id, place }) => {
    if (saved && !saved.includes(id)) return false
    if ((type && kind !== type) || (city && c !== city)) return false
    if (str('homeOnly') === '1' && !['House', 'Condo or townhome', 'Multifamily'].includes(kind)) return false
    if (
      r.price < min ||
      r.price > max ||
      (r.beds ?? 0) < beds ||
      (r.fullBaths ?? 0) + (r.halfBaths ?? 0) / 2 < baths ||
      (r.acres ?? 0) < land ||
      (r.garageSpaces ?? 0) < garage ||
      (r.yearBuilt ?? 0) < year
    )
      return false
    if (!q) return true
    if (byNumber) return normalized(r.number) === q
    if (byCity) return c === town
    if (byZip) return r.zip?.slice(0, 5) === q
    return (
      normalized(r.number) === q ||
      words.every((word) => place.includes(' ' + word + (/^\d+$/.test(word) || word.length <= 2 ? ' ' : '')))
    )
  })
  const located = matches.filter((r) => r.point)
  const inView =
    box || within
      ? located.filter((r) => (!box || inside(r.point, box)) && (!within || within(r.point)))
      : located
  const all = box || within ? inView : matches
  const nearby = !box && !within && !saved && (byCity || byZip || city) ? townView(inView) : inView
  const mapped = str('fit') === 'all' ? inView : nearby
  const bounds = extent(mapped)
  const items = all.sort((a, b) => {
    switch (order) {
      case 'Lowest price':
        return a.price - b.price || a.id.localeCompare(b.id)
      case 'Highest price':
        return b.price - a.price || a.id.localeCompare(b.id)
      case 'Newest build':
        return (b.entry.yearBuilt || 0) - (a.entry.yearBuilt || 0) || b.date - a.date
      case 'Most land':
        return (b.entry.acres || 0) - (a.entry.acres || 0) || b.date - a.date
      case 'Most garage space':
        return (b.entry.garageSpaces || 0) - (a.entry.garageSpaces || 0) || b.date - a.date
      case 'Most living area':
        return b.area - a.area || b.date - a.date
      default:
        return (
          b.date - a.date || b.entry.timestamp.localeCompare(a.entry.timestamp) || a.id.localeCompare(b.id)
        )
    }
  })
  const available = Math.min(items.length, resultLimit)
  const page = Math.max(1, Math.min(requestedPage, Math.ceil(available / perPage)))
  const start = (page - 1) * perPage
  const cards = items.slice(start, Math.min(start + perPage, available))
  return {
    page,
    items: cards,
    available,
    count: items.length,
    withLocation: inView.length,
    distant: inView.length - nearby.length,
    box: bounds,
    pins: bounds
      ? cluster(
          mapped,
          box || bounds,
          str('compact') === '1',
          cards.map((c) => c.id),
        )
      : [],
  }
}

function mediaPath(id, p) {
  return '/api/idx/image/' + id + '/' + p.position + '/' + opaque('image/' + p.media_key)
}
function home(db, r, detail = false) {
  const links = db
    .prepare(
      'SELECT position,media_key FROM gallery WHERE listing=? ORDER BY position' + (detail ? '' : ' LIMIT 1'),
    )
    .all(r.key)
  return { ...r.entry, ...(detail ? r.extra : {}), photos: links.map((p) => mediaPath(r.id, p)) }
}
function sendFile(res, body, type, compressed = false) {
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
  })
  res.end(body)
}
function streets(db, path, res) {
  const zxy = /^\/api\/idx\/streets\/(\d{1,2})\/(\d{1,5})\/(\d{1,5})$/.exec(path)
  if (zxy) {
    const [z, x, y] = zxy.slice(1).map(Number)
    check(z >= 5 && z <= 15 && x < 2 ** z && y < 2 ** z, 'Unknown tile.', 404)
    const bytes = db.prepare('SELECT body FROM tile WHERE z=? AND x=? AND y=?').get(z, x, y)?.body
    return sendFile(res, bytes || Buffer.alloc(0), 'application/vnd.mapbox-vector-tile', !!bytes)
  }
  const range = /^\/api\/idx\/font\/Noto\/(\d{1,5}-\d{1,5})$/.exec(path)
  if (range)
    return sendFile(
      res,
      db.prepare('SELECT body FROM glyph WHERE name=?').get(range[1])?.body || Buffer.alloc(0),
      'application/x-protobuf',
    )
  if (path === '/api/idx/font/license')
    return sendFile(
      res,
      Buffer.from(db.prepare('SELECT text FROM license').get().text),
      'text/plain; charset=utf-8',
    )
  throw missing()
}

export function idxSite(file, requestRefresh) {
  let catalog,
    tiles,
    cached,
    stamp,
    display,
    onDemand = false
  function reset() {
    catalog?.close()
    tiles?.close()
    catalog = tiles = cached = stamp = display = undefined
  }
  function open() {
    if (!file || !existsSync(file)) {
      reset()
      throw unavailable()
    }
    const s = lstatSync(file)
    if (!s.isFile() || s.uid !== process.getuid() || s.mode & 0o077 || s.nlink !== 1) {
      reset()
      throw unavailable()
    }
    const key = [s.ino, s.ctimeMs, s.size].join('/')
    if (key === stamp && cached?.file) {
      if (lstatSync(cached.file).ino !== cached.ino) {
        reset()
        throw unavailable()
      }
      return
    }
    reset()
    const cfg = JSON.parse(readFileSync(file, 'utf-8'))
    const { displayingBroker, gridLogo, officialIcon, asOfNotice, dmcaContact, dmcaParagraphs } = cfg
    if (cfg.enabled !== true || !localMark(officialIcon) || !localMark(gridLogo)) throw unavailable()
    for (const mark of [gridLogo, officialIcon]) {
      const stat = lstatSync(join(cfg.publicRoot, mark))
      if (!stat.isFile() || !stat.size) throw unavailable()
    }
    display = { displayingBroker, gridLogo, officialIcon, asOfNotice, dmcaContact, dmcaParagraphs }
    catalog = readOnly(cfg.database)
    tiles = readOnly(cfg.streets)
    cached = { file: cfg.database, ino: lstatSync(cfg.database).ino }
    onDemand = cfg.refreshOnSearch === true
    stamp = key
  }
  function read(url) {
    const db = catalog
    db.exec('BEGIN')
    try {
      const refresh = currentRefresh(db)
      if (!refresh) {
        cached = { file: cached.file, ino: cached.ino }
        throw unavailable()
      }
      gridDisclosure(display, refresh)
      const revision = db.prepare('SELECT revision FROM display_version WHERE id=1').get().revision
      if (!cached || cached.revision !== revision || cached.last !== refresh.lastComplete) {
        const rows = []
        for (const raw of db.prepare('SELECT key,data FROM listings').iterate()) {
          const entry = project(raw)
          if (entry) rows.push(entry)
        }
        cached = {
          file: cached.file,
          ino: cached.ino,
          revision,
          last: refresh.lastComplete,
          rows,
          lookup: new Map(rows.map((r) => [r.id, r])),
        }
      }
      if (url === null) {
        const totals = db
          .prepare(
            'SELECT (SELECT count(*) FROM gallery) photos,(SELECT count(*) FROM photo_queue) remaining',
          )
          .get()
        return {
          state: 'ready',
          updated: refresh.lastComplete,
          cutoff: refresh.refreshBefore,
          listings: cached.rows.length,
          located: cached.rows.filter((r) => r.point).length,
          ...totals,
        }
      }
      const path = url.pathname
      const meta = { refresh, config: display, serverTime: Date.now() }
      const q = url.searchParams
      if (path === featuredPath && !url.search) {
        const items = cached.rows
          .filter((r) => r.isRuss)
          .sort((a, b) => b.date - a.date || a.id.localeCompare(b.id))
          .map((r) => home(db, r))
        return { json: { ...meta, items } }
      }
      if (path === '/api/idx/locations') {
        return { json: { ...meta, choices: locations(cached.rows, q) } }
      }
      if (path === '/api/idx/search') {
        const result = filter(cached.rows, q)
        return { json: { ...meta, ...result, items: result.items.map((r) => home(db, r)) } }
      }
      if (url.search) throw missing()
      const parts = path.split('/')
      const item = cached.lookup.get(parts[4])
      if (!item) throw missing()
      if (parts[3] === 'listing' && parts.length === 5)
        return { json: { ...meta, item: home(db, item, true) } }
      if (parts[3] === 'image' && parts.length === 7 && /^\d{1,5}$/.test(parts[5])) {
        const position = Number(parts[5])
        const record = db
          .prepare('SELECT position,media_key FROM gallery WHERE listing=? AND position=?')
          .get(item.key, position)
        if (!record || mediaPath(item.id, record) !== path) throw missing()
        const photo = currentPhoto(db, item.key, position)
        if (photo) return { photo }
      }
      throw missing()
    } finally {
      db.exec('ROLLBACK')
    }
  }
  function verifyCurrent() {
    // A revoked record or cutoff wins even if the previous read ran long.
    if (
      !currentRefresh(catalog) ||
      cached.revision !== catalog.prepare('SELECT revision FROM display_version WHERE id=1').get().revision
    )
      throw unavailable()
  }
  // The authenticated editor also starts from the live display projection.
  // Reading preferences in the office must not trigger a provider refresh.
  function featured() {
    try {
      open()
      const { json } = read({ pathname: featuredPath })
      verifyCurrent()
      return json
    } catch (error) {
      if (error instanceof Problem) throw error
      reset()
      throw unavailable()
    }
  }
  function handle(req, res, allow, ip, send, origin, selectFeatured) {
    res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store')
    res.setHeader('Cache-Control', 'private, no-store, max-age=0')
    res.setHeader('X-Robots-Tag', 'noindex, noarchive, nosnippet, noimageindex')
    try {
      check(req.method === 'GET', 'Read only.', 405)
      check(req.url.length <= 2200 && !req.url.includes('\\') && !req.url.includes('#'))
      const url = new URL(req.url, origin)
      check(url.origin === origin && url.pathname.startsWith('/api/idx/'))
      check(!req.headers.origin || req.headers.origin === origin, 'Use this website.', 403)
      check(
        !req.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(req.headers['sec-fetch-site']),
        'Use this website.',
        403,
      )
      const tile = /^\/api\/idx\/(?:streets|font)\//.test(url.pathname)
      const image = url.pathname.startsWith('/api/idx/image/')
      if (!tile && !image) check(req.headers['x-russ-search'] === '1', 'Open property search.', 403)
      allow('idx-global', 4200)
      const suggest = url.pathname === '/api/idx/locations'
      allow(
        (tile ? 'streets:' : image ? 'gallery:' : suggest ? 'places:' : 'catalog:') + ip,
        tile ? 1200 : image ? 300 : 52,
      )
      open()
      if (tile) return streets(tiles, url.pathname, res)
      if (
        onDemand &&
        requestRefresh &&
        (url.pathname === '/api/idx/search' ||
          (url.pathname === featuredPath && !url.search) ||
          /^\/api\/idx\/listing\/[a-f0-9]{24}$/.test(url.pathname))
      )
        requestRefresh(catalog)
      const result = read(url)
      if (url.pathname === featuredPath) result.json.items = selectFeatured(result.json.items)
      verifyCurrent()
      if (result.photo) return sendFile(res, result.photo.bytes, result.photo.contentType)
      return send(200, result.json)
    } catch (e) {
      if (e instanceof Problem) {
        if (e.status === 429) console.warn('IDX request limit reached', opaque('idx:' + ip).slice(0, 12))
        throw e
      }
      reset()
      console.error('IDX display unavailable', e.code || e.name)
      throw unavailable()
    }
  }
  // Expose technical health only to a signed-in staff member. No query to
  // MLS Grid, no customer records, and no background progress polling.
  function status() {
    try {
      open()
      if (!currentRefresh(catalog)) {
        const row = catalog.prepare('SELECT state,completed FROM replication WHERE id=1').get()
        return {
          state: row?.state === 'reseed' ? 'reseed' : row?.state === 'syncing' ? 'incomplete' : 'hidden',
          updated: row?.completed ? new Date(row.completed).toISOString() : null,
        }
      }
      return read(null)
    } catch {
      reset()
      return { state: 'unavailable' }
    }
  }
  return { handle, status, featured, close: reset }
}
