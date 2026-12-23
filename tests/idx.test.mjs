import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, chmodSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  approvedImport,
  currentCover,
  currentListings,
  gridStore,
  preflight,
  reserveRequest,
  stageStatus,
  sync,
} from '../server/idx.mjs'
import { chooseCover, readCover, readPage } from '../server/idx-transport.mjs'
import jpeg from 'jpeg-js'

const image = jpeg.encode({ width: 1, height: 1, data: Buffer.from([0, 0, 0, 255]) }).data
const media = (key) => ({
  MediaCategory: 'Photo',
  MediaKey: key,
  MediaType: 'image/jpeg',
  Order: 1,
  MediaURL: 'https://media.mlsgrid.com/token=fictional&expires=0&id=fixture/images/' + key + '.jpeg',
})
const home = {
  OriginatingSystemName: 'somo',
  ListingKey: 'SOMKEY1',
  ListingId: 'SOM12345',
  ListOfficeName: 'Fictional test firm',
  ListOfficeEmail: 'test@example.invalid',
  City: 'Example',
  MlgCanUse: ['IDX'],
  MlgCanView: true,
  StandardStatus: 'Active',
  InternetAddressDisplayYN: true,
  InternetEntireListingDisplayYN: true,
  ListPrice: 100000,
  ModificationTimestamp: '2026-01-01T01:00:00.1234500Z',
  PrivateRemarks: 'never-retain-this',
  Media: [media('first')],
}
const later = '2026-01-01T01:00:00.1234599Z'
const page =
  (...value) =>
  async () => ({ value })
const secondPage =
  "https://api.mlsgrid.com/v2/Property?$filter=OriginatingSystemName%20eq%20'somo'%20and%20MlgCanView%20eq%20true&$expand=Media&$skip=50"
