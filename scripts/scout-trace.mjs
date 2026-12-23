import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { traceService, TraceError } from '../server/tracerfy.mjs'

// Private socket only. Do not log request bodies, matched contacts, or vendor errors.
export function connectorServer(run) {
  return createServer({ maxHeaderSize: 4096, requestTimeout: 5500 }, async (req, res) => {
    const send = (code, result) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(result))
    }
    try {
      if (req.method !== 'POST' || req.url !== '/trace' || req.headers['content-type'] !== 'application/json')
        return send(400, { error: 'Invalid request.' })
      let bytes = 0
      const chunks = []
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > 9216) return send(400, { error: 'Use a smaller batch.' })
        chunks.push(chunk)
      }
      const { actor, input } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      send(200, await run(actor, input))
    } catch (error) {
      if (error instanceof TraceError) send(error.status, { error: error.message })
      else send(502, { error: 'Could not confirm this request. Check recent jobs before trying again.' })
    }
  })
}
if (import.meta.main) {
  process.umask(0o077)
  if (
    process.env.LISTEN_PID !== String(process.pid) ||
    process.env.LISTEN_FDS !== '1' ||
    !process.env.CREDENTIALS_DIRECTORY
  )
    throw new Error('Start with the private socket unit.')
  const token = readFileSync(process.env.CREDENTIALS_DIRECTORY + '/tracerfy', 'utf8').trim()
  const db = new DatabaseSync('batches.sqlite')
  const server = connectorServer(traceService(db, token))
  server.listen({ fd: 3 })
}
