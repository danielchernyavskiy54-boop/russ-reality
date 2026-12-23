import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifyAccess } from '../deploy/idx/verify.mjs'

const permitted = { OriginatingSystemName: 'somo', MlgCanView: true, MlgCanUse: ['IDX'] }
const rows = (...value) => async () => Response.json({ value })

test('SOMO check asks for permissions only and never follows another page', async () => {
  let calls = 0
  const status = await verifyAccess('fixture', async (url, opts) => {
    calls++
    assert.equal(url.origin + url.pathname, 'https://api.mlsgrid.com/v2/Property')
    assert.equal(url.searchParams.get('$select'), 'OriginatingSystemName,MlgCanView,MlgCanUse')
    assert.equal(url.searchParams.get('$top'), '1')
    assert.equal(url.searchParams.has('$expand'), false)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.Authorization, 'Bearer fixture')
    return Response.json({ value: [permitted], '@odata.nextLink': 'https://example.invalid/' })
  })
  assert.equal(calls, 1)
  assert.equal(status, 'confirmed')
})

test('an empty or out-of-scope result cannot pass the SOMO check', async () => {
  assert.equal(await verifyAccess('fixture', rows()), 'empty')
  for (const change of [{ MlgCanView: false }, { MlgCanUse: ['VOW'] }, { MlgCanUse: 'IDX' }]) {
    assert.equal(await verifyAccess('fixture', rows({ ...permitted, ...change })), 'unconfirmed')
  }
  await assert.rejects(verifyAccess('fixture', rows({ ...permitted, OriginatingSystemName: 'other' })))
  await assert.rejects(verifyAccess('fixture', rows(permitted, permitted)))
  await assert.rejects(verifyAccess('fixture', async () => new Response('private error', { status: 403 })),
    { message: 'MLS Grid returned status 403' })
})