const shouldNotCall = () => assert.fail('Unexpected request')
function temp(t) {
  const dir = mkdtempSync(join(process.env.IDX_TEST_ROOT || tmpdir(), 'somo-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const hour = 3600000
const day = 24 * hour
const withCover = { getCover: async () => image }
const checkpoint = (db) => db.prepare('SELECT cursor,started,completed FROM replication').get()

test('an eight-day-old backup stays hidden before an empty delta and after restart or cursor reset', async (t) => {
  const dir = temp(t)
  const file = join(dir, 'idx.sqlite')
  const then = Date.now()
  let now = then
  t.mock.method(Date, 'now', () => now)
  stageStatus(dir)
  let db = gridStore(file)
  t.after(() => db.close())
  await sync(db, page(home), withCover)
  const last = checkpoint(db)
  db.close()
  now += 8 * day
  db = gridStore(file)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  const empty = t.mock.fn(page())
  await assert.rejects(sync(db, empty), /removal history/)
  assert.deepEqual(checkpoint(db), last)
  db.exec('UPDATE replication SET cursor=NULL')
  db.close()
  // Even correcting the wall clock cannot make a quarantined file safe.
  now = then + hour
  db = gridStore(file)
  for (const options of [{}, { rebuild: true }])
    await assert.rejects(sync(db, empty, options), /new, empty private database/)
  assert.equal(empty.mock.callCount(), 0)
  const status = stageStatus(dir)
  assert.equal(status.requiresReseed, true)
  assert.equal(status.lastComplete, new Date(then).toISOString())
  assert.equal(status.readable, false)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  // Even an approved operator should be stopped before credential access.
  const env = { SOMO_IDX_APPROVED: 'yes', CREDENTIALS_DIRECTORY: join(dir, 'does-not-exist') }
  for (const options of [{}, { initial: true }, { rebuild: true }, { initial: true, listingsOnly: true }])
    await assert.rejects(approvedImport(dir, env, options), /removal history/)
})

test('missing history or a lost cursor on a populated store cannot authorize a new first import', async (t) => {
  for (const reset of [
    'completed=NULL,started=NULL,cursor=NULL',
    'cursor=NULL',
    `completed=completed-${8 * day}`,
  ]) {
    const db = gridStore(':memory:')
    t.after(() => db.close())
    await sync(db, page(home), withCover)
    db.exec('UPDATE replication SET ' + reset)
    assert.deepEqual(currentListings(db), [])
    await assert.rejects(sync(db, shouldNotCall), /removal history/)
    await assert.rejects(sync(db, shouldNotCall, { rebuild: true }), /removal history/)
    assert.equal(currentCover(db, home.ListingKey), null)
  }
})

test('a backup missing the replication table is not mistaken for an empty first import', async (t) => {
  const dir = temp(t)
  const file = join(dir, 'idx.sqlite')
  stageStatus(dir)
  const original = gridStore(file)
  await sync(original, page(home), withCover)
  original.exec('DROP TABLE replication')
  original.close()
  const restored = gridStore(file)
  t.after(() => restored.close())
  const status = stageStatus(dir)
  assert.equal(status.lastComplete, null)
  assert.equal(status.requiresReseed, true)
  assert.equal(status.readable, false)
  await assert.rejects(sync(restored, shouldNotCall), /removal history/)
  assert.deepEqual(currentListings(restored), [])
  assert.equal(currentCover(restored, home.ListingKey), null)
})

test('a partial first import expires without ever acquiring verified history', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await assert.rejects(
    sync(
      db,
      async (url) => {
        if (url.searchParams.has('$skip')) throw Error('first import interrupted')
        return { value: [home], '@odata.nextLink': secondPage }
      },
      withCover,
    ),
    /first import interrupted/,
  )
  now += 7 * day
  await assert.rejects(sync(db, shouldNotCall), /removal history/)
  assert.equal(checkpoint(db).completed, null)
  assert.equal(checkpoint(db).cursor, null)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
})

test('a recent failed delta cannot extend the removal window, even with a saved continuation', async (t) => {
  const dir = temp(t)
  const file = join(dir, 'idx.sqlite')
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  stageStatus(dir)
  const db = gridStore(file)
  t.after(() => db.close())
  await sync(db, page(home))
  const last = checkpoint(db)
  now += 6 * day
  await assert.rejects(
    sync(db, async (url) => {
      if (url.searchParams.has('$skip')) throw Error('interrupted')
      return {
        value: [{ ...home, ModificationTimestamp: later }],
        '@odata.nextLink': url.href + '&$skip=500',
      }
    }),
    /interrupted/,
  )
  assert.equal(stageStatus(dir).resumablePages, 1)
  now += day
  await assert.rejects(sync(db, shouldNotCall), /removal history/)
  assert.equal(stageStatus(dir).resumablePages, 0)
  assert.equal(stageStatus(dir).requiresReseed, true)
  assert.deepEqual(checkpoint(db), last)
  assert.deepEqual(currentListings(db), [])
})

test('expiry during an empty response rolls back and permanently blocks the file', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await sync(db, page(home), withCover)
  const last = checkpoint(db)
  now += 7 * day - 1
  await assert.rejects(
    sync(db, async () => {
      now++
      return { value: [] }
    }),
    /removal history/,
  )
  assert.deepEqual(checkpoint(db), last)
  now = last.completed + hour
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  await assert.rejects(sync(db, shouldNotCall, { rebuild: true }), /removal history/)
})

test('first import, 12-hour cutoff, empty catch-up and incremental removal use the correct clocks', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  await sync(
    db,
    async (url) => {
      assert.match(url.searchParams.get('$filter'), /MlgCanView eq true/)
      return { value: [home] }
    },
    withCover,
  )
  const last = checkpoint(db)
  assert.equal(last.completed, now)
  assert.equal(last.cursor, home.ModificationTimestamp)
  now += 12 * hour - 1
  assert.equal(currentListings(db).length, 1)
  assert.ok(currentCover(db, home.ListingKey))
  now++
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  await sync(db, page())
  assert.equal(currentListings(db).length, 1)
  assert.equal(checkpoint(db).completed, now)
  assert.equal(checkpoint(db).cursor, last.cursor)
  now += 6 * day + 13 * hour
  await sync(db, async (url) => {
    assert.equal(
      url.searchParams.get('$filter'),
      "OriginatingSystemName eq 'somo' and ModificationTimestamp gt " + last.cursor,
    )
    return { value: [{ ...home, MlgCanView: false, ModificationTimestamp: later }] }
  })
  assert.equal(checkpoint(db).cursor, later)
  assert.equal(db.prepare('SELECT count(*) n FROM listings').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 0)
})

