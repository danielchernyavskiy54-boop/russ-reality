import { createHash, randomBytes } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { check, Problem } from './store.mjs'
import { emailAddress } from './partners.mjs'
import { base } from '../src/data.ts'

export const redirect = base + '/admin'
const digest = (value) => createHash('sha256').update(value).digest('base64url')
export const grantFile = (actor, sender, clientId) => actor + '-' + digest(clientId + '|' + sender) + '.cred'

function privateFile(path, socket = false) {
  const s = lstatSync(path, { throwIfNoEntry: false })
  return !!s && (socket ? s.isSocket() : s.isFile()) && s.uid === process.getuid() && !(s.mode & 0o077)
}
export function googleSettings(dir, actor) {
  const off = { sender: '', address: '', enabled: false, connected: false, configured: false, clientId: '' }
  try {
    const file = join(dir, 'settings.json')
    if (!['Danny', 'Russ'].includes(actor) || !privateFile(file)) return off
    const cfg = JSON.parse(readFileSync(file, 'utf8'))
    const id = cfg.clientId
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)) return off
    const sender = emailAddress(cfg.accounts?.[actor])
    const address =
      typeof cfg.postalAddress === 'string' && /^[^\x00-\x1f\x7f]{12,180}$/.test(cfg.postalAddress.trim())
        ? cfg.postalAddress.trim()
        : ''
    return {
      sender,
      address,
      clientId: id,
      configured: true,
      enabled: cfg.allowSending === true && !!address,
      connected: privateFile(join(dir, grantFile(actor, sender, id))),
    }
  } catch {
    return off
  }
}

// Only a local socket is available to the passkey server. No secret or token is returned to it.
export function googleClient(dir, calendar = false) {
  const service = calendar ? 'calendar' : 'mail'
  const socketPath = join(dir, service + '.sock')
  function status(actor) {
    const info = googleSettings(dir, actor)
    return info.configured && !privateFile(socketPath, true)
      ? { ...info, configured: false, connected: false, enabled: false }
      : info
  }
  function call(actor, input) {
    check(
      status(actor).configured,
      calendar ? 'Calendar connection unavailable.' : 'The email connection is offline.',
      503,
    )
    return new Promise((resolve, reject) => {
      const unavailable = () =>
        reject(
          new Problem(
            503,
            calendar
              ? 'Calendar sync interrupted. Check the connection and sync again.'
              : 'The mailbox could not be reached.',
          ),
        )
      const payload = JSON.stringify({ actor, input })
      const req = request(
        {
          socketPath,
          path: '/' + service,
          method: 'POST',
          agent: false,
          signal: AbortSignal.timeout(calendar ? 56000 : 31000),
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
        },
        (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (s) => {
            text += s
            if (text.length > 3000000) res.destroy(new Error('Mail response too large'))
          })
          res.on('error', unavailable)
          res.on('end', () => {
            try {
              const data = JSON.parse(text)
              if (res.statusCode === 200) return resolve(data)
              if (res.statusCode === 403)
                return reject(
                  new Problem(
                    403,
                    calendar
                      ? 'Check the approved Google Calendar account.'
                      : 'Check the mailbox connection and sender settings.',
                  ),
                )
              if (res.statusCode === 409)
                return reject(
                  new Problem(
                    409,
                    calendar
                      ? 'Reconnect your approved Google Calendar account.'
                      : 'Reconnect the approved Gmail account.',
                  ),
                )
            } catch {}
            unavailable()
          })
        },
      )
      req.on('error', unavailable)
      req.end(payload)
    })
  }
  return { status, call }
}

export async function connectGoogle(session, mail, action, input, scopes, calendar = false) {
  const key = calendar ? 'calendarLogin' : 'mailLogin'
  const { actor } = session
  const box = mail.status(actor)
  check(box.configured, calendar ? 'Calendar setup is pending.' : 'Mailbox setup is pending.', 409)
  if (action === 'connect') {
    const state = (calendar ? 'calendar-' : 'partners-') + randomBytes(32).toString('base64url')
    const verifier = randomBytes(48).toString('base64url')
    session[key] = { state, verifier, until: Date.now() + 600000, sender: box.sender, clientId: box.clientId }
    const q = new URLSearchParams({
      client_id: box.clientId,
      redirect_uri: redirect,
      response_type: 'code',
      state,
      scope: scopes.join(' '),
      code_challenge: digest(verifier),
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
      login_hint: box.sender,
    })
    return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + q }
  }
  if (action === 'disconnect') return mail.call(actor, { kind: 'unlink', from: box.sender })
  const attempt = session[key]
  delete session[key]
  check(
    attempt &&
      attempt.state === input.state &&
      attempt.until > Date.now() &&
      attempt.sender === box.sender &&
      attempt.clientId === box.clientId &&
      typeof input.code === 'string' &&
      input.code.length >= 8 &&
      input.code.length <= 2048,
    calendar ? 'Reconnect from Calendar in this browser.' : 'Reconnect from Partners in this browser.',
    403,
  )
  return mail.call(actor, { kind: 'link', from: box.sender, code: input.code, verifier: attempt.verifier })
}
