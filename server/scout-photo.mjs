import { lstatSync } from 'node:fs'
import { request } from 'node:http'
import { photoHints } from '../src/desk/research.ts'
import { Problem } from './store.mjs'

// The office remains AF_UNIX only. The optional helper has one fixed operation.
export function photoReview(socketPath = './private/scout-photo.sock') {
  const available = () => {
    const s = lstatSync(socketPath, { throwIfNoEntry: false })
    return !!s?.isSocket() && s.uid === process.getuid() && !(s.mode & 0o077)
  }
  const review = (bytes) =>
    new Promise((resolve, reject) => {
      const unavailable = () =>
        reject(
          new Problem(503, 'Photo check is busy or offline. Try again in a minute or record what you see.'),
        )
      if (!available()) return unavailable()
      const req = request(
        {
          socketPath,
          method: 'POST',
          path: '/review',
          agent: false,
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length },
          signal: AbortSignal.timeout(98000),
        },
        (res) => {
          let data = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            data += chunk
            if (data.length > 32) res.destroy(new Error('Unexpected photo result.'))
          })
          res.on('error', unavailable)
          res.on('end', () => {
            if (res.statusCode === 429)
              return reject(new Problem(429, 'Another photo is being checked. Try again in a moment.'))
            if (res.statusCode !== 200 || !Object.hasOwn(photoHints, data)) return unavailable()
            resolve({ feature: data })
          })
        },
      )
      req.on('error', unavailable)
      req.end(bytes)
    })
  return { available, review }
}