test('a failed page hides the store without committing changes to verified listings, covers or history', async (t) => {
  const dir = temp(t)
  const file = join(dir, 'idx.sqlite')
  stageStatus(dir)
  let db = gridStore(file)
  t.after(() => db.close())
  const other = { ...home, ListingKey: 'SOMKEY2', ListingId: 'SOM2', Media: [media('two')] }
  await sync(db, page(home, other), withCover)
  const last = checkpoint(db)
  const rows = () =>
    db.prepare('SELECT key,data,media_key FROM listings JOIN covers ON listing=key ORDER BY key').all()
  const before = rows()
  const delta = { ...home, ModificationTimestamp: later, ListPrice: 210000, Media: [media('new')] }
  await assert.rejects(
    sync(
      db,
      async (url) => {
        if (url.searchParams.has('$skip')) throw Error('page two failed')
        return { value: [delta, { ...other, MlgCanView: false }], '@odata.nextLink': secondPage }
      },
      withCover,
    ),
    /page two failed/,
  )
  assert.equal(db.isTransaction, false)
  assert.deepEqual(checkpoint(db), last)
  assert.deepEqual(rows(), before)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  db.close()
  const status = stageStatus(dir)
  assert.equal(status.lastComplete, new Date(last.completed).toISOString())
  assert.equal(status.readable, false)
  assert.equal(status.requiresReseed, false)
  db = gridStore(file)
  await sync(
    db,
    async (url) => {
      assert.ok(url.searchParams.has('$skip'))
      return { value: [] }
    },
    { getCover: shouldNotCall },
  )
  assert.deepEqual(
    currentListings(db).map((r) => r.price),
    [210000],
  )
  assert.equal(rows()[0].media_key, 'new')
  assert.equal(checkpoint(db).cursor, later)
})

test('a SQLite failure at the final checkpoint rolls back withdrawals and image deletion together', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page(home), withCover)
  const last = checkpoint(db)
  db.exec(`CREATE TRIGGER fail_finish BEFORE UPDATE OF completed ON replication
    BEGIN SELECT RAISE(ABORT, 'checkpoint failed'); END`)
  const removal = page({ ...home, MlgCanView: false, ModificationTimestamp: later })
  await assert.rejects(sync(db, removal), /checkpoint failed/)
  assert.equal(db.isTransaction, false)
  assert.deepEqual(checkpoint(db), last)
  assert.equal(db.prepare('SELECT count(*) n FROM listings').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 1)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  db.exec('DROP TRIGGER fail_finish')
  await sync(db, removal)
  assert.equal(checkpoint(db).cursor, later)
  assert.equal(db.prepare('SELECT count(*) n FROM listings').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 0)
})

test('owner-only staging file, approval and first-import guards work without network access', async (t) => {
  const dir = temp(t)
  const root = join(dir, 'private')
  const initial = stageStatus(root)
  assert.equal(initial.integrity, 'ok')
  assert.equal(initial.readable, false)
  assert.equal(statSync(root).mode & 0o777, 0o700)
  const file = join(root, 'idx.sqlite')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  await assert.rejects(approvedImport(root, {}), /Approved/)
  const env = { SOMO_IDX_APPROVED: 'yes', CREDENTIALS_DIRECTORY: dir }
  writeFileSync(join(dir, 'mls-grid-token'), 'fake-token', { mode: 0o600 })
  await assert.rejects(approvedImport(root, env), /initial import/)
  chmodSync(file, 0o644)
  assert.throws(() => stageStatus(root), /permissions/)
  chmodSync(file, 0o600)
  symlinkSync(root, join(dir, 'alias'))
  assert.throws(() => stageStatus(join(dir, 'alias')), /owner-only/)
  chmodSync(root, 0o755)
  assert.throws(() => stageStatus(root), /owner-only/)
})

test('the private preflight reads credentials and checks the store without syncing or exposing the token', (t) => {
  const dir = temp(t)
  const root = join(dir, 'private')
  const env = { CREDENTIALS_DIRECTORY: dir }
  const credential = join(dir, 'mls-grid-token')
  t.mock.method(globalThis, 'fetch', shouldNotCall)
  assert.throws(() => preflight(root, {}), /credential/)
  writeFileSync(credential, 'two words', { mode: 0o600 })
  assert.throws(() => preflight(root, env), /invalid server credential/)
  writeFileSync(credential, 'fictional-stage-secret')
  const before = stageStatus(root)
  assert.deepEqual(preflight(root, env), { credentialLoaded: true, ...before })
  assert.deepEqual(stageStatus(root), before)
  assert.ok(!readFileSync(join(root, 'idx.sqlite')).includes('fictional-stage-secret'))
})

