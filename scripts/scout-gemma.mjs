// Socket-activated, single-user inference. The installed Ollama distribution
// includes llama-server, which can split the model across these two Vulkan GPUs
// and listen on a Unix socket without changing the host's Ollama configuration.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { accessSync, constants, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { modelName, socketJSON } from '../server/scout-model.mjs'
import { modelRequest } from './scout-prompts.mjs'

const lib = '/usr/local/lib/ollama'
const runner = lib + '/llama-server'
const backend = lib + '/vulkan/libggml-vulkan.so'
const mib = 1024 * 1024

export function modelFiles(root = '/mnt/media-ssd/ollama-models') {
  const manifest = join(root, 'manifests/registry.ollama.ai/library', modelName.replace(':', '/'))
  const { layers } = JSON.parse(readFileSync(manifest, 'utf8'))
  const layer = (type) => {
    const file = layers.find((l) => l.mediaType === 'application/vnd.ollama.image.' + type)
    if (!/^sha256:[\da-f]{64}$/.test(file?.digest) || !(file.size > 0)) throw Error('Missing Gemma ' + type)
    const path = join(root, 'blobs', file.digest.replace(':', '-'))
    accessSync(path, constants.R_OK)
    const stat = statSync(path)
    if (!stat.isFile() || stat.size !== file.size) throw Error('Incomplete Gemma ' + type)
    return path
  }
  return { model: layer('model'), projector: layer('projector') }
}

export function hasCapacity({ amd, nvidia, available, encode, decode, runners }, ownPid) {
  return (
    runners.every((pid) => pid === ownPid) &&
    encode === 0 &&
    decode === 0 &&
    (ownPid
      ? amd >= 512 && nvidia >= 512 && available >= 2048
      : amd >= 14000 && nvidia >= 9250 && available >= 11000)
  )
}

function checkCapacity(ownPid) {
  const options = { encoding: 'utf8', timeout: 3000 }
  const [nvidia, encode, decode] = execFileSync(
    '/usr/bin/nvidia-smi',
    [
      '--id=0',
      '--query-gpu=memory.free,utilization.encoder,utilization.decoder',
      '--format=csv,noheader,nounits',
    ],
    options,
  )
    .trim()
    .split(/,\s*/)
    .map(Number)
  const available = Number(readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+)/m)?.[1]) / 1024
  const amd = Math.max(
    ...readdirSync('/sys/class/drm')
      .filter((name) => /^card\d+$/.test(name))
      .map((name) => {
        const path = '/sys/class/drm/' + name + '/device/mem_info_vram_'
        try {
          return (Number(readFileSync(path + 'total')) - Number(readFileSync(path + 'used'))) / mib
        } catch {
          return 0
        }
      }),
  )
  // /api/ps can still be empty while another application loads its weights.
  const pids = (...args) => {
    const running = spawnSync('/usr/bin/pgrep', ['-x', ...args], options)
    if (![0, 1].includes(running.status)) throw Error('Could not verify GPU availability.')
    return running.stdout.trim().split(/\s+/).filter(Boolean).map(Number)
  }
  // The system daemon runs as ollama. A separate user-owned Ollama instance
  // can be preparing a video job even before its llama-server exists.
  const runners = [...pids('llama-server'), ...pids('-u', String(process.getuid()), 'ollama')]
  if (!hasCapacity({ amd, nvidia, available, encode, decode, runners }, ownPid)) throw Error('GPUs busy.')
}

export function runnerOptions(files, socket) {
  // Avoid memory mapping the 20 GB model on the shared media host.
  // Keep option pairs together.
  // prettier-ignore
  return [
    '--model', files.model, '--mmproj', files.projector, '--alias', modelName,
    '--host', socket, '--offline', '--no-webui', '--no-slots',
    '--device', 'Vulkan0,Vulkan1', '--split-mode', 'layer', '--tensor-split', '60,40',
    '--gpu-layers', 'all', '--fit', 'off', '--flash-attn', 'on', '--no-mmap',
    '--ctx-size', '4096', '--parallel', '1', '--threads', '6', '--image-max-tokens', '560',
    '--cache-ram', '0', '--no-cache-prompt', '--reasoning', 'off', '--no-warmup',
  ]
}

