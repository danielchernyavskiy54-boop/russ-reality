import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { check, Problem } from './store.mjs'
import { googleSettings, grantFile } from './google-client.mjs'
const tokenUrl = 'https://oauth2.googleapis.com/token'
export async function parsed(response, limit = 4000000) {
  check(response.ok, 'Google request unsuccessful.', 502)
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    check(size <= limit, 'Google response too large.', 502)
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function accessToken(credentials, request) {
  return async function access(params) {
    const response = await request(tokenUrl, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
      body: new URLSearchParams({
        client_id: credentials.client_id,
        client_secret: credentials.client_secret,
        ...params,
      }),
    })
    check(response.status !== 400 && response.status !== 401, 'Reconnect Google.', 409)
    const data = await parsed(response, 32768)
    check(typeof data.access_token === 'string' && data.access_token, 'Reconnect Google.', 409)
    return data
  }
}
export function privateVault(dir) {
  const token = (action, file, data) =>
    execFileSync('/usr/bin/systemd-creds', [action, '--user', '--name=' + file, '-', '-'], {
      input: data,
      timeout: 4000,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
  const file = (actor, box) => grantFile(actor, box.sender, box.clientId)
  return {
    store(actor, box, value) {
      const name = file(actor, box)
      const tmp = join(dir, randomUUID() + '.tmp')
      writeFileSync(tmp, token('encrypt', name, value), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, join(dir, name))
    },
    load(actor, box) {
      const name = file(actor, box)
      return token('decrypt', name, readFileSync(join(dir, name))).toString('utf8')
    },
    remove(actor, box) {
      rmSync(join(dir, file(actor, box)), { force: true })
    },
  }
}

export function relayServer(dir, service, endpoint = '/mail') {
  return createServer({ requestTimeout: 8000 }, async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    try {
      check(
        req.method === 'POST' && req.url === endpoint && req.headers['content-type'] === 'application/json',
      )
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length <= (endpoint === '/calendar' ? 1500000 : 512000))
      }
      const { actor, input } = JSON.parse(raw)
      const output = await service(actor, googleSettings(dir, actor), input)
      res.end(JSON.stringify(output))
    } catch (e) {
      res.statusCode = e instanceof Problem ? e.status : 502
      res.end('{}')
    }
  })
}