test('property and image requests are separate and do not follow redirects', async () => {
  const link = new URL('https://api.mlsgrid.com/v2/Property')
  link.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and MlgCanView eq true")
  const result = await readPage(link, 'fake-token', async (url, opts) => {
    assert.equal(url.href, link.href)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.Authorization, 'Bearer fake-token')
    assert.equal(opts.headers['Accept-Encoding'], 'gzip, deflate')
    return Response.json({ value: [home] })
  })
  assert.deepEqual(result.value, [home])
  const signed = media('photo').MediaURL
  const body = await readCover(signed, async (url, opts) => {
    assert.equal(url, signed)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.headers.Authorization, undefined)
    return new Response(image, { headers: { 'Content-Type': 'image/jpeg' } })
  })
  assert.deepEqual(body, image)
  for (const bad of [
    'https://example.invalid/',
    'http://media.mlsgrid.com/image.jpeg',
    'https://media.mlsgrid.com.invalid/image.jpeg',
    'https://user@media.mlsgrid.com/image.jpeg',
    signed + '#x',
  ]) {
    await assert.rejects(readCover(bad, shouldNotCall), /image address/)
    await assert.rejects(readPage(bad, 'fake-token', shouldNotCall), /pagination/)
  }
  await assert.rejects(
    readCover(signed, async () => new Response('no', { status: 429 })),
    /429/,
  )
  await assert.rejects(
    readCover(signed, async () => new Response('<html>')),
    /type or size/,
  )
  await assert.rejects(
    readCover(signed, async () => new Response('bad', { headers: { 'content-type': 'image/jpeg' } })),
    /photo/,
  )
  await assert.rejects(
    readCover(
      signed,
      async () =>
        new Response(image, { headers: { 'content-type': 'image/jpeg', 'content-length': '99999999' } }),
    ),
    /size/,
  )
  assert.equal(
    chooseCover([
      { ...media('private'), Permission: 'Private' },
      { ...media('doc'), MediaCategory: 'Document' },
      { ...media('denied'), MlgCanView: false },
      { ...media('vow'), MlgCanUse: ['VOW'] },
    ]),
    null,
  )
})

test('a price change reuses the image, a replacement purges it and a withdrawal deletes both', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const file = join(dir, 'idx.sqlite')
  const db = gridStore(file)
  const calls = []
  const options = {
    getCover: async (url) => {
      calls.push(url)
      return image
    },
  }
  await sync(
    db,
    async (url) => {
      assert.equal(url.searchParams.get('$expand'), 'Media')
      assert.match(url.searchParams.get('$filter'), /MlgCanView eq true/)
      return { value: [home] }
    },
    options,
  )
  assert.equal(currentListings(db)[0].number, '12345')
  assert.deepEqual(Buffer.from(currentCover(db, home.ListingKey)), image)
  const when = db.prepare('SELECT completed FROM replication').get().completed
  assert.equal(currentCover(db, home.ListingKey, when + 12 * 3600000), null)
  const newPrice = {
    ...home,
    ListPrice: 220000,
    Media: [{ ...media('first'), MediaURL: media('new-signature').MediaURL }],
  }
  await sync(db, page(newPrice), options)
  assert.equal(currentListings(db)[0].price, 220000)
  assert.deepEqual(calls, [media('first').MediaURL])
  const second = { ...media('second'), Order: 2, PreferredPhotoYN: true }
  await sync(db, page({ ...home, Media: [media('first'), second] }), options)
  assert.deepEqual(calls, [media('first').MediaURL, second.MediaURL])
  assert.equal(db.prepare('SELECT media_key FROM covers').get().media_key, 'second')
  const fileData = readFileSync(file)
  for (const secret of [home.PrivateRemarks, 'media.mlsgrid.com', 'token=fictional'])
    assert.equal(fileData.includes(secret), false)
  await sync(
    db,
    page({
      OriginatingSystemName: 'somo',
      ListingKey: home.ListingKey,
      ModificationTimestamp: later,
      MlgCanView: false,
    }),
    options,
  )
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 0)
  db.close()
  assert.equal(stageStatus(dir).listings, 0)
  assert.equal(readFileSync(file).includes(image), false)
})

