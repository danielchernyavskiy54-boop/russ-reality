import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { traceService, validateTrace } from '../server/tracerfy.mjs'
import { traceClient, officeTrace } from '../server/scout-trace.mjs'
import { connectorServer } from '../scripts/scout-trace.mjs'
import { clients } from '../server/clients.mjs'
import { officeServer } from '../server/office.mjs'
import { openStore } from '../server/store.mjs'
import { parseAddresses, nextBatch, tracePrice } from '../src/desk/tracing.ts'

const street = (n) => ({ address: n + ' Sample Ave', city: 'Testville', state: 'MO', zip: '65000' })
const submit = (a = 1, b = 2) => ({
  kind: 'submit',
  id: randomUUID(),
  rows: [street(a), street(b)],
  authorized: true,
  cents: 8,
})
const list = { kind: 'list' }
const check = (b) => ({ kind: 'check', id: b.id })
const fixture = (t, options = {}) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  let time = Date.now(),
    sent,
    posts = 0,
    reads = 0
  const advance = (ms = 32000) => {
    time += ms
  }
  const api = async (url, init) => {
    assert.equal(new URL(url).origin, 'https://tracerfy.com')
    assert.equal(init.headers.Authorization, 'Bearer dummy-token')
    assert.equal(init.redirect, 'error')
    if (init.method === 'POST') {
      posts++
      assert.equal(url, 'https://tracerfy.com/v1/api/trace/')
      const form = init.body
      assert.equal(form.get('trace_type'), 'advanced')
      assert.equal(form.has('full_dataset'), false)
      assert.deepEqual(Array.from(form.keys()).sort(), [
        'address_column',
        'city_column',
        'json_data',
        'label_column',
        'state_column',
        'trace_type',
        'zip_column',
      ])
      sent = JSON.parse(form.get('json_data'))
      assert.deepEqual(Object.keys(sent[0]).sort(), ['address', 'city', 'label', 'state', 'zip'])
      return (
        options.submit?.(sent) ??
        Response.json({
          queue_id: 123,
          trace_type: 'advanced',
          rows_uploaded: sent.length,
          credits_per_lead: 2,
        })
      )
    }
    reads++
    assert.equal(init.method, 'GET')
    if (url.endsWith('/analytics/usage/'))
      return (
        options.account?.() ??
        Response.json({
          balance: { auto_topup: { enabled: false }, credits: 50 },
          usage: [{ service_key: 'trace.advanced', rate: 2 }],
        })
      )
    if (url.endsWith('/queues/'))
      return Response.json([
        {
          id: 123,
          trace_type: 'advanced',
          credits_per_lead: 2,
          credits_deducted: 2,
          rows_uploaded: sent.length,
          pending: false,
          ...options.meta,
        },
      ])
    assert.equal(url, 'https://tracerfy.com/v1/api/queue/123')
    return Response.json(
      options.results?.(sent) ?? [
        {
          ...sent[1],
          first_name: 'Sample',
          last_name: 'Match',
          primary_phone: '4175550101',
          email_1: 'research@example.invalid',
          full_dataset: { dob: 'omitted' },
          unneeded: 'unused',
        },
      ],
    )
  }
  const run = traceService(db, 'dummy-token', api, () => time)
  return {
    run,
    advance,
    db,
    again: () => traceService(db, 'dummy-token', api, () => time),
    counts: () => ({ posts, reads }),
  }
}
test('Spreadsheet columns, CSV quotes, units, deduplication and cents', () => {
  const rows = parseAddresses(
    '\uFEFFStreet address and unit,City,State,ZIP\r\n1 Sample Ave,Testville,mo 65000\n1 SAMPLE AVE.,Testville,MO\n"1 Sample Ave, Unit B",Testville,MO,65000\n2 Sample Ave\tTestville\tMO\t65000\n',
  )
  assert.equal(rows.duplicates, 1)
  assert.deepEqual(rows.issues, [])
  assert.deepEqual(rows.rows, [street(1), { ...street(1), address: '1 Sample Ave, Unit B' }, street(2)])
  assert.equal(tracePrice(rows.rows.length), '$0.12')
  assert.equal(tracePrice(25), '$1.00')
  assert.equal(
    parseAddresses('1 Sample Ave,Testville,MO,65000\n1 Sample Ave,Testville,MO,65001').issues.length,
    1,
  )
  for (const invalid of [
    'street only',
    '1 Sample Ave,Testville,ZZ,65000',
    '1 Sample Ave,Testville,MO,6500a',
    '1 Sample Ave,Testville,MO,65000,private notes',
    '=FORMULA(1),City,MO,65000',
    '"1 Sample Ave,Testville,MO,65000',
  ])
    assert.equal(parseAddresses(invalid).issues.length, 1)
})
test('A long list stays local in groups of two to 25 with each original unit preserved', () => {
  for (const size of [25, 26, 27, 51, 1000]) {
    const all = Array.from({ length: size }, (_, n) => street(n + 1))
    let rest = all
    const seen = []
    while (rest.length) {
      const batch = nextBatch(rest)
      assert.ok(batch.rows.length >= 2 && batch.rows.length <= 25)
      seen.push(...batch.rows)
      rest = parseAddresses(batch.remaining).rows
    }
    assert.deepEqual(seen, all)
  }
  const sample = parseAddresses(
    '10 Maple Street,Testville,MO\n10 Maple ST., Testville, MO 65000\n10 Maple Street Unit 2,Testville,MO',
  )
  assert.equal(sample.duplicates, 1)
  assert.equal(sample.rows[0].zip, '65000')
  assert.equal(sample.rows.length, 2)
})
test('Direct callers cannot alter pricing, approval, product, quantity or payload', () => {
  const good = submit()
  validateTrace(good)
  for (const edit of [
    { authorized: false },
    { id: '123' },
    { cents: 4 },
    { trace_type: 'enhanced' },
    { full_dataset: true },
    { url: 'https://example.invalid' },
    { rows: [street(1), street(1)] },
    { rows: [{ ...street(1), notes: 'not for upload' }, street(2)] },
    { rows: [street(1)], cents: 4 },
    { rows: Array.from({ length: 26 }, (_, n) => street(n)), cents: 104 },
  ]) {
    assert.throws(() => validateTrace({ ...good, ...edit }), { status: 400 })
  }
})
test('Missing rows cannot shift a match. Read receipts are scoped, minimal, and expire.', async (t) => {
  const f = fixture(t),
    one = submit()
  const view = await f.run('Russ', one)
  assert.equal(view.jobs[0].status, 'queued')
  assert.ok(!JSON.stringify(view).includes('Sample Ave'))
  assert.equal((await f.run('Danny', list)).jobs.length, 0)
  await assert.rejects(f.run('Danny', check(one)), { status: 404 })
  await assert.rejects(f.run('Russ', check(one)), { status: 429 })
  f.advance()
  const ready = await f.run('Russ', check(one))
  assert.equal(ready.jobs[0].credits, 2)
  f.advance()
  const result = await f.run('Russ', check(one))
  assert.deepEqual(
    result.results.map((r) => r.result),
    ['missing', 'match'],
  )
  assert.equal(result.results[1].name, 'Sample Match')
  assert.equal(result.results[1].phone, '4175550101')
  assert.doesNotMatch(JSON.stringify(result), /dummy-token|full_dataset|unused|omitted/)
  assert.doesNotMatch(
    JSON.stringify(f.db.prepare('SELECT * FROM batches').all()),
    /417555|research@|dummy-token|Sample Match/,
  )
  assert.deepEqual(f.counts(), { posts: 1, reads: 3 })
  f.advance(31 * 86400000)
  assert.equal((await f.run('Russ', list)).jobs.length, 0)
})
test('Wrong addresses or missing labels never reveal contact details', async (t) => {
  for (const entry of [{ address: '123 Unknown Ave' }, { label: undefined }, { state: 'TN' }]) {
    const f = fixture(t, { results: (sent) => [{ ...sent[0], ...entry, primary_phone: '4175550101' }] }),
      one = submit()
    await f.run('Russ', one)
    f.advance()
    await f.run('Russ', check(one))
    f.advance()
    const result = await f.run('Russ', check(one))
    assert.ok(result.results.every((r) => !r.phone && r.result === 'unconfirmed'))
  }
})
test('Pending and zero-credit batches do not expose premature or incorrect matches', async (t) => {
  for (const [meta, status] of [
    [{ pending: true }, 'queued'],
    [{ credits_deducted: 0 }, 'empty'],
  ]) {
    const f = fixture(t, { meta }),
      one = submit()
    await f.run('Russ', one)
    f.advance()
    const view = await f.run('Russ', check(one))
    assert.equal(view.jobs[0].status, status)
    assert.equal(view.results, undefined)
  }
})
test('Duplicate tabs, repeated requests, lost receipts and overlapping lists never retry a charge', async (t) => {
  for (const fail of [false, true]) {
    const f = fixture(
        t,
        fail
          ? {
              submit: () => {
                throw Error('Timeout')
              },
            }
          : {},
      ),
      one = submit()
    const first = f.run('Russ', one)
    await assert.rejects(f.run('Russ', one), { status: 409 })
    const status = fail ? 'uncertain' : 'queued'
    assert.equal((await first).jobs[0].status, status)
    const restart = f.again()
    assert.equal((await restart('Russ', one)).jobs[0].status, status)
    f.advance()
    await assert.rejects(restart('Danny', submit(2, 4)), { status: 409 })
    assert.equal(f.counts().posts, 1)
  }
})
test('Top-ups, insufficient funds, unexpected rates and any failed preflight stop before charging', async (t) => {
  for (const data of [
    { balance: { credits: 999, auto_topup: { enabled: true } } },
    { balance: { credits: 3, auto_topup: { enabled: false } } },
    {
      usage: [{ service_key: 'trace.advanced', rate: 5 }],
      balance: { credits: 50, auto_topup: { enabled: false } },
    },
    null,
  ]) {
    const f = fixture(t, {
      account: () => (data ? Response.json(data) : new Response('sensitive error', { status: 401 })),
    })
    await assert.rejects(f.run('Russ', submit()), (e) => !e.message.includes('sensitive'))
    assert.equal(f.counts().posts, 0)
  }
})
test('Office sessions are required. Private socket rejects unsafe permissions, works without a live key.', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/test-trace-')
  const socket = dir + '/trace.sock'
  const connector = traceClient(socket),
    db = clients(),
    store = openStore(':memory:')
  const f = fixture(t),
    server = connectorServer(f.run)
  const main = officeServer(store, 'https://test.invalid', {}, db, undefined, undefined, connector)
  t.after(() => {
    server.close()
    main.close()
    db.close()
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.deepEqual(await officeTrace(db, connector, 'Russ', list), { connected: false, jobs: [] })
  await assert.rejects(officeTrace(db, connector, 'Russ', submit()), { status: 503 })
  server.listen(socket)
  await once(server, 'listening')
  chmodSync(socket, 0o660)
  assert.equal(connector.available(), false)
  chmodSync(socket, 0o600)
  assert.equal(connector.available(), true)
  main.listen(0, '127.0.0.1')
  await once(main, 'listening')
  const req = await fetch('http://127.0.0.1:' + main.address().port + '/api/office/scout/trace', {
    method: 'POST',
    headers: { origin: 'https://test.invalid', 'content-type': 'application/json', 'x-russ-office': '1' },
    body: JSON.stringify(submit()),
  })
  assert.equal(req.status, 401)
  assert.equal(f.counts().posts, 0)
  db.exec(
    "INSERT INTO scout_sites(street,title,step,due,notes,done,actor,updated) VALUES('','1 Sample Ave, Testville','Follow up','','',0,'Russ','');INSERT INTO scout_research VALUES(1,'','{\"doNotContact\":true}')",
  )
  await assert.rejects(officeTrace(db, connector, 'Russ', submit()), { status: 409 })
  assert.equal(f.counts().posts, 0)
  const ok = await officeTrace(db, connector, 'Russ', submit(3, 4))
  assert.equal(ok.jobs[0].status, 'queued')
  assert.equal(f.counts().posts, 1)
})
