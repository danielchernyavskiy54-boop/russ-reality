import jpeg from 'jpeg-js'
import {
  clients,
  clientVersion,
  deskData,
  changeClients,
  receive,
  publicStories,
  publicTestimonialFeed,
  photoData,
  storePhoto,
} from './clients.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import atlas from './scout-data/nixa.json' with { type: 'json' }
import research from './scout-data/research.json' with { type: 'json' }
import { photoReview } from './scout-photo.mjs'
import { officeTrace, traceClient } from './scout-trace.mjs'
import { mapClient, mapFile, mapInput } from './scout-map.mjs'
import { randomBytes } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync, chmodSync } from 'node:fs'
import { openStore, inventory, overview, change, Problem, check } from './store.mjs'
import { base as siteOrigin } from '../src/data.ts'
import { passkeyService, readCookie, setCookie } from './passkeys.mjs'
import { idxSite } from './idx-site.mjs'
import { featuredListings, visibleFeatured, saveFeatured } from './idx-featured.mjs'
import { demandRefresh } from './idx-demand.mjs'
import { changePartner, partnerDetail } from './partners.mjs'
import { mailStatus, partnerMailActions, recoverInterrupted } from './partner-mail.mjs'
import { connectMail, partnerClient } from './partner-client.mjs'
import { changeSchedule } from './schedule.mjs'
import { calendarActions, calendarClient, calendarStatus } from './calendar-client.mjs'