test('failed import stays hidden across restart and resumes at the saved page without recopying photos', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const path = join(dir, 'idx.sqlite')
  let db = gridStore(path)
  const options = { getCover: async () => image }
  await assert.rejects(
    sync(
      db,
      async (url) => {
        if (url.searchParams.has('$skip')) throw Error('offline')
        return { value: [home], '@odata.nextLink': secondPage }
      },
      options,
    ),
    /offline/,
  )
  db.close()
  assert.equal(stageStatus(dir).resumablePages, 1)
  db = gridStore(path)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  const excluded = {
    ...home,
    ListingKey: 'SOMKEY2',
    ModificationTimestamp: later,
    InternetAddressDisplayYN: false,
  }
  await sync(
    db,
    async (url) => {
      assert.equal(url.href, new URL(secondPage).href)
      return { value: [excluded] }
    },
    { getCover: shouldNotCall },
  )
  assert.equal(currentListings(db).length, 1)
  assert.deepEqual(Buffer.from(currentCover(db, home.ListingKey)), image)
  await sync(
    db,
    async (url) => {
      assert.equal(
        url.searchParams.get('$filter'),
        "OriginatingSystemName eq 'somo' and ModificationTimestamp gt " + later,
      )
      return { value: [] }
    },
    options,
  )
  await sync(db, page({ ...home, InternetEntireListingDisplayYN: false }), options)
  assert.equal(currentCover(db, home.ListingKey), null)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 0)
  db.close()
  assert.equal(stageStatus(dir).resumablePages, 0)
})

test('interrupted media processing preserves completed images, stale media never leaks during a failed delta', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const second = { ...home, ListingKey: 'SOMKEY2', ListingId: 'SOM2', Media: [media('two')] }
  const source = page(home, second)
  const count = []
  await assert.rejects(
    sync(db, source, {
      getCover: async (url) => {
        count.push(url)
        if (count.length === 2) throw Error('offline')
        return image
      },
    }),
    /offline/,
  )
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  await sync(db, source, {
    getCover: async (url) => {
      count.push(url)
      return image
    },
  })
  assert.deepEqual(count, [media('first').MediaURL, media('two').MediaURL, media('two').MediaURL])
  assert.equal(currentListings(db).length, 2)
  await assert.rejects(
    sync(db, async () => {
      assert.equal(currentCover(db, home.ListingKey), null)
      throw Error('offline')
    }),
    /offline/,
  )
  assert.equal(currentCover(db, home.ListingKey), null)
  await sync(db, page(second), { rebuild: true, getCover: shouldNotCall })
  assert.equal(currentListings(db).length, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM covers').get().n, 1)
  assert.equal(currentCover(db, home.ListingKey), null)
})

test('rolling request and byte limits plus one-hour photo cooldown survive restarts', (t) => {
  const dir = temp(t)
  const path = join(dir, 'budget.sqlite')
  const now = Date.now()
  let db = gridStore(path)
  reserveRequest(db, 'media-key', now)
  db.close()
  db = gridStore(path)
  t.after(() => db.close())
  assert.throws(() => reserveRequest(db, 'media-key', now + 3599999), /fresh MLS photo/)
  reserveRequest(db, 'media-key', now + 3600000)(image.length)
  assert.equal(db.prepare('SELECT count(*) n FROM attempts').get().n, 0)
  const m = Math.floor(now / 60000)
  for (const [bucket, n, bytes] of [
    [m, 7200, 0],
    [m, 1, 4e9],
    [m - 61, 40000, 0],
    [m - 61, 1, 60e9],
  ]) {
    db.exec('DELETE FROM usage')
    db.prepare('INSERT INTO usage VALUES(?,?,?)').run(bucket, n, bytes)
    assert.throws(() => reserveRequest(db, null, now), /budget/)
  }
  reserveRequest(db, null, now + 1441 * 60000)(1000)
  assert.equal(db.prepare('SELECT sum(bytes) n FROM usage').get().n, 1000)
})

