import test from 'node:test'
import assert from 'node:assert/strict'
import { collectorSearch, recordRequest } from '../server/scout-layers.mjs'

const taxURL = 'https://greenemo.devnetwedge.com/search/quick?q=880000000001'
const mapURL = 'https://example.invalid/parcel'

test('A timeout on an individual record gets one retry using the same query and no shared cache', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url)
    if (calls.length === 1) throw new DOMException('Temporary failure', 'TimeoutError')
    return new Response('tax result ' + calls.length)
  })
  assert.equal(await collectorSearch(taxURL), 'tax result 2')
  assert.equal(await collectorSearch(taxURL), 'tax result 3')
  assert.deepEqual(calls, [taxURL, taxURL, taxURL])
})

test('A failed map server gets at most two requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 502 }))
  await assert.rejects(recordRequest(mapURL), /unavailable/)
  assert.equal(fetch.mock.callCount(), 2)
})

test('Record checks respect rate limits, redirects, unavailable records and invalid responses', async (t) => {
  const replies = [
    () => new Response(null, { status: 429 }),
    () => new Response(null, { status: 503, headers: { 'retry-after': '60' } }),
    () => new Response(null, { status: 403 }),
    () => new Response(null, { status: 404 }),
    () => new Response(null, { status: 302 }),
    () => new Response('unexpected data'),
    () => new Response('a'.repeat(12001)),
  ]
  let reply
  const fetch = t.mock.method(globalThis, 'fetch', async () => reply())
  for (const [i, make] of replies.entries()) {
    reply = make
    await assert.rejects(recordRequest(mapURL))
    assert.equal(fetch.mock.callCount(), i + 1)
  }
})