const ttl = 60 * 60 * 1000
const aerials = new Map(
  [
    'city-2024.jpg',
    ...Object.keys(atlas.areas).flatMap((area) => [area + '-2020.jpg', area + '-2024.jpg']),
  ].map((name) => ['/api/office/scout/' + name, new URL('./scout-data/' + name, import.meta.url)]),
)
function accessFile(actor) {
  const file = 'private/' + actor.toLowerCase() + '-access.txt'
  try {
    writeFileSync(file, randomBytes(24).toString('base64url') + '\n', { mode: 0o600, flag: 'wx' })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  chmodSync(file, 0o600)
  const code = readFileSync(file, 'utf8').trim()
  if (!/^[a-zA-Z0-9_-]{32}$/.test(code)) throw Error('Check local office access files')
  return code
}
async function read(req, max) {
  check(Number(req.headers['content-length'] || 0) <= max, 'Too large.', 413)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= max, 'Too large.', 413)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function body(req) {
  check(req.headers['content-type'] === 'application/json', 'Use JSON.', 415)
  const bytes = await read(req, 8192)
  let data
  try {
    data = JSON.parse(bytes.toString('utf8'))
  } catch {
    throw new Problem(400, 'Check the submitted details.')
  }
  check(data && typeof data === 'object' && !Array.isArray(data))
  return data
}
function cleanPhoto(bytes) {
  check(
    bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217,
    'Choose a JPEG photo.',
  )
  try {
    const { width, height, data } = jpeg.decode(bytes, {
      maxResolutionInMP: 4,
      maxMemoryUsageInMB: 64,
      tolerantDecoding: false,
      useTArray: true,
    })
    check(width > 0 && height > 0 && width <= 2400 && height <= 2400)
    return jpeg.encode({ width, height, data }, 88).data
  } catch {
    throw new Problem(400, 'Could not read this photo. Choose a different one.')
  }
}
export function officeServer(
  db,
  origin,
  codes,
  clientDb = clients(),
  photos = photoReview(),
  maps = mapClient(),
  traces = traceClient(),
  idx = idxSite(),
  mail = partnerClient(),
  calendar = calendarClient(),
) {
  recoverInterrupted(clientDb)
  const partnerMail = partnerMailActions(clientDb, mail)
  const calendarAction = calendarActions(clientDb, calendar, (actor) => deskData(clientDb, actor))
  const sessions = new Map()
  const rates = new Map()
  function allow(id, limit) {
    const now = Date.now()
    if (rates.size > 5000) for (const [key, x] of rates) if (x.until < now) rates.delete(key)
    const key = rates.size >= 6000 && !rates.has(id) ? 'other' : id
    let entry = rates.get(key)
    if (!entry || entry.until < now) {
      entry = { count: 0, until: now + 60000 }
      rates.set(key, entry)
    }
    check(++entry.count <= limit, 'Too many attempts. Try again in a minute.', 429)
  }
  const keys = passkeyService(db, origin, codes, sessions, allow)
  const workspace = (session, result = overview(db, session.actor)) => ({
    ...result,
    ...deskData(clientDb, session.actor),
    partnerMailbox: mailStatus(clientDb, mail, session.actor),
    calendarConnection: calendarStatus(clientDb, calendar, session.actor),
    canReviewPhoto: photos.available(),
    expires: session.until,
    security: keys.view(session),
  })
  const server = createServer(
    { maxHeaderSize: 16384, requestTimeout: 10000, headersTimeout: 8000 },
    async (req, res) => {
      function send(code, data) {
        res.writeHead(code, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
        })
        res.end(JSON.stringify(data))
      }
      function image(bytes) {
        check(bytes, 'Photo unavailable.', 404)
        res.writeHead(200, {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, no-store',
          'Cross-Origin-Resource-Policy': 'same-origin',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(bytes)
      }
      function photo(staff) {
        image(photoData(clientDb, req.url.split('/').at(-1), staff))
      }
      function sendMapData(key, { type, bytes, compressed }) {
        check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
        res.writeHead(200, {
          'Content-Type': type,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Cross-Origin-Resource-Policy': 'same-origin',
          ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
        })
        res.end(bytes)
      }
      async function sendMap(key, input) {
        sendMapData(key, await maps.call(input))
      }
      try {
        const ip = String(req.headers['cf-connecting-ip'] || 'local').slice(0, 48)
        const path = req.url
        check(req.method === 'GET' || req.method === 'POST', 'Unsupported method.', 405)
        if (path.startsWith('/api/idx/'))
          return idx.handle(req, res, allow, ip, send, origin, (items) => visibleFeatured(db, items))
        if (req.method === 'GET' && path === '/api/preview') {
          allow('p' + ip, 180)
          return send(200, inventory(db))
        }
        if (req.method === 'POST' && path === '/api/inquiries') {
          check(
            req.headers.origin === origin && req.headers['x-russ-inquiry'] === '1',
            'Please submit from our website.',
            403,
          )
          allow('inquiry:' + ip, 5)
          allow('inquiries', 60)
          return send(200, receive(clientDb, await body(req)))
        }
        if (req.method === 'GET' && path === '/api/testimonials') {
          allow('testimonials:' + ip, 90)
          return send(200, publicTestimonialFeed(clientDb))
        }
        if (req.method === 'GET' && path === '/api/portfolio') {
          allow('portfolio:' + ip, 90)
          return send(200, publicStories(clientDb))
        }
        if (req.method === 'GET' && /^\/api\/portfolio\/photo\/[a-f0-9-]{36}$/.test(path)) {
          allow('images:' + ip, 240)
          return photo(false)
        }
        check(path.startsWith('/api/office'), 'Missing route.', 404)
        const key = readCookie(req, '')
        for (const [k, v] of sessions) if (v.until <= Date.now()) sessions.delete(k)
        const session = sessions.get(key)
        const actor = session?.actor
        if (req.method === 'GET') {
          if (path === '/api/office/session')
            return send(200, {
              signedIn: !!actor,
              setup: actor ? undefined : keys.setup(key),
              actor,
              version: actor ? clientVersion(clientDb) : undefined,
              inventory: actor
                ? inventory(db)
                    .map((p) => p.revision)
                    .join('.')
                : undefined,
            })
          check(actor, 'Sign in to open the office.', 401)
          const partner = path.match(/^\/api\/office\/partners\/(\d{1,12})$/)
          if (partner) {
            allow('partner-read:' + actor, 100)
            return send(200, partnerDetail(clientDb, actor, Number(partner[1])))
          }
          if (path === '/api/office/idx-featured') {
            allow('idx-featured:' + actor, 24)
            const data = idx.featured()
            return send(200, { ...data, ...featuredListings(db, data.items) })
          }
          if (path === '/api/office/idx-status') {
            allow('idx-status:' + actor, 12)
            return send(200, idx.status())
          }
          if (path === '/api/office/scout') return send(200, { ...atlas, research })
          if (path === '/api/office/scout/counties') {
            allow('counties:' + actor, 24)
            const bytes = await readFile(new URL('./scout-data/counties.json.gz', import.meta.url)).catch(
              () => null,
            )
            check(
              bytes && bytes.length <= 1500000 && bytes[0] === 31 && bytes[1] === 139,
              'County suggestions unavailable.',
              503,
            )
            return sendMapData(key, { type: 'application/json', bytes, compressed: true })
          }
          const file = mapFile(path)
          if (file) {
            allow(
              file.file.startsWith('recent/') || file.file.startsWith('prior/')
                ? 'air:' + actor
                : 'tiles:' + actor,
              file.file.startsWith('recent/') || file.file.startsWith('prior/') ? 220 : 1400,
            )
            return await sendMap(key, file)
          }
          if (aerials.has(path)) {
            allow('scout:' + ip, 240)
            const bytes = await readFile(aerials.get(path))
            check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
            return image(bytes)
          }
          if (/^\/api\/office\/photo\/[a-f0-9-]{36}$/.test(path)) return photo(true)
          check(path === '/api/office', 'Missing route.', 404)
          return send(200, workspace(session))
        }
        check(
          req.headers.origin === origin && req.headers['x-russ-office'] === '1',
          'Invalid request origin.',
          403,
        )
        function signIn(name, keyNumber) {
          const token = randomBytes(32).toString('base64url')
          sessions.delete(key)
          if (sessions.size >= 100) sessions.delete(sessions.keys().next().value)
          const since = Date.now()
          const current = { actor: name, keyNumber, since, until: since + ttl }
          sessions.set(token, current)
          setCookie(res, '', token, ttl)
          return send(200, workspace(current))
        }
        if (path === '/api/office/setup') {
          allow('setup:' + ip, 8)
          allow('setup-all', 90)
          check(!session, 'Sign out before setting up another account.', 409)
          const { code } = await body(req)
          check(typeof code === 'string')
          return send(200, keys.redeem(code.trim(), res))
        }
        if (path === '/api/office/logout') {
          if (!sessions.delete(key)) keys.cancelSetup(key)
          setCookie(res, '', '')
          return send(200, { ok: true })
        }
        if (path.startsWith('/api/office/passkey/')) {
          const action = path.slice('/api/office/passkey/'.length)
          const input = await body(req)
          if (action === 'remove') {
            allow('remove:' + ip, 8)
            keys.remove(key, input)
            return send(200, workspace(session))
          }
          const result = await keys.ceremony(action, req, res, key, input, ip)
          if (action === 'login') return signIn(result.actor, result.keyNumber)
          return send(200, result)
        }
        check(actor, 'Session expired. Sign in again.', 401)
        if (path === '/api/office/scout/map') {
          allow('map:' + actor, 180)
          const input = mapInput(await body(req))
          check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
          if (
            input.kind === 'project' ||
            input.kind === 'inspect' ||
            input.kind === 'trip' ||
            input.kind === 'city'
          )
            allow(
              'map:' + input.kind + ':' + actor,
              input.kind === 'project' ? 4 : input.kind === 'city' ? 12 : 24,
            )
          return await sendMap(key, input)
        }
        allow('staff' + ip, 100)
        if (path === '/api/office/scout/review') {
          allow('review:' + actor, 4)
          check(req.headers['content-type'] === 'image/jpeg', 'Choose a JPEG photo.', 415)
          check(photos.available(), 'Photo check is offline. You can still enter a field observation.', 503)
          const bytes = await read(req, 1000000)
          check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
          const result = await photos.review(cleanPhoto(bytes))
          check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
          return send(200, result)
        }
        if (path === '/api/office/photo') {
          allow('upload:' + ip, 12)
          check(req.headers['content-type'] === 'image/jpeg', 'Upload a JPEG photo.', 415)
          const bytes = await read(req, 3000000)
          check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
          return send(200, storePhoto(clientDb, cleanPhoto(bytes)))
        }
        const input = await body(req)
        check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
        if (path.startsWith('/api/office/calendar/')) {
          const action = path.slice('/api/office/calendar/'.length)
          const active = () => sessions.get(key)?.until > Date.now()
          if (['add', 'edit', 'remove', 'mark'].includes(action))
            changeSchedule(clientDb, actor, action, input)
          else {
            allow('calendar:' + actor + action, action === 'preview' ? 12 : 6)
            const result = await calendarAction(session, action, input, active)
            check(active(), 'Session expired.', 401)
            if (action === 'connect' || action === 'preview') return send(200, result)
          }
          return send(200, workspace(session))
        }
        if (path.startsWith('/api/office/partners/')) {
          const action = path.slice('/api/office/partners/'.length)
          const active = () => sessions.get(key)?.until > Date.now()
          if (['connect', 'authorize', 'disconnect'].includes(action)) {
            allow('partner-connect:' + actor, 6)
            const result = await connectMail(session, mail, action, input)
            check(active(), 'Session expired.', 401)
            if (action === 'connect') return send(200, result)
          } else if (['check', 'review', 'send', 'reconcile'].includes(action)) {
            allow('partner-mail:' + actor + action, action === 'check' ? 6 : 12)
            const result = await partnerMail(session, action, input, active)
            check(active(), 'Session expired.', 401)
            if (action === 'review') return send(200, result)
          } else changePartner(clientDb, actor, action, input)
          return send(200, workspace(session))
        }
        if (path === '/api/office/idx-featured') {
          allow('idx-featured:' + actor, 24)
          const data = idx.featured()
          return send(200, { ...data, ...saveFeatured(db, actor, data.items, input) })
        }
        if (path === '/api/office/scout/trace') {
          allow('trace:' + actor, 24)
          const result = await officeTrace(clientDb, traces, actor, input)
          check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
          return send(200, result)
        }
        if (path.startsWith('/api/office/crm/')) {
          changeClients(clientDb, actor, path.slice('/api/office/crm/'.length), input)
          return send(200, workspace(session))
        }
        return send(200, workspace(session, change(db, actor, path.slice('/api/office/'.length), input)))
      } catch (error) {
        if (error instanceof Problem) return send(error.status, { error: error.message })
        console.error('Office request failed', error.code || error.name)
        send(500, { error: 'The office could not complete this request.' })
      }
    },
  )
  server.on('close', () => idx.close())
  return server
}
if (import.meta.main) {
  process.umask(0o077)
  mkdirSync('private', { recursive: true, mode: 0o700 })
  const db = openStore('private/office.sqlite')
  const server = officeServer(
    db,
    siteOrigin,
    {
      Danny: accessFile('Danny'),
      Russ: accessFile('Russ'),
    },
    clients('private/clients.sqlite'),
    undefined,
    undefined,
    undefined,
    idxSite('private/idx-site.json', demandRefresh()),
  )
  const socket = './office.sock'
  if (lstatSync(socket, { throwIfNoEntry: false })?.isSocket()) unlinkSync(socket)
  server.listen(socket)
}