test('the --initial --listings-only CLI runs a Property-only import with a synthetic credential', (t) => {
  const dir = temp(t)
  const data = join(dir, 'private')
  const mock = join(dir, 'offline.mjs')
  writeFileSync(join(dir, 'mls-grid-token'), 'fixture-only', { mode: 0o600 })
  writeFileSync(
    mock,
    `let calls = 0
    globalThis.fetch = async (url) => {
      if (++calls > 1 || url.origin + url.pathname !== 'https://api.mlsgrid.com/v2/Property' ||
          url.searchParams.has('$expand')) throw Error('Unexpected request')
      return Response.json({ value: [${JSON.stringify(home)}] })
    }
    process.on('exit', () => { if (calls !== 1) process.exitCode = 1 })`,
  )
  const cli = fileURLToPath(new URL('../server/idx.mjs', import.meta.url))
  const result = spawnSync(
    process.execPath,
    ['--import', pathToFileURL(mock).href, cli, '--initial', '--listings-only'],
    {
      env: { CREDENTIALS_DIRECTORY: dir, SOMO_IDX_APPROVED: 'yes', IDX_PRIVATE_DIR: data },
      encoding: 'utf8',
      timeout: 15000,
    },
  )
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /downloaded: 0/)
  assert.equal(stageStatus(data).listings, 1)
  assert.equal(stageStatus(data).photos, 0)
})

test('listings-only import, delta and removal ignore even eligible photos and only charge Property calls', async (t) => {
  const dir = temp(t)
  const data = join(dir, 'data')
  const env = { SOMO_IDX_APPROVED: 'yes', CREDENTIALS_DIRECTORY: dir }
  writeFileSync(join(dir, 'mls-grid-token'), 'fixture-only', { mode: 0o600 })
  const calls = []
  const other = { ...home, ListingKey: 'SOM2', ListingId: 'SOM2', ModificationTimestamp: later }
  let continuation
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(new URL(url).pathname)
    assert.equal(url.origin + url.pathname, 'https://api.mlsgrid.com/v2/Property')
    assert.equal(opts.headers.Authorization, 'Bearer fixture-only')
    assert.equal(url.searchParams.has('$expand'), false)
    assert.doesNotMatch(url.searchParams.get('$select'), /Media/i)
    assert.equal(url.searchParams.get('$top'), '500')
    if (calls.length === 1) {
      assert.match(url.searchParams.get('$filter'), /MlgCanView eq true/)
      continuation = url.href + '&$skiptoken=opaque%2Bvalue'
      return Response.json({ value: [home], '@odata.nextLink': continuation })
    }
    if (calls.length === 2) {
      assert.equal(url.href, continuation)
      return Response.json({ value: [other] })
    }
    assert.equal(
      url.searchParams.get('$filter'),
      "OriginatingSystemName eq 'somo' and ModificationTimestamp gt " + later,
    )
    return Response.json({
      value: [{ ...home, MlgCanView: false, ModificationTimestamp: '2026-01-02T00:00:00Z' }],
    })
  })
  const mode = { listingsOnly: true }
  await assert.rejects(approvedImport(data, {}, { ...mode, initial: true }), /Approved/)
  await assert.rejects(approvedImport(data, env, mode), /initial import/)
  assert.deepEqual(await approvedImport(data, env, { ...mode, initial: true }), {
    processed: 2,
    pages: 2,
    downloaded: 0,
  })
  assert.equal(stageStatus(data).listings, 2)
  assert.equal(stageStatus(data).photos, 0)
  assert.deepEqual(await approvedImport(data, env, mode), { processed: 1, pages: 1, downloaded: 0 })
  assert.deepEqual(calls, Array(3).fill('/v2/Property'))
  const file = join(data, 'idx.sqlite')
  const db = gridStore(file)
  t.after(() => db.close())
  assert.deepEqual(
    currentListings(db).map((row) => row.number),
    ['2'],
  )
  assert.equal(db.prepare('SELECT sum(requests) n FROM usage').get().n, 3)
  for (const table of ['covers', 'downloads', 'attempts', 'transfer', 'incoming'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
  const raw = readFileSync(file)
  for (const secret of ['fixture-only', 'media.mlsgrid.com', 'token=fictional', home.PrivateRemarks])
    assert.equal(raw.includes(secret), false)
})

