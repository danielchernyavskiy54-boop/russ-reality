// Runs only in the optional connector. No access to MLS, lead, or office credentials.
import { randomUUID } from 'node:crypto'
import {
  propertyKey,
  streetLine,
  traceLimit,
  traceCents,
  traceCredits,
  validAddress,
} from '../src/desk/tracing.ts'

export class TraceError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
const requireThat = (condition, message = 'Check the batch and confirm its price.', status = 400) => {
  if (!condition) throw new TraceError(message, status)
}
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function validateTrace(input) {
  requireThat(input && typeof input === 'object' && !Array.isArray(input))
  const { kind, id, rows, authorized, cents } = input
  const fields = Object.keys(input).sort().join()
  if (kind === 'list' && fields === 'kind') return
  requireThat(typeof id === 'string' && idPattern.test(id))
  if (kind === 'check' && fields === 'id,kind') return
  requireThat(kind === 'submit' && fields === 'authorized,cents,id,kind,rows' && authorized === true)
  requireThat(
    Array.isArray(rows) && rows.length >= 2 && rows.length <= traceLimit && rows.every(validAddress),
  )
  requireThat(rows.length * traceCents === cents && new Set(rows.map(propertyKey)).size === rows.length)
}

const unavailable = 'Tracerfy could not confirm the request. Check its job history before trying again.'
const vendorErrors = new Map([
  [400, 'Tracerfy rejected this list. Check the addresses.'],
  [401, 'The Tracerfy key needs to be updated on the server.'],
  [402, 'There are not enough Tracerfy credits for this batch.'],
  [403, 'This Tracerfy account cannot access that request.'],
  [404, 'The Tracerfy job is unavailable. Check the account.'],
  [429, 'Tracerfy is busy. Wait before checking again.'],
])
async function callProvider(request, token, path, body) {
  const reply = await request('https://tracerfy.com' + path, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    body,
  })
  if (!reply.ok) {
    await reply.body?.cancel()
    if (vendorErrors.has(reply.status))
      throw new TraceError(vendorErrors.get(reply.status), reply.status === 429 ? 429 : 422)
    throw new Error('Unconfirmed response')
  }
  const chunks = []
  let bytes = 0
  for await (const chunk of reply.body) {
    bytes += chunk.length
    if (bytes > 512 * 1024) throw new Error('Unexpected result size')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
function batchForm(rows, tag) {
  const data = new FormData()
  const values = rows.map((r, i) => ({ ...r, label: tag + '-' + i }))
  for (const field of ['address', 'city', 'state', 'zip', 'label']) data.set(field + '_column', field)
  data.set('trace_type', 'advanced')
  data.set('json_data', JSON.stringify(values))
  return data
}
const plain = (s) =>
  typeof s === 'string'
    ? s
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
        .trim()
        .slice(0, 140)
    : ''
// Never assign results by array position. The queue leaves out every miss.
function matches(job, rows, response) {
  requireThat(
    Array.isArray(response) && response.length <= rows.length,
    'Unexpected response. Verify this job with Tracerfy.',
    502,
  )
  const byRow = new Map()
  let unmatched = false
  for (const item of response) {
    const index = rows.findIndex((r, i) => item?.label === job.tag + '-' + i)
    const observed = { address: plain(item?.address), city: plain(item?.city), state: plain(item?.state) }
    if (index < 0 || byRow.has(index) || propertyKey(rows[index]) !== propertyKey(observed)) {
      unmatched = true
      if (index >= 0) byRow.set(index, null)
    } else byRow.set(index, item)
  }
  return rows.map((r, i) => {
    const site = streetLine(r),
      item = byRow.get(i)
    if (!item)
      return {
        site,
        result: unmatched || response.length * traceCredits !== job.credits ? 'unconfirmed' : 'missing',
      }
    const name = [plain(item.first_name), plain(item.last_name)].filter(Boolean).join(' ')
    const mailing = [plain(item.mail_address), plain(item.mail_city), plain(item.mail_state)]
      .filter(Boolean)
      .join(', ')
    const phone =
      [item.primary_phone, item.mobile_1, item.landline_1]
        .map(plain)
        .find((s) => /^\+?[\d ()-]{10,22}$/.test(s)) || ''
    const email =
      [item.email_1, item.email_2].map(plain).find((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) || ''
    return { site, result: 'match', name, mailing, phone, email }
  })
}
const day = 86400000
const unknown = 'Submission unconfirmed. Check Tracerfy before resubmitting. Scout will not retry.'
export function traceService(db, token, request = fetch, clock = Date.now) {
  requireThat(typeof token === 'string' && /^[!-~]{1,1024}$/.test(token), 'Check the server credential.')
  // The durable receipt is reserved before a paid POST. No partial responses,
  // provider download links, keys, or matched contact details go in this ledger.
  db.exec(
    'PRAGMA busy_timeout=4000; PRAGMA secure_delete=ON; PRAGMA trusted_schema=OFF;' +
      'CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY,actor TEXT,created INTEGER,addresses TEXT,tag TEXT,queue TEXT,status TEXT,credits INTEGER) STRICT;' +
      'CREATE TABLE IF NOT EXISTS throttle(kind TEXT PRIMARY KEY,until INTEGER) STRICT;',
  )
  const provider = (path, body) => callProvider(request, token, path, body)
  const readAfter = () => db.prepare("SELECT until FROM throttle WHERE kind='read'").get()?.until || 0
  const hold = (kind) => {
    const now = clock()
    const until = db.prepare('SELECT until FROM throttle WHERE kind=?').get(kind)?.until || 0
    requireThat(
      until <= now,
      'Wait ' + Math.ceil((until - now) / 1000) + ' seconds before the next Tracerfy request.',
      429,
    )
    db.prepare('INSERT OR REPLACE INTO throttle VALUES(?,?)').run(kind, now + 31000)
  }
  let busy = false
  return async (actor, input) => {
    validateTrace(input)
    requireThat(actor === 'Russ' || actor === 'Danny', 'Sign in to the office.', 403)
    const { kind, id, rows } = input
    const now = clock()
    const report = (extra = {}) => ({
      connected: true,
      nextCheck: readAfter(),
      jobs: db
        .prepare(
          'SELECT id,created,queue,status,credits,json_array_length(addresses) AS count FROM batches WHERE actor=? ORDER BY created DESC LIMIT 50',
        )
        .all(actor),
      ...extra,
    })
    db.prepare('DELETE FROM batches WHERE created<?').run(now - 30 * day)
    if (kind === 'list') return report()
    requireThat(!busy, 'Another Tracerfy request is in progress.', 409)
    busy = true
    try {
      const job = db.prepare('SELECT * FROM batches WHERE id=? AND actor=?').get(id, actor)
      if (kind === 'submit') {
        if (job) {
          requireThat(
            job.addresses === JSON.stringify(rows),
            'This batch reference has already been used.',
            409,
          )
          return report({ selected: id })
        }
        const pending = db.prepare('SELECT addresses FROM batches WHERE created>?').all(now - day)
        const recent = new Set(pending.flatMap((p) => JSON.parse(p.addresses).map(propertyKey)))
        const repeated = rows.findIndex((row) => recent.has(propertyKey(row)))
        requireThat(
          repeated === -1,
          'Address ' +
            (repeated + 1) +
            ' was already submitted in the last 24 hours. Remove it or check the earlier batch.',
          409,
        )
        hold('write')
        hold('read')
        // Fail closed if we cannot check the account before a charge. No cards or top-ups.
        const account = await provider('/v2/api/analytics/usage/')
        const rate = account?.usage?.find((x) => x.service_key === 'trace.advanced')?.rate
        requireThat(
          rate === traceCredits,
          'Could not verify the two-credit rate. Review Tracerfy pricing before using Scout.',
          409,
        )
        requireThat(
          account?.balance?.auto_topup?.enabled === false,
          'Check the Tracerfy account and turn off automatic top-ups before submitting.',
          409,
        )
        requireThat(
          Number.isFinite(account?.balance?.credits) && account.balance.credits >= rows.length * traceCredits,
          'There are not enough prepaid credits for this batch.',
          409,
        )
        const tag = randomUUID()
        const form = batchForm(rows, tag)
        db.prepare("INSERT INTO batches VALUES(?,?,?,?,?,NULL,'uncertain',NULL)").run(
          id,
          actor,
          now,
          JSON.stringify(rows),
          tag,
        )
        let receipt
        try {
          receipt = await provider('/v1/api/trace/', form)
        } catch (e) {
          if (e instanceof TraceError) {
            db.prepare('DELETE FROM batches WHERE id=?').run(id)
            throw e
          }
          return report({ selected: id, warning: unknown })
        }
        const queue = String(receipt?.queue_id || '')
        const ok =
          /^[1-9]\d{0,18}$/.test(queue) &&
          (typeof receipt.queue_id === 'string' || Number.isSafeInteger(receipt.queue_id)) &&
          receipt.trace_type === 'advanced' &&
          receipt.credits_per_lead === traceCredits &&
          receipt.rows_uploaded === rows.length
        if (!ok) return report({ selected: id, warning: unknown })
        db.prepare("UPDATE batches SET queue=?,status='queued' WHERE id=?").run(queue, id)
        return report({ selected: id })
      }
      requireThat(job, 'Batch unavailable.', 404)
      if (job.status === 'uncertain') return report({ selected: id, warning: unknown })
      const addresses = JSON.parse(job.addresses)
      if (job.status === 'empty') return report({ selected: id })
      hold('read')
      if (job.status === 'queued') {
        const queues = await provider('/v1/api/queues/')
        const meta = Array.isArray(queues) && queues.find((q) => String(q.id) === job.queue)
        requireThat(
          meta && meta.trace_type === 'advanced' && meta.credits_per_lead === traceCredits,
          'Check this job directly in Tracerfy. It is not in the latest matching batches.',
          409,
        )
        if (meta.pending === true) return report({ selected: id })
        const cost = meta.credits_deducted
        requireThat(
          meta.pending === false &&
            meta.rows_uploaded === addresses.length &&
            Number.isSafeInteger(cost) &&
            cost >= 0 &&
            cost % traceCredits === 0 &&
            cost <= addresses.length * traceCredits,
          'Review the Tracerfy receipt for this job.',
          409,
        )
        db.prepare('UPDATE batches SET status=?,credits=? WHERE id=?').run(cost ? 'ready' : 'empty', cost, id)
        return report({ selected: id })
      }
      const values = await provider('/v1/api/queue/' + job.queue)
      return report({ selected: id, results: matches(job, addresses, values) })
    } catch (error) {
      if (error instanceof TraceError) throw error
      throw new TraceError(
        kind === 'submit' ? unavailable : 'Check the job in Tracerfy or try again later.',
        502,
      )
    } finally {
      busy = false
    }
  }
}
