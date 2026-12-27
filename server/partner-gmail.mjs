import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { compile } from 'html-to-text'
import { check, Problem } from './store.mjs'
import { mailboxSettings, grantFile, redirect, scopes } from './partner-client.mjs'
import { emailAddress } from './partners.mjs'
import { signature } from '../src/desk/partners.ts'

const api = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const tokenUrl = 'https://oauth2.googleapis.com/token'
const validKey = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id)
const validId = (id) => typeof id === 'string' && /^<[^<>\s@]{1,160}@[^<>\s@]{1,160}>$/.test(id)
const header = (m, name) =>
  m?.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value?.trim() || ''
const address = (value) =>
  (value.match(/^(?:"[^"<>\r\n]*"\s*|[^<>,\r\n]*)<([^<>\r\n]+)>$/)?.[1] || value).toLowerCase()
function subjectWords(s) {
  // Fold only between encoded words, never split a multibyte character.
  const parts = []
  let word = ''
  for (const c of s) {
    if (Buffer.byteLength(word + c) > 42) {
      parts.push(word)
      word = ''
    }
    word += c
  }
  parts.push(word)
  return parts.map((v) => '=?UTF-8?B?' + Buffer.from(v).toString('base64') + '?=').join('\r\n ')
}
export function mimeEmail(msg, actor) {
  const from = emailAddress(msg.from),
    to = emailAddress(msg.to)
  check(
    validId(msg.messageId) &&
      typeof msg.subject === 'string' &&
      msg.subject.trim() &&
      msg.subject.length <= 160 &&
      !/[\x00-\x1f\x7f\u2028\u2029]/.test(msg.subject) &&
      typeof msg.text === 'string' &&
      msg.text.length <= 4100,
  )
  const lines = [
    'From: ' + (actor === 'Russ' ? 'Ruslan Prisyazhnyuk' : 'Danny') + ' <' + from + '>',
    'To: ' + to,
    'Message-ID: ' + msg.messageId,
    'Date: ' + new Date().toUTCString(),
    'Subject: ' + subjectWords(msg.subject),
  ]
  if (msg.thread) {
    check(validKey(msg.thread) && validId(msg.parent) && validId(msg.root))
    lines.push('In-Reply-To: ' + msg.parent, 'References: ' + [...new Set([msg.root, msg.parent])].join(' '))
  }
  const bytes = Buffer.from(msg.text.replace(/\r?\n/g, '\r\n')).toString('base64')
  lines.push(
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...bytes.match(/.{1,76}/g),
    '',
  )
  return {
    raw: Buffer.from(lines.join('\r\n')).toString('base64url'),
    ...(msg.thread ? { threadId: msg.thread } : {}),
  }
}

const cleanHtml = compile({
  wordwrap: false,
  limits: { maxDepth: 36, maxChildNodes: 1200 },
  selectors: [
    { selector: 'a', options: { ignoreHref: true } },
    ...['img', 'style', 'script', 'blockquote', '.gmail_quote', 'head', 'svg', 'iframe'].map((selector) => ({
      selector,
      format: 'skip',
    })),
  ],
})
function bodyPart(part, type, depth = 0) {
  if (!part || depth > 10 || part.filename || part.body?.attachmentId) return ''
  if (part.mimeType === type && typeof part.body?.data === 'string')
    return Buffer.from(part.body.data.slice(0, 340000), 'base64url').toString('utf8').trim()
  if (!part.mimeType?.startsWith('multipart/')) return ''
  for (const item of part.parts || []) {
    const value = bodyPart(item, type, depth + 1)
    if (value) return value
  }
  return ''
}
export function replyText(message) {
  // Convert HTML-only replies to inert text before crossing the mail socket.
  const text = bodyPart(message.payload, 'text/plain') || cleanHtml(bodyPart(message.payload, 'text/html'))
  const safe =
    text ||
    (message.snippet
      ? message.snippet + '\n\n[Preview only. Read the full email in Gmail.]'
      : '[No plain text. Open Gmail to review this message.]')
  const reply = safe
    .replace(/\r\n/g, '\n')
    .split(/\n(?=>|On [^\n]{1,500}wrote:|[-_]{4,}\s*\nFrom:|-----Original Message-----)/i)[0]
    .trim()
  return reply.length > 12000 ? reply.slice(0, 11940) + '\n\n[Read the rest in Gmail.]' : reply
}

async function parsed(response, limit = 4000000) {
  check(response.ok, 'Gmail request unsuccessful.', 502)
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    check(size <= limit, 'Mail response too large.', 502)
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function gmailService({ credentials, vault, request = fetch }) {
  async function access(params) {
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
    check(response.status !== 400 && response.status !== 401, 'Reconnect Gmail.', 409)
    const data = await parsed(response, 32768)
    check(typeof data.access_token === 'string' && data.access_token, 'Reconnect Gmail.', 409)
    return data
  }
  return async (actor, box, input) => {
    check(
      box.configured && input.from === box.sender && credentials.client_id === box.clientId,
      'Mailbox unavailable.',
      403,
    )
    if (input.kind === 'unlink') {
      vault.remove(actor, box)
      return { ok: true }
    }
    if (input.kind === 'send')
      check(
        box.enabled && box.address && input.text.endsWith('\n\n' + signature(actor, box.address)),
        'Sending is disabled.',
        403,
      )
    const link = input.kind === 'link'
    const tokens = await access(
      link
        ? {
            grant_type: 'authorization_code',
            code: input.code,
            code_verifier: input.verifier,
            redirect_uri: redirect,
          }
        : { grant_type: 'refresh_token', refresh_token: vault.load(actor, box) },
    )
    const headers = { Authorization: 'Bearer ' + tokens.access_token }
    const get = async (path) => {
      const response = await request(api + path, {
        redirect: 'error',
        headers,
        signal: AbortSignal.timeout(8500),
      })
      check(response.status !== 401 && response.status !== 403, 'Reconnect Gmail.', 409)
      return parsed(response)
    }
    if (link) {
      check(
        tokens.refresh_token && scopes.every((s) => tokens.scope?.split(' ').includes(s)),
        'Review the requested Gmail permissions.',
        409,
      )
      const profile = await get('profile')
      check(profile.emailAddress?.toLowerCase() === box.sender, 'Use the approved Gmail account.', 403)
      vault.store(actor, box, tokens.refresh_token)
      return { ok: true }
    }
    if (input.kind === 'send') {
      const content = mimeEmail(input, actor)
      // There is deliberately one delivery attempt, even for timeouts and 5xx.
      const result = await request(api + 'messages/send', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(14000),
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(content),
      })
      if ([400, 401, 403, 404, 429].includes(result.status)) return { status: 'Failed' }
      const receipt = await parsed(result, 64000)
      if (!validKey(receipt.id) || !validKey(receipt.threadId)) return { status: 'Uncertain' }
      return { status: 'Sent', remote: receipt.id, thread: receipt.threadId, messageId: input.messageId }
    }
    if (input.kind === 'find') {
      check(validId(input.messageId))
      const query = new URLSearchParams({ q: 'in:sent rfc822msgid:' + input.messageId, maxResults: '2' })
      const result = await get('messages?' + query)
      if (!result.messages?.length) return { status: 'Missing' }
      check(result.messages.length === 1 && validKey(result.messages[0].id))
      const found = await get(
        'messages/' +
          result.messages[0].id +
          '?format=metadata&metadataHeaders=To&metadataHeaders=Message-ID',
      )
      check(
        found.labelIds?.includes('SENT') &&
          validKey(found.id) &&
          validKey(found.threadId) &&
          header(found, 'Message-ID') === input.messageId &&
          address(header(found, 'To')) === input.to,
      )
      return { status: 'Sent', remote: found.id, thread: found.threadId, messageId: input.messageId }
    }
    check(input.kind === 'check' && Array.isArray(input.threads))
    const messages = []
    let partial = false
    const end = Date.now() + 12500
    async function readThread({ thread, remote, to, known = [] }) {
      check(validKey(thread) && validKey(remote))
      const list = await get(
        'threads/' + thread + '?format=metadata&metadataHeaders=From&metadataHeaders=Message-ID',
      )
      const root = list.messages?.find((m) => m.id === remote && m.labelIds?.includes('SENT'))
      check(root && list.id === thread, 'Thread unavailable.', 409)
      for (const entry of list.messages) {
        if (
          entry.id === remote ||
          known.includes(entry.id) ||
          !validKey(entry.id) ||
          entry.labelIds?.some((s) => ['SENT', 'DRAFT', 'SPAM', 'TRASH'].includes(s)) ||
          address(header(entry, 'From')) !== to ||
          +entry.internalDate < +root.internalDate
        )
          continue
        check(Date.now() < end && messages.length < 100, 'Check remaining replies.', 409)
        const msg = await get('messages/' + entry.id + '?format=full')
        if (msg.threadId !== thread || msg.id !== entry.id || address(header(msg, 'From')) !== to) continue
        const mid = header(msg, 'Message-ID')
        messages.push({
          remote: msg.id,
          thread,
          from: to,
          subject: header(msg, 'Subject').slice(0, 300),
          body: replyText(msg),
          at: new Date(+msg.internalDate).toISOString(),
          messageId: validId(mid) ? mid : '',
        })
      }
    }
    // Bound each refresh. Only conversations first sent through Partners are queried.
    const pending = [...input.threads]
    async function next() {
      while (pending.length && Date.now() < end) {
        try {
          await readThread(pending.shift())
        } catch {
          partial = true
        }
      }
    }
    await Promise.all([next(), next(), next()])
    messages.sort((a, b) => a.at.localeCompare(b.at))
    return { messages, partial: partial || pending.length > 0 }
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

export function relayServer(dir, service) {
  return createServer({ requestTimeout: 8000 }, async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    try {
      check(
        req.method === 'POST' && req.url === '/mail' && req.headers['content-type'] === 'application/json',
      )
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length <= 512000)
      }
      const { actor, input } = JSON.parse(raw)
      const output = await service(actor, mailboxSettings(dir, actor), input)
      res.end(JSON.stringify(output))
    } catch (e) {
      res.statusCode = e instanceof Problem ? e.status : 502
      res.end('{}')
    }
  })
}
if (import.meta.main) {
  process.umask(0o077)
  const credentials = JSON.parse(readFileSync(join(process.env.CREDENTIALS_DIRECTORY, 'google'), 'utf8')).web
  const dir = process.cwd()
  relayServer(dir, gmailService({ credentials, vault: privateVault(dir) })).listen({ fd: 3 })
}
