import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import { check, Problem, transact, recordActivity } from './store.mjs'

const minutes = 60000
const challengeLifetime = 2 * minutes
const recentLogin = 5 * minutes
const setupLifetime = 10 * minutes
const codeLifetime = 7 * 24 * 60 * minutes
const digest = (s) => createHash('sha256').update(s).digest()
const maxKeys = 5
const invalid = 'We could not verify that passkey. Try signing in again.'
const expired = 'This request has expired. Please start again.'
const freshLogin = 'For security, sign out and sign back in to make this change.'
const secret = () => randomBytes(32).toString('base64url')
const algorithms = [-7, -257, -8] // ES256, RS256, EdDSA

export function readCookie(req, name) {
  return req.headers.cookie?.match(new RegExp('(?:^|;\\s*)__Host-russ' + name + '=([\\w-]{43})(?:;|$)'))?.[1]
}
export function setCookie(res, name, value, lifetime = 0) {
  res.appendHeader(
    'Set-Cookie',
    '__Host-russ' +
      name +
      '=' +
      value +
      '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
      Math.floor(lifetime / 1000),
  )
}

async function verified(attempt) {
  try {
    const result = await attempt()
    if (result.verified) return result
  } catch {
    // Parser and signature errors must not disclose credentials or internal details.
  }
  throw new Problem(401, invalid)
}

