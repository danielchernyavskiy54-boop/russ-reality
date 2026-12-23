// Optional, started on demand on the office host. This single-purpose helper accepts
// only a JPEG over a private Unix socket. No browser, CRM, MLS or arbitrary prompt access.
import { createServer } from 'node:http'
import { lstatSync, chmodSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { photoHints } from '../src/desk/research.ts'
import { askGemma } from '../server/scout-model.mjs'

export function photoFeature({ description, feature }) {
  // Ignore prose that rules out the very thing the classifier was asked to find.
  if (
    typeof description !== 'string' ||
    !description.trim() ||
    /\b(interior|inside view|aerial|unsuitable|uncertain)\b/i.test(description)
  )
    return 'unclear'
  if (feature === 'none') return 'none'
  if (
    typeof feature !== 'string' ||
    !Object.hasOwn(photoHints, feature) ||
    /\b(no |not |without |intact|undamaged|unbroken|unobstructed)/i.test(description)
  )
    return 'unclear'
  const visible = {
    roof: /\b(roof|rafter|shingle|gutter)/i,
    opening: /\b(door|window|glass|opening)/i,
    wall: /\b(wall|brick|siding|masonry|cladding|facade)/i,
    work: /\b(construction|scaffold|framing|renovation|remodel)/i,
  }
  if (!visible[feature]?.test(description)) return 'unclear'
  if (
    feature !== 'work' &&
    !/\b(break|brok|shatter|board|hole|missing|dama|expos|collaps|destroy|torn|disconnect|crack|splitt|separat)/i.test(
      description,
    )
  )
    return 'unclear'
  return feature
}
async function look(image, verify, signal) {
  // Keep model-generated descriptions inside the helper. Only a fixed hint
  // can go back to the office. A positive cue still needs two agreeing passes.
  return photoFeature(await askGemma(verify ? 'verify' : 'photo', image, signal))
}
export async function inspectPhoto(bytes, run = look) {
  const image = bytes.toString('base64')
  const signal = AbortSignal.timeout(95000)
  const first = await run(image, false, signal)
  if (first === 'unclear' || first === 'none') return first
  return Object.hasOwn(photoHints, first) && (await run(image, true, signal)) === first ? first : 'unclear'
}
export function photoServer(review = inspectPhoto) {
  let busy = false
  return createServer(
    { maxHeaderSize: 1024, requestTimeout: 5000, headersTimeout: 4000 },
    async (req, res) => {
      const finish = (status, body = '') => {
        res.writeHead(status, {
          'Cache-Control': 'no-store',
          'Content-Type': 'text/plain',
          Connection: 'close',
        })
        res.end(body)
      }
      if (req.method !== 'POST' || req.url !== '/review' || req.headers['content-type'] !== 'image/jpeg')
        return finish(400)
      if (busy) return finish(429)
      busy = true
      try {
        let size = 0
        const chunks = []
        for await (const part of req) {
          size += part.length
          if (size > 1500000) return finish(413)
          chunks.push(part)
        }
        const bytes = Buffer.concat(chunks)
        if (bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217)
          return finish(400)
        const result = await review(bytes)
        if (typeof result !== 'string' || !Object.hasOwn(photoHints, result)) return finish(503)
        finish(200, result)
      } catch {
        finish(503)
      } finally {
        busy = false
      }
    },
  )
}
function listenOnDemand() {
  // The private socket stays with systemd. Only a photo request starts this process.
  if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1')
    throw Error('Expected one inherited Scout socket.')
  const server = photoServer()
  const idle = setTimeout(() => server.close(), 105000)
  server.on('connection', () => idle.refresh())
  server.once('close', () => clearTimeout(idle))
  server.listen({ fd: 3 })
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
}

function listenManually() {
  if (!process.argv[2] || process.argv.length !== 3)
    throw Error('Pass the installed office private directory as the only argument.')
  const folder = resolve(process.argv[2])
  const stat = lstatSync(folder)
  if (!stat.isDirectory() || stat.uid !== process.getuid() || stat.mode & 0o077)
    throw Error('Choose a private directory owned by this user, with no group or other access.')
  process.umask(0o077)
  const socket = resolve(folder, 'scout-photo.sock')
  if (lstatSync(socket, { throwIfNoEntry: false })) throw Error('Scout photo socket already exists.')
  const server = photoServer()
  server.listen(socket, () => {
    chmodSync(socket, 0o600)
    console.log('Scout photo review ready on the private socket. Stop with Ctrl+C.')
  })
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] || '.')).href) {
  if (process.argv.length === 3 && process.argv[2] === '--socket') listenOnDemand()
  else listenManually()
}
