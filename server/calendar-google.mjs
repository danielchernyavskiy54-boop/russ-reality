// This service is only called on the local Calendar socket, after explicit office actions.
// Google credentials, sync IDs and version tags never enter the browser or the shared CRM.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { check } from './store.mjs'
import { grantFile, redirect } from './google-client.mjs'
import { privateVault, relayServer, accessToken, parsed } from './google-relay.mjs'
import { calendarScopes } from './calendar-client.mjs'
import { central, shiftDay } from '../src/desk/model.ts'
import { validDay } from '../src/desk/schedule.ts'

const base = 'https://www.googleapis.com/calendar/v3/calendars'
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function calendarStore(dir) {
  const path = (actor, box) => join(dir, grantFile(actor, box.sender, box.clientId) + '.calendar.json')
  return {
    load(actor, box) {
      try {
        return JSON.parse(readFileSync(path(actor, box), 'utf8'))
      } catch (e) {
        if (e.code === 'ENOENT') return null
        throw e
      }
    },
    save(actor, box, state) {
      const tmp = join(dir, randomUUID() + '.tmp')
      writeFileSync(tmp, JSON.stringify(state), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, path(actor, box))
    },
  }
}

function payload(event) {
  const { summary, description, start, end, reminders, transparency } = event
  check(
    typeof summary === 'string' &&
      summary.length <= 210 &&
      typeof description === 'string' &&
      /^Open the private schedule\nhttps:\/\/russrealty417\.com\/admin\?tab=calendar&day=\d{4}-\d\d-\d\d$/.test(
        description,
      ),
  )
  check(['opaque', 'transparent'].includes(transparency))
  check(
    reminders?.useDefault === false && Array.isArray(reminders.overrides) && reminders.overrides.length <= 1,
  )
  const overrides = reminders.overrides.map(({ minutes, method }) => {
    check(method === 'popup' && Number.isInteger(minutes) && minutes >= 0 && minutes <= 40320)
    return { method, minutes }
  })
  const stamp = (v) => {
    if (validDay(v.date)) return { date: v.date }
    check(typeof v.dateTime === 'string' && Number.isFinite(Date.parse(v.dateTime)) && v.timeZone === central)
    return { dateTime: v.dateTime, timeZone: central }
  }
  return {
    summary,
    description,
    start: stamp(start),
    end: stamp(end),
    transparency,
    reminders: { useDefault: false, overrides },
    visibility: 'private',
  }
}