export function passkeyService(db, origin, codes, sessions, allow) {
  const accounts = new Map(Object.entries(codes).map(([actor, code]) => [actor, digest(code)]))
  const rpID = new URL(origin).hostname
  const challenges = new Map()
  // Opaque, persistent user handles are separate from staff names and credential IDs.
  db.exec(`
    CREATE TABLE IF NOT EXISTS office_accounts(
      actor TEXT PRIMARY KEY, handle BLOB UNIQUE NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS office_keys(
      number INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL REFERENCES office_accounts(actor) ON DELETE CASCADE,
      id TEXT UNIQUE NOT NULL, publicKey BLOB NOT NULL, counter INTEGER NOT NULL,
      created TEXT NOT NULL, lastUsed TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS office_setup(
      actor TEXT PRIMARY KEY REFERENCES office_accounts(actor) ON DELETE CASCADE,
      digest BLOB UNIQUE NOT NULL, expires INTEGER NOT NULL, claimed INTEGER NOT NULL DEFAULT 0) STRICT;
  `)
  const enrolled = (actor) => !!db.prepare('SELECT 1 FROM office_keys WHERE actor=?').get(actor)
  for (const [actor, hash] of accounts) {
    db.prepare('INSERT OR IGNORE INTO office_accounts VALUES (?,?)').run(actor, randomBytes(32))
    // Never extend a code or reopen a claimed setup on restart.
    if (!enrolled(actor))
      db.prepare('INSERT OR IGNORE INTO office_setup(actor,digest,expires) VALUES (?,?,?)').run(
        actor,
        hash,
        Date.now() + codeLifetime,
      )
  }
  const handle = (actor) => db.prepare('SELECT handle FROM office_accounts WHERE actor=?').get(actor).handle
  const active = (token) => {
    const session = sessions.get(token)
    return session?.until > Date.now() ? session : undefined
  }
  function fresh(token) {
    const session = active(token)
    check(session, 'Session expired. Please sign in again.', 401)
    check(Date.now() < session.since + recentLogin, freshLogin, 403)
    return session
  }
  function view(session) {
    const keys = db
      .prepare('SELECT number,created,lastUsed FROM office_keys WHERE actor=? ORDER BY number')
      .all(session.actor)
      .map((key) => ({ ...key, current: key.number === session.keyNumber }))
    return { keys, canAdd: keys.length < maxKeys }
  }

  // One conditional write replaces the code with a browser-bound setup secret.
  // Only a verified passkey assertion can create an office session.
  function redeem(code, res) {
    const hash = digest(code)
    const actor = [...accounts].find(([, stored]) => timingSafeEqual(hash, stored))?.[0]
    const unavailable = 'Invalid, expired or already used code. Sign in if you already set up this device.'
    check(actor, unavailable, 401)
    const token = secret()
    const now = Date.now()
    const until = now + setupLifetime
    transact(db, () => {
      const result = db
        .prepare(
          `
        UPDATE office_setup SET digest=?, claimed=1, expires=?
        WHERE actor=? AND digest=? AND claimed=0 AND expires>?
          AND NOT EXISTS (SELECT 1 FROM office_keys WHERE actor=office_setup.actor)
      `,
        )
        .run(digest(token), until, actor, hash, now)
      check(result.changes === 1, unavailable, 401)
      recordActivity(db, actor, 'Used a one-time setup code')
    })
    setCookie(res, '', token, setupLifetime)
    return { actor, until }
  }
  function setup(token) {
    if (!token) return
    const row = db
      .prepare('SELECT actor,expires AS until FROM office_setup WHERE digest=? AND claimed=1 AND expires>?')
      .get(digest(token), Date.now())
    if (row && accounts.has(row.actor) && !enrolled(row.actor)) return row
  }
  function cancelSetup(token) {
    if (token) db.prepare('UPDATE office_setup SET expires=0 WHERE digest=? AND claimed=1').run(digest(token))
  }
  function registrationOwner(token) {
    const pending = setup(token)
    if (pending) return pending.actor
    check(active(token), 'Setup or sign-in expired. Sign in or request a new access code.', 401)
    return fresh(token).actor
  }
  async function ceremony(action, req, res, token, input, ip) {
    for (const [key, item] of challenges) if (item.until <= Date.now()) challenges.delete(key)
    const browser = readCookie(req, '-challenge')
    const register = action === 'register' || action === 'register-options'
    const options = action === 'register-options' || action === 'login-options'
    check(register || options || action === 'login', 'Missing route.', 404)
    const group = options ? 'begin:' : 'finish:'
    allow(group + ip, 12)
    allow(group + 'global', 100)
    if (options) {
      let owner
      let params
      if (register) {
        owner = registrationOwner(token)
        const existing = db.prepare('SELECT id FROM office_keys WHERE actor=?').all(owner)
        check(existing.length < maxKeys, 'Remove an unused passkey first.', 409)
        params = await generateRegistrationOptions({
          rpName: 'Russ Realty Group',
          rpID,
          userName: owner,
          userDisplayName: owner,
          userID: handle(owner),
          timeout: challengeLifetime,
          attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          supportedAlgorithmIDs: algorithms,
          excludeCredentials: existing,
        })
      } else {
        params = await generateAuthenticationOptions({
          rpID,
          timeout: challengeLifetime,
          userVerification: 'required',
          allowCredentials: [],
        })
      }
      const id = secret()
      challenges.delete(browser)
      challenges.set(id, {
        owner,
        binding: register ? token : undefined,
        challenge: params.challenge,
        until: Date.now() + challengeLifetime,
      })
      setCookie(res, '-challenge', id, challengeLifetime)
      return params
    }
    const entry = challenges.get(browser)
    // Consume before awaiting verification, including for invalid responses.
    challenges.delete(browser)
    setCookie(res, '-challenge', '')
    check(entry && !!entry.owner === register, expired, 410)
    const expected = {
      response: input,
      expectedChallenge: entry.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    }
    check(typeof input.id === 'string' && /^[A-Za-z0-9_-]{1,1400}$/.test(input.id), invalid, 401)
    if (register) {
      const actor = entry.owner
      const ownerIsCurrent = () =>
        check(
          entry.binding === token && registrationOwner(token) === actor && entry.until > Date.now(),
          expired,
          410,
        )
      ownerIsCurrent()
      const { registrationInfo } = await verified(() =>
        verifyRegistrationResponse({
          ...expected,
          supportedAlgorithmIDs: algorithms,
        }),
      )
      ownerIsCurrent()
      const key = registrationInfo.credential
      check(key.id === input.id && registrationInfo.userVerified, invalid, 401)
      transact(db, () => {
        check(
          db.prepare('SELECT COUNT(*) AS n FROM office_keys WHERE actor=?').get(actor).n < maxKeys,
          'Remove an unused passkey first.',
          409,
        )
        const inserted = db
          .prepare('INSERT OR IGNORE INTO office_keys(actor,id,publicKey,counter,created) VALUES(?,?,?,?,?)')
          .run(actor, key.id, key.publicKey, key.counter, new Date().toISOString())
        check(inserted.changes === 1, 'That passkey is already in use.', 409)
        db.prepare('DELETE FROM office_setup WHERE actor=?').run(actor)
        recordActivity(db, actor, 'Added a passkey')
      })
      if (!active(token)) setCookie(res, '', '')
      // Creating a credential never grants an office session. Require a signed assertion.
      return { ok: true, signedIn: !!active(token) }
    }
    const key = db.prepare('SELECT * FROM office_keys WHERE id=?').get(input.id)
    check(
      key &&
        accounts.has(key.actor) &&
        input.response?.userHandle === Buffer.from(handle(key.actor)).toString('base64url'),
      invalid,
      401,
    )
    const { authenticationInfo } = await verified(() =>
      verifyAuthenticationResponse({
        ...expected,
        credential: { id: key.id, publicKey: key.publicKey, counter: key.counter },
      }),
    )
    check(authenticationInfo.userVerified && entry.until > Date.now(), invalid, 401)
    // A concurrent revocation or counter advance must also invalidate the in-flight request.
    const changed = db
      .prepare('UPDATE office_keys SET counter=?, lastUsed=? WHERE number=? AND counter=?')
      .run(authenticationInfo.newCounter, new Date().toISOString(), key.number, key.counter)
    check(changed.changes === 1, invalid, 401)
    return { actor: key.actor, keyNumber: key.number }
  }
  function remove(token, input) {
    const session = fresh(token)
    check(
      session.keyNumber && Number.isSafeInteger(input.number) && session.keyNumber !== input.number,
      'Use another passkey to remove this one.',
      403,
    )
    transact(db, () => {
      const result = db
        .prepare('DELETE FROM office_keys WHERE actor=? AND number=?')
        .run(session.actor, input.number)
      check(result.changes === 1 && enrolled(session.actor), 'Passkey unavailable.', 404)
      recordActivity(db, session.actor, 'Removed a passkey')
    })
    for (const [id, s] of sessions) if (s.keyNumber === input.number) sessions.delete(id)
    return { ok: true }
  }
  return { setup, redeem, cancelSetup, view, ceremony, remove }
}