export function completion(reply) {
  const choice = reply?.choices?.[0]
  if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string')
    throw Error('Incomplete model response.')
  const result = JSON.parse(choice.message.content)
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error('Invalid model response.')
  return result
}

function engine() {
  const dir = mkdtempSync(join(process.env.XDG_RUNTIME_DIR, 'scout-'))
  const socket = join(dir, 'model.sock')
  let child
  async function run(payload, signal) {
    checkCapacity(child?.pid)
    if (!child) {
      child = spawn(runner, runnerOptions(modelFiles(), socket), {
        cwd: dir,
        stdio: 'ignore',
        env: {
          HOME: dir,
          XDG_CACHE_HOME: process.env.XDG_CACHE_HOME || join(process.env.HOME, '.cache'),
          LD_LIBRARY_PATH: lib + ':' + lib + '/vulkan',
          GGML_BACKEND_PATH: backend,
          GGML_VK_VISIBLE_DEVICES: '0,1',
          CUDA_VISIBLE_DEVICES: '-1',
        },
      })
      let failed
      child.once('error', (error) => {
        failed = error
      })
      let nextCheck = Date.now() + 2000
      while (child.pid && child.exitCode === null && !child.signalCode) {
        signal.throwIfAborted()
        if (failed) throw failed
        if (Date.now() >= nextCheck) {
          checkCapacity(child.pid)
          nextCheck = Date.now() + 2000
        }
        const ready = await socketJSON(socket, '/health', undefined, signal).catch(() => null)
        if (ready?.status === 'ok') break
        await delay(200, undefined, { signal })
      }
      if (!child.pid || child.exitCode !== null || child.signalCode) throw Error('Gemma failed to start.')
      checkCapacity(child.pid)
    }
    return completion(await socketJSON(socket, '/v1/chat/completions', payload, signal))
  }
  function close() {
    child?.kill()
    rmSync(dir, { recursive: true, force: true })
  }
  return { run, close }
}

export function gemmaServer(run) {
  let busy = false
  return createServer(
    { maxHeaderSize: 1024, requestTimeout: 5000, headersTimeout: 4000 },
    async (req, res) => {
      const finish = (status, value) => {
        res.writeHead(status, {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json',
          Connection: 'close',
        })
        res.end(JSON.stringify(value))
      }
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return finish(400)
      if (busy) return finish(429)
      busy = true
      const cancel = new AbortController()
      res.on('close', () => cancel.abort())
      try {
        const chunks = []
        let size = 0
        for await (const part of req) {
          size += part.length
          if (size > 2000010) return finish(413)
          chunks.push(part)
        }
        const payload = modelRequest(req.url, JSON.parse(Buffer.concat(chunks).toString()))
        const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(115000)])
        const result = await run(payload, signal)
        finish(200, result)
      } catch {
        finish(503)
      } finally {
        busy = false
      }
    },
  )
}

if (import.meta.main) {
  accessSync(runner, constants.X_OK)
  accessSync(backend, constants.R_OK)
  modelFiles()
  if (process.argv[2] === '--check') {
    console.log(modelName + ' and the vision projector are installed.')
  } else {
    if (process.env.LISTEN_PID !== String(process.pid) || process.env.LISTEN_FDS !== '1')
      throw Error('Expected one inherited Scout model socket.')
    process.umask(0o077)
    const model = engine()
    const server = gemmaServer(async (payload, signal) => {
      try {
        return await model.run(payload, signal)
      } catch (error) {
        // A cancelled cold start or a failed runner must release the GPUs.
        server.close()
        throw error
      }
    })
    const stopAfterIdle = () => setTimeout(() => server.close(), 15000)
    let idle = stopAfterIdle()
    let requests = 0
    server.on('request', (_, res) => {
      clearTimeout(idle)
      requests++
      res.once('close', () => {
        if (--requests === 0 && server.listening) idle = stopAfterIdle()
      })
    })
    server.once('close', () => {
      clearTimeout(idle)
      model.close()
    })
    server.listen({ fd: 3 })
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
  }
}
