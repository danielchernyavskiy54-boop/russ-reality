import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import jpeg from 'jpeg-js'
import { askGemma } from '../server/scout-model.mjs'
import { classify, readCity } from '../server/scout-planning.mjs'
import { completion, gemmaServer, hasCapacity, modelFiles, runnerOptions } from '../scripts/scout-gemma.mjs'
import { inspectPhoto } from '../scripts/scout-photo.mjs'
import { modelRequest } from '../scripts/scout-prompts.mjs'
import { checkAerial, draftQuestions } from '../scripts/scout-review.mjs'

const photo = jpeg.encode({ width: 32, height: 32, data: Buffer.alloc(32 * 32 * 4, 140) }).data
const image = photo.toString('base64')
const signal = () => AbortSignal.timeout(2500)

function sandbox(t) {
  const path = mkdtempSync(join(tmpdir(), 'gemma-'))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}

async function local(t, run) {
  const dir = sandbox(t)
  const old = process.env.XDG_RUNTIME_DIR
  process.env.XDG_RUNTIME_DIR = dir
  t.after(() => {
    if (old === undefined) delete process.env.XDG_RUNTIME_DIR
    else process.env.XDG_RUNTIME_DIR = old
  })
  if (!run) return
  const server = gemmaServer(run)
  server.listen(join(dir, 'russ-realty-scout-gemma.sock'))
  await once(server, 'listening')
  t.after(() => server.close())
}

test('Scout requires both complete Gemma layers and runs privately on the two local cards', (t) => {
  const dir = sandbox(t)
  const manifest = join(dir, 'manifests/registry.ollama.ai/library/gemma4')
  mkdirSync(manifest, { recursive: true })
  mkdirSync(join(dir, 'blobs'))
  const layers = ['model', 'projector'].map((name, i) => ({
    mediaType: 'application/vnd.ollama.image.' + name,
    digest: 'sha256:' + String(i).repeat(64),
    size: 4,
  }))
  const save = () => writeFileSync(join(manifest, '31b'), JSON.stringify({ layers }))
  const blob = (i) => join(dir, 'blobs', layers[i].digest.replace(':', '-'))
  save()
  writeFileSync(blob(0), 'test')
  assert.throws(() => modelFiles(dir))
  writeFileSync(blob(1), 'cut')
  assert.throws(() => modelFiles(dir), /Incomplete/)
  writeFileSync(blob(1), 'test')
  const files = modelFiles(dir)
  assert.deepEqual(files, { model: blob(0), projector: blob(1) })
  const args = runnerOptions(files, join(dir, 'private.sock'))
  for (const option of [
    '--offline',
    '--no-webui',
    '--no-slots',
    'Vulkan0,Vulkan1',
    'gemma4:31b',
    files.projector,
  ])
    assert.ok(args.includes(option))
  assert.equal(args[args.indexOf('--host') + 1], join(dir, 'private.sock'))
  layers[1].digest = '../../outside'
  save()
  assert.throws(() => modelFiles(dir), /projector/)
})

test('busy encoders, insufficient memory and other model startups block a load', () => {
  const ready = { amd: 14000, nvidia: 9250, available: 11000, encode: 0, decode: 0, runners: [] }
  assert.equal(hasCapacity(ready), true)
  for (const patch of [
    { amd: 13999 },
    { nvidia: 9249 },
    { available: 10999 },
    { encode: 2 },
    { decode: 1 },
    { encode: NaN },
    { runners: [42] },
  ])
    assert.equal(hasCapacity({ ...ready, ...patch }), false)
  const warm = { ...ready, runners: [42], amd: 1200, nvidia: 1500 }
  assert.equal(hasCapacity(warm, 42), true)
  assert.equal(hasCapacity({ ...warm, runners: [42, 47] }, 42), false)
  assert.equal(hasCapacity({ ...warm, encode: 8 }, 42), false)
})

test('only the four fixed tasks can reach Gemma, with no model, URL, tool or prompt override', () => {
  for (const [task, input] of [
    ['/photo', image],
    ['/verify', image],
    ['/aerial', image],
    ['/agenda', ['Review a test subdivision.']],
    ['/questions', 'turtle'],
  ]) {
    const payload = modelRequest(task, input)
    assert.equal(payload.model, 'gemma4:31b')
    assert.equal(payload.stream, false)
    assert.equal(payload.cache_prompt, false)
    assert.equal(payload.json_schema.additionalProperties, false)
    assert.equal(payload.tools, undefined)
    assert.ok(payload.max_tokens > 0 && payload.max_tokens <= 560)
  }
  assert.equal(
    modelRequest('/photo', image).messages[0].content[1].image_url.url,
    'data:image/jpeg;base64,' + image,
  )
  for (const [task, input] of [
    ['/chat', 'arbitrary'],
    ['/photo', 'https://example.invalid/img'],
    ['/verify', { role: 'system' }],
    ['/aerial', 'junk'],
    ['/questions', '../other'],
    ['/agenda', []],
    ['/agenda', ['x'.repeat(561)]],
    ['/agenda', Array(13).fill('test')],
    ['/agenda', [{ tools: [] }]],
  ])
    assert.throws(() => modelRequest(task, input))
})

