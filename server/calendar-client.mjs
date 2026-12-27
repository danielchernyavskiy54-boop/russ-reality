import { createHash, randomBytes } from 'node:crypto'
import { googleClient, connectGoogle, grantFile } from './google-client.mjs'
import { check, transact } from './store.mjs'
import { dayOf, shiftDay } from '../src/desk/model.ts'
import { centralInstant, googleEvent, scheduleWindow } from '../src/desk/schedule.ts'

export const calendarScopes = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.app.created']
export function calendarClient(dir = './private/calendar') {
  return googleClient(dir, true)
}
function account(actor, box) {
  return grantFile(actor, box.sender, box.clientId)
}

export function calendarStatus(db, client, actor) {
  const box = client.status(actor)
  const history =
    box.connected &&
    db.prepare('SELECT lastSync,lastResult FROM office_calendar_log WHERE account=?').get(account(actor, box))
  return {
    configured: box.configured,
    connected: box.connected,
    email: box.sender,
    lastSync: history?.lastSync || '',
    lastResult: history?.lastResult || '',
  }
}
function snapshot(data, titles) {
  const start = dayOf()
  const through = shiftDay(start, 89)
  const rows = scheduleWindow(data, start, through).filter((x) => !x.done)
  check(
    !rows.some((row) => row.time && !centralInstant(row.day, row.time)),
    'Reschedule events in the missing daylight saving hour.',
    409,
  )
  check(rows.length <= 1500, 'There are too many upcoming events for a single sync.', 409)
  const events = rows.map((row) => ({ key: row.key, day: row.day, event: googleEvent(row, titles) }))
  return { start, through, events }
}
function digest(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex')
}
export function calendarActions(db, client, load) {
  const activeAccounts = new Set()
  return async (session, action, input, active) => {
    const actor = session.actor
    const box = client.status(actor)
    check(!activeAccounts.has(actor), 'A calendar operation is already in progress.', 409)
    if (['connect', 'authorize', 'disconnect'].includes(action)) {
      delete session.calendarReview
      activeAccounts.add(actor)
      try {
        return await connectGoogle(session, client, action, input, calendarScopes, true)
      } finally {
        activeAccounts.delete(actor)
      }
    }
    check(['preview', 'sync'].includes(action), 'Unknown calendar request.', 404)
    check(box.connected && box.configured, 'Connect your work calendar first.', 409)
    check(typeof input.titles === 'boolean')
    const data = snapshot(load(actor), input.titles)
    const scope = account(actor, box)
    if (action === 'preview') {
      const token = randomBytes(24).toString('hex')
      session.calendarReview = {
        scope,
        token,
        titles: input.titles,
        stamp: digest(data),
        until: Date.now() + 300000,
      }
      return { token, count: data.events.length, start: data.start, through: data.through }
    }
    const review = session.calendarReview
    delete session.calendarReview
    check(
      review &&
        active() &&
        review.until > Date.now() &&
        review.scope === scope &&
        review.titles === input.titles &&
        review.token === input.token &&
        review.stamp === digest(data),
      'Your schedule or account changed. Review the sync again.',
      409,
    )
    activeAccounts.add(actor)
    try {
      const result = await client.call(actor, { kind: 'sync', from: box.sender, ...data })
      const finish = new Date().toISOString()
      const message = [
        result.added + ' added',
        result.updated + ' updated',
        result.removed + ' removed',
        result.conflicts ? result.conflicts + ' changed in Google and left alone' : '',
        result.partial ? 'Some events still need syncing. Sync again to continue.' : '',
        review.stamp !== digest(snapshot(load(actor), input.titles))
          ? 'Your office schedule changed during sync. Review again.'
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
      transact(db, () => {
        db.prepare(
          'INSERT OR REPLACE INTO office_calendar_log(account,lastSync,lastResult) VALUES(?,?,?)',
        ).run(scope, finish, message)
        db.prepare('INSERT INTO log(actor,action,at) VALUES(?,?,?)').run(actor, 'Calendar sync', finish)
      })
    } finally {
      activeAccounts.delete(actor)
    }
  }
}
