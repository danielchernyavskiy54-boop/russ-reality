import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { generateVAPIDKeys, sendNotification } from 'web-push'
import { clients, validPush } from './clients.mjs'
import { transact } from './store.mjs'
import { base } from '../src/data.ts'

// Delivery is deliberately separate from the private, socket-only WebAuthn server.
// No customer fields, financial figures, or credentials in notification content or logs.
const day = 86400000
const subject = 'New inquiry for Russ Realty Group'
const message = 'Open the office to review your new message.'
function deviceKeys() {
  try {
    writeFileSync('private/office-push.json', JSON.stringify(generateVAPIDKeys()), {
      flag: 'wx',
      mode: 0o600,
    })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  return JSON.parse(readFileSync('private/office-push.json', 'utf8'))
}
export function transport(env, keys, request = fetch, push = sendNotification) {
  const { CF_EMAIL_ACCOUNT: account, CF_EMAIL_TOKEN: token } = env
  const dest = { Russ: env.RUSS_ALERT_EMAIL || 'russ@yourpropertyagency.com', Danny: env.DANNY_ALERT_EMAIL }
  const ready = (actor) =>
    !!token &&
    /^[a-f0-9]{32}$/i.test(account || '') &&
    /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(dest[actor] || '')
  return {
    ready,
    publicKey: keys.publicKey,
    async send(job) {
      if (job.channel === 'push') {
        if (!validPush(job.endpoint)) return 'gone'
        try {
          await push(
            { endpoint: job.endpoint, keys: { auth: job.auth, p256dh: job.p256dh } },
            JSON.stringify({ message }),
            {
              vapidDetails: { subject: 'mailto:russ@yourpropertyagency.com', ...keys },
              TTL: 3600,
              timeout: 10000,
              urgency: 'high',
            },
          )
          return 'accepted'
        } catch (error) {
          if ([404, 410].includes(error.statusCode)) return 'gone'
          if ([400, 401, 403, 413].includes(error.statusCode)) return 'failed'
          return 'retry'
        }
      }
      if (!ready(job.actor)) return 'unconfigured'
      const to = dest[job.actor]
      const response = await request(
        'https://api.cloudflare.com/client/v4/accounts/' + account + '/email/sending/send',
        {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(12000),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'office@alerts.russrealty417.com',
            to,
            subject,
            text: message + '\n\n' + base + '/admin',
          }),
        },
      )
      if (response.status === 429 || response.status >= 500) return 'retry'
      if (!response.ok) return 'failed'
      const { success, result } = await response.json()
      return success && (result?.delivered?.includes(to) || result?.queued?.includes(to))
        ? 'accepted'
        : 'failed'
    },
  }
}
export function heartbeat(db, service, now = Date.now()) {
  db.prepare('INSERT OR REPLACE INTO delivery VALUES(1,?,?,?,?)').run(
    now,
    service.publicKey,
    +service.ready('Russ'),
    +service.ready('Danny'),
  )
  db.prepare("DELETE FROM outbox WHERE updated<? AND state NOT IN ('waiting','sending')").run(now - 7 * day)
  db.prepare('DELETE FROM media WHERE at<? AND id NOT IN (SELECT photo FROM stories)').run(now - day)
}
export async function work(db, service, now = Date.now()) {
  const job = transact(db, () => {
    db.prepare("UPDATE outbox SET state='waiting',next=? WHERE state='sending' AND updated<?").run(
      now,
      now - 120000,
    )
    const next = db
      .prepare(
        "SELECT o.id,o.channel,o.actor,o.attempts,o.device,s.endpoint,s.auth,s.p256dh,r.created FROM outbox o LEFT JOIN subscriptions s ON s.id=o.device JOIN receipts r ON r.id=o.receipt WHERE o.state='waiting' AND o.next<=? ORDER BY o.next,o.id LIMIT 1",
      )
      .get(now)
    if (next)
      db.prepare("UPDATE outbox SET state='sending',updated=?,attempts=attempts+1 WHERE id=?").run(
        now,
        next.id,
      )
    return next
  })
  if (!job) return false
  let state = 'failed'
  if (Date.parse(job.created) > now - day) {
    try {
      state = await service.send(job)
    } catch {
      state = 'retry'
    }
  }
  if (state === 'retry') state = job.attempts >= 5 ? 'failed' : 'waiting'
  transact(db, () => {
    if (state === 'gone') db.prepare('DELETE FROM subscriptions WHERE id=?').run(job.device)
    else
      db.prepare('UPDATE outbox SET state=?,updated=?,next=? WHERE id=?').run(
        state,
        now,
        now + Math.min(3600000, 30000 * 4 ** job.attempts),
        job.id,
      )
    if (state === 'gone' || state === 'failed')
      db.prepare("INSERT INTO log(actor,action,at) VALUES(?,'Alert unavailable',?)").run(
        job.actor,
        new Date(now).toISOString(),
      )
  })
  return true
}
if (import.meta.main) {
  process.umask(0o077)
  const db = clients('private/clients.sqlite')
  const service = transport(process.env, deviceKeys())
  let last = 0
  for (;;) {
    if (Date.now() - last > 30000) {
      heartbeat(db, service)
      last = Date.now()
    }
    if (!(await work(db, service))) await delay(5000)
  }
}
