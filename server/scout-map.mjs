// The signed-in office stays Unix-only. The optional map worker has no access
// to office sessions. It receives typed requests, never raw HTTP headers or URLs.
import { lstatSync } from 'node:fs'
import { request } from 'node:http'
import { Problem, check } from './store.mjs'
import { regionalPoint, rounded, pinKey } from '../src/desk/region.ts'

const base = '/api/office/scout/map/'
export function mapFile(path) {
  if (!path.startsWith(base)) return null
  const file = path.slice(base.length).replace(/^font\/Noto\//, 'font/')
  if (!/^(?:(?:base|region|recent|prior)\/\d{1,2}\/\d{1,6}\/\d{1,6}|font\/\d{1,5}-\d{1,5})$/.test(file))
    return null
  return { kind: 'file', file }
}
export function mapInput(input) {
  switch (input.kind) {
    case 'info':
    case 'city':
      return { kind: input.kind }
    case 'search':
      check(
        typeof input.text === 'string' && input.text.trim().length >= 2 && input.text.length <= 100,
        'Enter a city or address.',
      )
      return { kind: input.kind, text: input.text.trim() }
    case 'nearby':
    case 'inspect':
      check(regionalPoint(input.point), 'Select a pin inside the study area.')
      return { kind: input.kind, point: rounded(input.point) }
    case 'trip': {
      const { points, loop } = input
      check(
        typeof loop === 'boolean' &&
          Array.isArray(points) &&
          points.length >= 2 &&
          points.length <= 10 &&
          points.every(regionalPoint),
        'Select between two and ten stops.',
      )
      check(new Set(points.map(pinKey)).size === points.length, 'Choose different stops.')
      return { kind: input.kind, points: points.map(rounded), loop }
    }
    case 'project':
      check(typeof input.id === 'string' && /^[a-z0-9-]{1,98}$/.test(input.id), 'Choose a city project.')
      return { kind: input.kind, id: input.id }
    default:
      throw new Problem(400, 'Choose a Scout tool.')
  }
}

const mediaTypes = [
  'image/jpeg',
  'application/json',
  'application/x-protobuf',
  'application/vnd.mapbox-vector-tile',
]
export function mapClient(socketPath = './private/scout-map.sock') {
  const available = () => {
    const file = lstatSync(socketPath, { throwIfNoEntry: false })
    return !!file?.isSocket() && file.uid === process.getuid() && !(file.mode & 0o077)
  }
  function call(input) {
    return new Promise((resolve, reject) => {
      const fail = () => reject(new Problem(503, 'The area map is unavailable. Try again shortly.'))
      if (!available()) return fail()
      const req = request(
        {
          socketPath,
          path: '/map',
          agent: false,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Connection: 'close' },
          signal: AbortSignal.timeout(
            input.kind === 'project' ? 96000 : input.kind === 'file' ? 13000 : 16000,
          ),
        },
        (res) => {
          const type = res.headers['content-type']
          const max = type === 'application/json' ? 1700000 : 1600000
          const chunks = []
          let n = 0
          res.on('data', (v) => {
            n += v.length
            if (n > max) res.destroy(new Error('Invalid map response'))
            else chunks.push(v)
          })
          res.on('error', fail)
          res.on('end', () => {
            if (!res.complete || !mediaTypes.includes(type)) return fail()
            const bytes = Buffer.concat(chunks)
            if (res.statusCode !== 200) {
              try {
                const { error } = JSON.parse(bytes.toString('utf8'))
                if (
                  [400, 404, 409, 429, 503].includes(res.statusCode) &&
                  typeof error === 'string' &&
                  error.length <= 155
                )
                  return reject(new Problem(res.statusCode, error))
              } catch {}
              return fail()
            }
            if ((input.kind === 'file') === (type === 'application/json')) return fail()
            resolve({
              bytes,
              type,
              compressed:
                type === 'application/vnd.mapbox-vector-tile' && res.headers['content-encoding'] === 'gzip',
            })
          })
        },
      )
      req.on('error', fail)
      req.end(JSON.stringify(input))
    })
  }
  return { available, call }
}