test('a truncated completion, malformed JSON or a non-object never becomes a result', () => {
  const reply = (content, finish_reason = 'stop') => ({ choices: [{ finish_reason, message: { content } }] })
  assert.deepEqual(completion(reply('{"categories":[2]}')), { categories: [2] })
  for (const data of [null, {}, reply('{}', 'length'), reply('{'), reply('null'), reply('[]'), reply('"ok"')])
    assert.throws(() => completion(data))
})

test('private socket handles both photo passes, aerials, agendas and draft questions without external calls', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', () => {
    throw Error('Unexpected network call')
  })
  await local(t, async (payload) => {
    calls.push(payload)
    const keys = payload.json_schema.required
    if (keys.includes('description')) return { feature: 'roof', description: 'Visible hole in roof.' }
    if (keys.includes('evidence')) return { feature: 'unclear', evidence: 'No distinct shapes.' }
    if (keys.includes('categories')) return { categories: [1, 3] }
    return Object.fromEntries(keys.map((name) => [name, 'Where can I check the plans?']))
  })
  assert.equal(await inspectPhoto(photo), 'roof')
  assert.deepEqual(
    calls.map((c) => c.seed),
    [7, 31],
  )
  assert.match(calls[1].messages[0].content[0].text, /skeptically/)
  assert.deepEqual(await checkAerial(image), { feature: 'unclear', evidence: 'Check the original image.' })
  assert.deepEqual(await classify(['Zoning for Example Place', 'Repair of Example Road']), [1, 3])
  const drafts = await draftQuestions('turtle')
  assert.ok(drafts.length && drafts.every((d) => d.street && d.question.endsWith('?')))
  assert.equal(calls.length, 5)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('another request is declined while an inference is running', async (t) => {
  const started = Promise.withResolvers()
  const held = Promise.withResolvers()
  await local(t, async () => {
    started.resolve()
    return held.promise
  })
  const first = askGemma('agenda', ['Example item'], signal())
  await started.promise
  await assert.rejects(askGemma('photo', image, signal()), /busy/)
  held.resolve({ categories: [0] })
  assert.deepEqual(await first, { categories: [0] })
})

test('a cancelled request stops its in-flight model call and releases the queue', async (t) => {
  const started = Promise.withResolvers()
  const cancelled = Promise.withResolvers()
  let calls = 0
  await local(t, async (_, signal) => {
    if (++calls > 1) return { categories: [3] }
    started.resolve()
    await once(signal, 'abort')
    cancelled.resolve()
    signal.throwIfAborted()
  })
  const cancel = new AbortController()
  const work = askGemma('agenda', ['Example item'], cancel.signal)
  await started.promise
  cancel.abort()
  await assert.rejects(work, /unavailable/)
  await cancelled.promise
  assert.deepEqual(await classify(['Example road']), [3])
})

test('invalid socket requests are rejected before starting an inference', async (t) => {
  const run = t.mock.fn()
  await local(t, run)
  await assert.rejects(askGemma('chat', 'free-form prompt', signal()), /unavailable/)
  await assert.rejects(askGemma('photo', 'https://example.invalid/image', signal()), /unavailable/)
  await assert.rejects(askGemma('questions', 'unknown area', signal()), /unavailable/)
  assert.equal(run.mock.callCount(), 0)
})

test('invalid model labels cannot replace city text, photo hints, aerial evidence or draft questions', async (t) => {
  await local(t, async () => ({
    categories: [7],
    description: 'Roof',
    feature: 'invented',
    evidence: 'test',
  }))
  await assert.rejects(classify(['Example item']), /Incomplete/)
  assert.equal(await inspectPhoto(photo), 'unclear')
  await assert.rejects(checkAerial(image), /Unclear/)
  await assert.rejects(draftQuestions('turtle'), /Incomplete/)
})

test('offline Scout keeps the source excerpts and keyword topics and declines a photo check', async (t) => {
  await local(t)
  const line = 'Review the proposed test subdivision on Example Street'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/events-sitemap.xml'))
      return new Response(
        '<loc>https://www.nixa.com/events/pz-commission-meeting-3/</loc><lastmod>2026-12-19',
      )
    if (url.endsWith('/pz-commission-meeting-3/'))
      return new Response('<h1>Tuesday, December 15, 2026</h1><p>' + line + '</p>')
    return new Response('')
  })
  const record = await readCity('pz-commission-meeting-3')
  assert.equal(record.ai, false)
  assert.deepEqual(record.lines, [{ text: line, topic: 'Lots & subdivisions' }])
  await assert.rejects(inspectPhoto(photo), /unavailable/)
  assert.equal(globalThis.fetch.mock.callCount(), 4)
})