export function googleCalendarService({ credentials, vault, storage, request = fetch }) {
  const access = accessToken(credentials, request)
  const busy = new Set()
  async function run(actor, box, input) {
    check(
      box.configured && box.sender === input.from && credentials.client_id === box.clientId,
      'Check your Google account.',
      403,
    )
    if (input.kind === 'unlink') {
      vault.remove(actor, box)
      return { ok: true }
    }
    const linking = input.kind === 'link'
    check(linking || (input.kind === 'sync' && box.connected), 'Connect Calendar.', 409)
    const tokens = await access(
      linking
        ? {
            grant_type: 'authorization_code',
            code: input.code,
            code_verifier: input.verifier,
            redirect_uri: redirect,
          }
        : { grant_type: 'refresh_token', refresh_token: vault.load(actor, box) },
    )
    const headers = { Authorization: 'Bearer ' + tokens.access_token }
    if (linking) {
      const scopes = tokens.scope?.split(' ') || []
      check(
        tokens.refresh_token &&
          scopes.includes(calendarScopes[2]) &&
          scopes.includes('openid') &&
          (scopes.includes('email') || scopes.includes('https://www.googleapis.com/auth/userinfo.email')),
        'Approve work calendar access.',
        409,
      )
      const profile = await parsed(
        await request('https://openidconnect.googleapis.com/v1/userinfo', {
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(7000),
        }),
        32768,
      )
      check(
        profile.email_verified === true && profile.email?.toLowerCase() === box.sender,
        'Use the assigned Google account.',
        403,
      )
      vault.store(actor, box, tokens.refresh_token)
      return { ok: true }
    }
    const { start, through, events } = input
    check(
      validDay(start) && through === shiftDay(start, 89) && Array.isArray(events) && events.length <= 1500,
    )
    const desired = new Map()
    for (const item of events) {
      check(
        /^(?:entry|task|closing|partner|site)-\d+(?:-\d{4}-\d\d-\d\d)?$/.test(item.key) &&
          validDay(item.day) &&
          start <= item.day &&
          item.day <= through,
      )
      const body = payload(item.event)
      desired.set(hash(item.key), { day: item.day, body, stamp: hash(body) })
    }
    check(desired.size === events.length)
    const api = async (url, method = 'GET', body, etag) => {
      const response = await request(url, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          ...headers,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(etag ? { 'If-Match': etag } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      check(response.status !== 401, 'Reconnect Calendar.', 409)
      return response
    }
    const result = { added: 0, updated: 0, removed: 0, conflicts: 0, partial: false }
    const state = storage.load(actor, box) || { calendar: '', records: {} }
    const save = () => storage.save(actor, box, state)
    if (!state.calendar) {
      if (!desired.size) return result
      check(!state.pending, 'Confirm the previous calendar creation first.', 409)
      state.pending = true
      save()
      const created = await api(base, 'POST', {
        summary: 'Russ Realty · Office',
        timeZone: central,
        description: 'Office schedule. Manage appointments in the Russ Realty dashboard.',
      })
      if (!created.ok && created.status < 500) {
        state.pending = false
        save()
      }
      const { id } = await parsed(created, 16384)
      check(typeof id === 'string' && id.endsWith('@group.calendar.google.com'))
      state.calendar = id
      state.pending = false
      save()
    }
    check(
      typeof state.calendar === 'string' &&
        state.calendar.endsWith('@group.calendar.google.com') &&
        state.records,
    )
    const url = base + '/' + encodeURIComponent(state.calendar) + '/events'
    const until = Date.now() + 27000
    let writes = 0
    // Only touch entries created here, in this specific work calendar. A different ETag
    // leaves even our own copy untouched if someone changed it or added guests in Google.
    for (const key of new Set([...desired.keys(), ...Object.keys(state.records)])) {
      const wanted = desired.get(key)
      let record = state.records[key]
      if (!wanted && record.day < start) {
        delete state.records[key]
        continue
      }
      if (wanted && record?.stamp === wanted.stamp && record.etag) continue
      if (Date.now() >= until || writes >= 55) {
        result.partial = true
        break
      }
      if (!record) {
        record = { id: randomBytes(16).toString('hex'), day: wanted.day, stamp: wanted.stamp, etag: '' }
        state.records[key] = record
        // Keep this ID even if the network drops immediately after Google accepts the insert.
        save()
      }
      check(/^[a-f0-9]{32}$/.test(record.id))
      const resource = url + '/' + record.id
      let response
      if (!record.etag && (!wanted || record.stamp !== wanted.stamp)) {
        const prior = await api(resource)
        if (prior.status === 404 || prior.status === 410) {
          delete state.records[key]
          save()
          result.partial = !!wanted || result.partial
          continue
        }
        const metadata = await parsed(prior)
        if (
          metadata.extendedProperties?.private?.rrStamp !== record.stamp ||
          metadata.attendees?.length ||
          !metadata.etag
        ) {
          result.conflicts++
          continue
        }
        record.etag = metadata.etag
        save()
      }
      if (!wanted) {
        check(!!record.etag)
        writes++
        response = await api(resource + '?sendUpdates=none', 'DELETE', undefined, record.etag)
        if (response.status === 412) {
          result.conflicts++
          continue
        }
        if (!response.ok && ![404, 410].includes(response.status)) {
          result.partial = true
          break
        }
        delete state.records[key]
        save()
        result.removed++
        continue
      }
      const creation = !record.etag
      const body = { ...wanted.body, extendedProperties: { private: { rrStamp: wanted.stamp } } }
      writes++
      response = creation
        ? await api(url + '?sendUpdates=none', 'POST', { ...body, id: record.id })
        : await api(resource + '?sendUpdates=none', 'PATCH', body, record.etag)
      if (creation && response.status === 409) response = await api(resource)
      if ([404, 410, 412].includes(response.status)) {
        result.conflicts++
        continue
      }
      if (!response.ok) {
        result.partial = true
        break
      }
      const receipt = await parsed(response)
      if (
        receipt.id !== record.id ||
        !receipt.etag ||
        receipt.status === 'cancelled' ||
        receipt.attendees?.length ||
        receipt.extendedProperties?.private?.rrStamp !== wanted.stamp
      ) {
        result.conflicts++
        continue
      }
      state.records[key] = { id: record.id, day: wanted.day, stamp: wanted.stamp, etag: receipt.etag }
      save()
      if (creation) result.added++
      else result.updated++
    }
    save()
    return result
  }
  return async (actor, box, input) => {
    check(!busy.has(actor), 'Sync in progress.', 409)
    busy.add(actor)
    try {
      return await run(actor, box, input)
    } finally {
      busy.delete(actor)
    }
  }
}
if (import.meta.main) {
  process.umask(0o077)
  const dir = process.cwd()
  const credentials = JSON.parse(readFileSync(join(process.env.CREDENTIALS_DIRECTORY, 'google'), 'utf8')).web
  relayServer(
    dir,
    googleCalendarService({ credentials, vault: privateVault(dir), storage: calendarStore(dir) }),
    '/calendar',
  ).listen({ fd: 3 })
}
