import { request } from 'node:http'
import { join } from 'node:path'

// The map and photo workers stay separate from the GPU process. Only the
// current user's runtime directory has this socket. There is no network fallback.
export const modelName = 'gemma4:31b'
export function askGemma(task, input, signal) {
  const dir = process.env.XDG_RUNTIME_DIR || '/run/user/' + process.getuid()
  return socketJSON(join(dir, 'russ-realty-scout-gemma.sock'), '/' + task, input, signal)
}

export function socketJSON(socketPath, path, value, signal) {
  return new Promise((resolve, reject) => {
    const data = value === undefined ? undefined : Buffer.from(JSON.stringify(value))
    const unavailable = () => reject(Error('Local Gemma is busy or unavailable. Try again later.'))
    const req = request(
      {
        socketPath,
        path,
        method: data ? 'POST' : 'GET',
        headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {},
        agent: false,
        signal,
      },
      (res) => {
        res.on('error', unavailable)
        if (res.statusCode !== 200) {
          res.destroy()
          return unavailable()
        }
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
          if (body.length > 16384) res.destroy(Error('Unexpected model response.'))
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch {
            unavailable()
          }
        })
      },
    )
    req.on('error', unavailable)
    req.end(data)
  })
}
