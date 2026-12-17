import { createServer } from 'node:http'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync, chmodSync } from 'node:fs'
import { openStore, inventory, overview, change, Problem, check } from './store.mjs'
import { base as siteOrigin } from '../src/data.ts'

const cookie = '__Host-russ'
const ttl = 60 * 60
const digest = (value) => createHash('sha256').update(value).digest()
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
async function body(req) {
  check(req.headers['content-type'] === 'application/json', 'Use JSON.', 415)
  check(Number(req.headers['content-length'] || 0) <= 8192, 'Too large.', 413)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= 8192, 'Too large.', 413)
    chunks.push(chunk)
  }
  let data
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Problem(400, 'Check the submitted details.')
  }
  check(data && typeof data === 'object' && !Array.isArray(data))
  return data
}
export function officeServer(db, origin, codes) {
  const accounts = Object.entries(codes).map(([user, code]) => [user, digest(code)])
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
      try {
        const ip = String(req.headers['cf-connecting-ip'] || 'local').slice(0, 48)
        const path = req.url
        check(req.method === 'GET' || req.method === 'POST', 'Unsupported method.', 405)
        if (req.method === 'GET' && path === '/api/preview') {
          allow('p' + ip, 180)
          return send(200, inventory(db))
        }
        check(path.startsWith('/api/office'), 'Missing route.', 404)
        const key = req.headers.cookie?.match(/(?:^|;\s*)__Host-russ=([\w-]{43})(?:;|$)/)?.[1]
        for (const [k, v] of sessions) if (v.until <= Date.now()) sessions.delete(k)
        const actor = sessions.get(key)?.actor
        if (req.method === 'GET') {
          if (path === '/api/office/session') return send(200, { signedIn: !!actor })
          check(actor, 'Sign in to open the office.', 401)
          check(path === '/api/office', 'Missing route.', 404)
          return send(200, overview(db, actor))
        }
        check(
          req.headers.origin === origin && req.headers['x-russ-office'] === '1',
          'Invalid request origin.',
          403,
        )
        const setCookie = (value) =>
          res.setHeader(
            'Set-Cookie',
            cookie +
              '=' +
              value +
              '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
              (value ? ttl : 0),
          )
        if (path === '/api/office/login') {
          allow('login' + ip, 8)
          allow('login-all', 90)
          const { code } = await body(req)
          check(typeof code === 'string')
          const candidate = digest(code.trim())
          const name = accounts.find(([, value]) => timingSafeEqual(value, candidate))?.[0]
          check(name, 'That access code did not match.', 401)
          const token = randomBytes(32).toString('base64url')
          sessions.delete(key)
          if (sessions.size >= 100) sessions.delete(sessions.keys().next().value)
          sessions.set(token, { actor: name, until: Date.now() + ttl * 1000 })
          setCookie(token)
          return send(200, overview(db, name))
        }
        if (path === '/api/office/logout') {
          sessions.delete(key)
          setCookie('')
          return send(200, { ok: true })
        }
        check(actor, 'Session expired. Sign in again.', 401)
        allow('staff' + ip, 100)
        const input = await body(req)
        check(sessions.get(key)?.until > Date.now(), 'Session expired.', 401)
        return send(200, change(db, actor, path.slice('/api/office/'.length), input))
      } catch (error) {
        if (error instanceof Problem) return send(error.status, { error: error.message })
        console.error('Office request failed', error.code || error.name)
        send(500, { error: 'The office could not complete this request.' })
      }
    },
  )
  return server
}
if (import.meta.main) {
  process.umask(0o077)
  mkdirSync('private', { recursive: true, mode: 0o700 })
  const db = openStore('private/office.sqlite')
  const server = officeServer(db, siteOrigin, {
    Danny: accessFile('Danny'),
    Russ: accessFile('Russ'),
  })
  const socket = './office.sock'
  if (lstatSync(socket, { throwIfNoEntry: false })?.isSocket()) unlinkSync(socket)
  server.listen(socket)
}