test('a listings-only retry cannot switch modes or follow an expanded continuation after restart', async (t) => {
  const file = join(temp(t), 'idx.sqlite')
  const mode = { listingsOnly: true, getCover: shouldNotCall }
  let db = gridStore(file)
  const next = secondPage.replace('&$expand=Media&$skip=50', '&$skiptoken=opaque')
  await assert.rejects(
    sync(
      db,
      async (url) => {
        assert.equal(url.searchParams.has('$expand'), false)
        if (url.searchParams.has('$skiptoken')) throw Error('interrupted')
        return { value: [home], '@odata.nextLink': next }
      },
      mode,
    ),
    /interrupted/,
  )
  db.close()
  db = gridStore(file)
  t.after(() => db.close())
  await assert.rejects(sync(db, shouldNotCall, withCover), /different photo setting/)
  db.prepare('UPDATE transfer SET next=?').run(secondPage)
  await assert.rejects(sync(db, shouldNotCall, mode), /pagination/)
  assert.equal(checkpoint(db).completed, null)
  assert.deepEqual(currentListings(db), [])
  db.prepare('UPDATE transfer SET next=?').run(next)
  const result = await sync(
    db,
    async (url) => {
      assert.equal(url.href, new URL(next).href)
      return { value: [] }
    },
    mode,
  )
  assert.deepEqual(result, { processed: 0, pages: 1, downloaded: 0 })
  assert.equal(currentListings(db).length, 1)
  assert.equal(currentCover(db, home.ListingKey), null)
})

test('listings-only rejects a provider expansion before saving the page or requesting another one', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page(home))
  const last = checkpoint(db)
  const getPage = t.mock.fn(async () => ({
    value: [{ ...home, ModificationTimestamp: later }],
    '@odata.nextLink': secondPage.replace('$expand', '%24expand'),
  }))
  await assert.rejects(sync(db, getPage, { listingsOnly: true, getCover: shouldNotCall }), /pagination/)
  assert.equal(getPage.mock.callCount(), 1)
  assert.equal(db.prepare('SELECT count(*) n FROM incoming').get().n, 0)
  assert.deepEqual(checkpoint(db), last)
  assert.deepEqual(currentListings(db), [])
})

test('an older interrupted photo import cannot be resumed as listings-only even with an opaque link', async (t) => {
  const file = join(temp(t), 'idx.sqlite')
  let db = gridStore(file)
  await assert.rejects(
    sync(
      db,
      async () => {
        throw Error('interrupted')
      },
      withCover,
    ),
    /interrupted/,
  )
  db.exec('ALTER TABLE transfer DROP COLUMN media')
  db.prepare('UPDATE transfer SET next=?').run(
    secondPage.replace('&$expand=Media&$skip=50', '&$skiptoken=opaque'),
  )
  db.close()
  db = gridStore(file)
  t.after(() => db.close())
  await assert.rejects(sync(db, shouldNotCall, { listingsOnly: true }), /different photo setting/)
  assert.equal(checkpoint(db).completed, null)
  assert.equal((await sync(db, page(home), withCover)).downloaded, 1)
})

test('staging credential stays on the API side through a complete simulated import and deletion', async (t) => {
  const dir = temp(t)
  const data = join(dir, 'data')
  const env = { SOMO_IDX_APPROVED: 'yes', CREDENTIALS_DIRECTORY: dir }
  writeFileSync(join(dir, 'mls-grid-token'), 'fictional-secret\n', { mode: 0o600 })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(new URL(url).hostname)
    if (calls.length === 2) {
      assert.equal(url, media('first').MediaURL)
      assert.equal(opts.headers.Authorization, undefined)
      return new Response(image, { headers: { 'Content-Type': 'image/jpeg' } })
    }
    assert.equal(opts.headers.Authorization, 'Bearer fictional-secret')
    if (calls.length === 1) return Response.json({ value: [home] })
    assert.equal(
      url.searchParams.get('$filter'),
      "OriginatingSystemName eq 'somo' and ModificationTimestamp gt " + home.ModificationTimestamp,
    )
    return Response.json({ value: [{ ...home, MlgCanView: false, ModificationTimestamp: later }] })
  })
  assert.equal((await approvedImport(data, env, { initial: true })).downloaded, 1)
  assert.equal(stageStatus(data).photos, 1)
  assert.equal((await approvedImport(data, env)).downloaded, 0)
  assert.deepEqual(calls, ['api.mlsgrid.com', 'media.mlsgrid.com', 'api.mlsgrid.com'])
  const status = stageStatus(data)
  assert.equal(status.listings, 0)
  assert.equal(status.photos, 0)
  const raw = readFileSync(join(data, 'idx.sqlite'))
  assert.ok(!raw.includes('fictional-secret') && !raw.includes('media.mlsgrid.com'))
})
