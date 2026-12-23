import { lstatSync } from 'node:fs'
import { request } from 'node:http'
import { streetKey } from '../src/desk/tracing.ts'
import { check, Problem } from './store.mjs'
import { TraceError, validateTrace } from './tracerfy.mjs'

// The office process has no internet sockets. Only the owner-only connector can
// talk to the provider. Never use public listing data or saved lead details.
export function traceClient(socketPath = './private/scout-trace.sock') {
  const available = () => {
    const socket = lstatSync(socketPath, { throwIfNoEntry: false })
    return !!socket?.isSocket() && socket.uid === process.getuid() && !(socket.mode & 0o077)
  }
  function run(actor, input) {
    return new Promise((resolve, reject) => {
      function offline() {
        reject(
          new Problem(
            503,
            input.kind === 'submit'
              ? 'Submission unconfirmed. Check recent batches and Tracerfy before retrying.'
              : 'The Tracerfy connector is offline.',
          ),
        )
      }
      const body = JSON.stringify({ actor, input })
      const req = request(
        {
          socketPath,
          path: '/trace',
          method: 'POST',
          agent: false,
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
          signal: AbortSignal.timeout(27000),
        },
        (res) => {
          let data = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            data += chunk
            if (data.length > 64000) res.destroy(new Error('Oversized trace response'))
          })
          res.on('error', offline)
          res.on('end', () => {
            try {
              const view = JSON.parse(data)
              if (res.statusCode === 200 && view?.connected === true && Array.isArray(view.jobs))
                return resolve(view)
              if (
                [400, 403, 404, 409, 422, 429, 502].includes(res.statusCode) &&
                typeof view.error === 'string'
              )
                return reject(new Problem(res.statusCode, view.error))
            } catch {}
            offline()
          })
        },
      )
      req.on('error', offline)
      req.end(body)
    })
  }
  return { available, run }
}

export async function officeTrace(db, connector, actor, input) {
  try {
    validateTrace(input)
  } catch (e) {
    if (e instanceof TraceError) throw new Problem(e.status, e.message)
    throw e
  }
  if (!connector.available()) {
    if (input.kind === 'list') return { connected: false, jobs: [] }
    throw new Problem(503, 'Connect Tracerfy on the office server before running a batch.')
  }
  if (input.kind === 'submit') {
    const held = db
      .prepare(
        "SELECT title FROM scout_sites s JOIN scout_research r ON s.id=r.site WHERE json_extract(r.details,'$.doNotContact')=1",
      )
      .all()
    const flagged = input.rows.findIndex((row) =>
      held.some((s) => {
        const title = streetKey(s.title.split(',')[0])
        const street = streetKey(row.address)
        return title === street || title.startsWith(street + ' ')
      }),
    )
    check(
      flagged < 0,
      'Address ' + (flagged + 1) + ' matches a saved Do not contact site. Remove it before continuing.',
      409,
    )
  }
  return connector.run(actor, input)
}
