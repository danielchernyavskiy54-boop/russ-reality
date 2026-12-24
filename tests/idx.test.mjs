import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, chmodSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  approvedImport,
  currentCover,
  currentListings,
  currentPhoto,
  currentRefresh,
  fillWebDetails,
  finishQueued,
  downloadQueued,
  gridStore,
  preflight,
  reserveRequest,
  stageStatus,
  sync,
} from '../server/idx.mjs'
import { chooseCover, choosePhotos, readCover, readPage } from '../server/idx-transport.mjs'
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
const withGallery = { ...withCover, allPhotos: true }
const gallery = (db) =>
  db
    .prepare('SELECT media_key FROM gallery ORDER BY listing,position')
    .all()
    .map((row) => row.media_key)
const withWindow = (dir, now = Date.now()) => ({
  SOMO_IDX_APPROVED: 'yes',
  CREDENTIALS_DIRECTORY: dir,
  SOMO_IDX_WINDOW_START: new Date(now - hour).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  SOMO_IDX_WINDOW_END: new Date(now + hour).toISOString().replace(/\.\d{3}Z$/, 'Z'),
})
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

test('only the hourly byte allowance excludes completed photos, while calls and daily bytes remain capped', (t) => {
  const file = join(temp(t), 'budget.sqlite')
  const now = Date.now()
  let db = gridStore(file)
  for (let n = 0; n < 400; n++) reserveRequest(db, 'photo-' + n, now)(10000000)
  db.close()
  db = gridStore(file)
  t.after(() => db.close())
  reserveRequest(db, null, now)(1000)
  assert.equal(db.prepare('SELECT sum(bytes) n FROM usage').get().n, 4000001000)
  db.exec('UPDATE usage SET requests=7200')
  assert.throws(() => reserveRequest(db, 'one-more', now), /budget/)
  db.exec('UPDATE usage SET requests=401')
  db.prepare('INSERT INTO usage VALUES(?,1,?)').run(Math.floor(now / 60000) - 70, 56e9)
  assert.throws(() => reserveRequest(db, 'one-more', now), /budget/)
  reserveRequest(db, null, now + 1441 * 60000)(1500)
  assert.equal(db.prepare('SELECT count(*) n FROM photo_usage').get().n, 0)
})

test('data grace never exempts a photo, resets old usage or erases a reservation after restart', (t) => {
  const file = join(temp(t), 'grace.sqlite')
  const now = Date.now()
  const minute = Math.floor(now / 60000)
  let db = gridStore(file)
  db.prepare('INSERT INTO usage VALUES(?,39999,5000)').run(minute - 90)
  reserveRequest(db, null, now, true)(1000)
  reserveRequest(db, null, now, true)
  assert.throws(() => reserveRequest(db, 'no-grace', now), /budget/)
  db.close()
  db = gridStore(file)
  t.after(() => db.close())
  reserveRequest(db, 'permitted', now, true)(image.length)
  assert.throws(() => reserveRequest(db, 'beyond-limit', now, true), /budget/)
  assert.equal(db.prepare('SELECT sum(requests) n FROM usage').get().n, 40002)
  assert.equal(db.prepare('SELECT sum(requests) n FROM grace_usage').get().n, 2)
  db.prepare('UPDATE usage SET requests=1, bytes=? WHERE minute=?').run(60e9, minute - 90)
  reserveRequest(db, null, now, true)(50)
  assert.throws(() => reserveRequest(db, 'daily-bytes', now, true), /budget/)
  reserveRequest(db, null, now + 1441 * 60000)(10)
  assert.equal(db.prepare('SELECT count(*) n FROM grace_usage').get().n, 0)
})

test('separate signed file transfers keep their own budget, independent of API grace', (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const now = Date.now()
  const minute = Math.floor(now / 60000)
  db.prepare('INSERT INTO usage VALUES(?,40000,60000000000)').run(minute - 90)
  reserveRequest(db, 'file-one', now, false, true)(image.length)
  reserveRequest(db, 'file-two', now, true, true)
  assert.throws(() => reserveRequest(db, 'file-two', now, false, true), /fresh MLS photo/)
  assert.throws(() => reserveRequest(db, null, now, false, true), /budget/)
  assert.equal(db.prepare('SELECT sum(requests) n FROM usage').get().n, 40000)
  assert.equal(db.prepare('SELECT sum(requests) n FROM media_transfers').get().n, 2)
  db.exec('UPDATE media_transfers SET requests=7200')
  assert.throws(() => reserveRequest(db, 'file-three', now, true, true), /budget/)
  reserveRequest(db, 'file-three', now + 61 * 60000, false, true)(image.length)
})

test('only explicit, time-bounded data grace permits a queued update above normal limits', async (t) => {
  const dir = temp(t)
  const data = join(dir, 'private')
  const env = { ...withWindow(dir), SOMO_IDX_DATA_GRACE: 'yes' }
  writeFileSync(join(dir, 'mls-grid-token'), 'fixture-only', { mode: 0o600 })
  stageStatus(data)
  const db = gridStore(join(data, 'idx.sqlite'))
  await sync(db, page(home), { queuePhotos: true })
  db.prepare('INSERT INTO usage VALUES(?,40000,100)').run(Math.floor(Date.now() / 60000) - 90)
  db.close()
  const opts = { queuePhotos: true }
  const mock = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.hostname, 'api.mlsgrid.com')
    assert.match(url.searchParams.get('$filter'), /ModificationTimestamp gt/)
    return Response.json({ value: [{ ...home, MlgCanView: false }] })
  })
  for (const override of [
    { SOMO_IDX_WINDOW_START: undefined, SOMO_IDX_WINDOW_END: undefined },
    { SOMO_IDX_WINDOW_START: new Date(Date.now() - 48 * hour).toISOString().slice(0, 19) + 'Z' },
    { SOMO_IDX_WINDOW_END: env.SOMO_IDX_WINDOW_START },
  ])
    await assert.rejects(approvedImport(data, { ...env, ...override }, opts), /confirmed MLS Grid window/)
  await assert.rejects(approvedImport(data, withWindow(dir), opts), /budget/)
  assert.equal(mock.mock.callCount(), 0)
  assert.equal((await approvedImport(data, env, opts)).processed, 1)
  assert.equal(mock.mock.callCount(), 1)
  assert.equal(stageStatus(data).listings, 0)
  assert.equal(stageStatus(data).localUsage[1].calls, 40001)
})

test('a cold restart can use the last available calls, with no fixed holdback for galleries', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const file = join(dir, 'idx.sqlite')
  const minute = Math.floor(Date.now() / 60000)
  let db = gridStore(file)
  await sync(db, page(home), { queuePhotos: true })
  const last = checkpoint(db)
  db.prepare('INSERT INTO usage VALUES(?,39998,1500)').run(minute - 90)
  db.close()
  const before = stageStatus(dir)
  assert.equal(before.refreshBefore, new Date(last.started + 12 * hour).toISOString())
  const daily = before.localUsage.find((w) => w.minutes === 1440)
  assert.equal(daily.calls, 39998)
  assert.equal(daily.firstRelease, new Date((minute - 90 + 1441) * 60000).toISOString())
  db = gridStore(file)
  t.after(() => db.close())
  const result = await downloadQueued(
    db,
    async () => {
      reserveRequest(db, null)(1700)
      return { value: [home] }
    },
    async (_, key) => {
      reserveRequest(db, key)(image.length)
      return image
    },
    1,
    shouldNotCall,
  )
  assert.equal(result.downloaded, 1)
  assert.deepEqual(checkpoint(db), last)
  assert.equal(stageStatus(dir).localUsage[1].calls, 40000)
  assert.throws(() => reserveRequest(db, null), /budget/)
})

test('a bounded batch waits for a rolling slot without holding a lock, polling or retrying 429', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  let now = Math.floor(Date.now() / 60000) * 60000
  t.mock.method(Date, 'now', () => now)
  const item = { ...home, Media: [media('a'), media('b')] }
  await sync(db, page(item), { queuePhotos: true })
  const initial = checkpoint(db)
  const bucket = Math.floor(now / 60000)
  db.prepare('INSERT INTO usage VALUES(?,39999,500)').run(bucket - 1439)
  const sent = []
  const query = async () => {
    reserveRequest(db, null)(1500)
    sent.push('lookup')
    return { value: [item] }
  }
  const photo = async (_, key) => {
    reserveRequest(db, key)(image.length)
    sent.push(key)
    return image
  }
  const result = await downloadQueued(db, query, photo, 1, async (delay) => {
    assert.equal(db.isTransaction, false)
    assert.equal(delay, 120000)
    assert.deepEqual(sent, ['lookup'])
    now += delay
  })
  assert.equal(result.downloaded, 1)
  assert.deepEqual(sent, ['lookup', 'a'])
  assert.deepEqual(checkpoint(db), initial)
  let attempts = 0
  await assert.rejects(
    downloadQueued(
      db,
      query,
      async () => {
        attempts++
        throw Error('MLS Grid returned status 429')
      },
      1,
      shouldNotCall,
    ),
    /429/,
  )
  assert.equal(attempts, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM photo_queue').get().n, 1)
})

test('no wait crosses a signed link expiry or the 12-hour freshness boundary', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const now = Date.now()
  const minute = Math.floor(now / 60000)
  await sync(db, page(home), { queuePhotos: true })
  const initial = checkpoint(db)
  db.prepare('INSERT INTO usage VALUES(?,40000,1500)').run(minute - 1360)
  await assert.rejects(
    downloadQueued(
      db,
      page(home),
      async (_, key) => {
        reserveRequest(db, key, now)
        assert.fail('file would be expired')
      },
      1,
      shouldNotCall,
    ),
    /budget/,
  )
  db.prepare('UPDATE usage SET minute=?').run(minute - 60)
  await assert.rejects(
    downloadQueued(
      db,
      () => {
        reserveRequest(db, null, now)
        assert.fail('listing would be stale')
      },
      shouldNotCall,
      1,
      shouldNotCall,
    ),
    /budget/,
  )
  assert.deepEqual(checkpoint(db), initial)
  assert.equal(db.prepare('SELECT count(*) n FROM attempts').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) n FROM photo_queue').get().n, 1)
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

test('the --initial --all-photos CLI requests every permitted photo, with credentials only on Property', (t) => {
  const dir = temp(t)
  const data = join(dir, 'private')
  const mock = join(dir, 'gallery.mjs')
  const record = { ...home, Media: [media('a'), media('b'), { ...media('hidden'), Permission: 'Private' }] }
  writeFileSync(join(dir, 'mls-grid-token'), 'fixture-only', { mode: 0o600 })
  writeFileSync(
    mock,
    `
    const record = ${JSON.stringify(record)}
    let calls = 0
    globalThis.fetch = async (url, opts) => {
      if (++calls === 1) {
        if (url.hostname !== 'api.mlsgrid.com' || url.searchParams.get('$expand') !== 'Media' ||
            opts.headers.Authorization !== 'Bearer fixture-only') throw Error('Unexpected API request')
        return Response.json({ value: [record] })
      }
      if (calls > 3 || opts.headers.Authorization || url !== record.Media[calls - 2].MediaURL)
        throw Error('Unexpected image request')
      return new Response(Buffer.from('${image.toString('base64')}', 'base64'), { headers: { 'content-type': 'image/jpeg' } })
    }
    process.on('exit', () => { if (calls !== 3) process.exitCode = 1 })
  `,
  )
  const cli = fileURLToPath(new URL('../server/idx.mjs', import.meta.url))
  const result = spawnSync(
    process.execPath,
    ['--import', pathToFileURL(mock).href, cli, '--initial', '--all-photos'],
    {
      env: { ...withWindow(dir), IDX_PRIVATE_DIR: data },
      encoding: 'utf8',
      timeout: 15000,
    },
  )
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /downloaded: 2/)
  assert.doesNotMatch(result.stdout + result.stderr, /fixture-only|media\.mlsgrid\.com|Fictional test firm/)
  assert.equal(stageStatus(data).photos, 2)
  const db = gridStore(join(data, 'idx.sqlite'))
  t.after(() => db.close())
  assert.deepEqual(gallery(db), ['a', 'b'])
  assert.equal(db.prepare('SELECT sum(requests) n FROM usage').get().n, 3)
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

test('full galleries keep one ordered copy of each eligible photo and no private media or signed links', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const file = join(dir, 'idx.sqlite')
  const db = gridStore(file)
  t.after(() => db.close())
  const source = [
    { ...media('last'), Order: 3 },
    { ...media('primary'), PreferredPhotoYN: true, Order: 4 },
    media('first'),
    media('first'),
    media('conflict'),
    { ...media('conflict'), Permission: 'Private' },
    { ...media('private'), MlgCanView: false },
    { ...media('for-vow'), MlgCanUse: ['VOW'] },
    { ...media('document'), MediaCategory: 'Document' },
    { ...media('tour'), MediaType: 'video/mp4' },
    { ...media('unsafe'), MediaURL: 'https://example.invalid/private' },
  ]
  const calls = []
  const opts = {
    allPhotos: true,
    getCover: async (url, key) => {
      assert.equal(url, media(key).MediaURL)
      calls.push(key)
      return image
    },
  }
  const result = await sync(
    db,
    async (url) => {
      assert.equal(url.searchParams.get('$expand'), 'Media')
      assert.equal(url.searchParams.get('$top'), '10')
      return {
        value: [
          { ...home, Media: source },
          { ...home, ListingKey: 'no-photo', Media: [] },
          { ...home, ListingKey: 'hidden', InternetEntireListingDisplayYN: false, Media: [media('hidden')] },
        ],
      }
    },
    opts,
  )
  assert.equal(result.downloaded, 3)
  assert.deepEqual(calls, ['primary', 'first', 'last'])
  assert.deepEqual(gallery(db), calls)
  assert.deepEqual(currentCover(db, home.ListingKey), image)
  assert.deepEqual(currentPhoto(db, home.ListingKey, 2), { bytes: image, contentType: 'image/jpeg' })
  assert.equal(currentPhoto(db, home.ListingKey, 3), null)
  assert.equal(currentPhoto(db, home.ListingKey, 1, checkpoint(db).completed + 12 * hour), null)
  const status = stageStatus(dir)
  assert.equal(status.photos, 3)
  assert.equal(status.listings, 2)
  assert.equal(status.listingsWithPhotos, 1)
  assert.equal(status.stagedPhotos, 0)
  assert.equal(status.pendingMode, null)
  const raw = readFileSync(file)
  for (const secret of [
    'media.mlsgrid.com',
    'token=fictional',
    'example.invalid/private',
    home.PrivateRemarks,
  ])
    assert.equal(raw.includes(secret), false)
})

test('gallery deltas reuse and reorder existing files, purge lost permissions and withdraw whole listings', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const listing = { ...home, Media: [media('a'), media('b'), media('c')] }
  await sync(db, page(listing), withGallery)
  for (const mode of [withCover, { listingsOnly: true }])
    await assert.rejects(sync(db, shouldNotCall, mode), /different photo setting/)
  const calls = []
  const opts = {
    allPhotos: true,
    getCover: async (_, key) => {
      calls.push(key)
      return image
    },
  }
  await sync(
    db,
    async (url) => {
      assert.match(url.searchParams.get('$filter'), /ModificationTimestamp gt/)
      assert.doesNotMatch(url.searchParams.get('$filter'), /MlgCanView|StandardStatus/)
      return {
        value: [
          {
            ...listing,
            ModificationTimestamp: later,
            Media: [
              { ...media('c'), MediaURL: media('new-signature').MediaURL },
              { ...media('b'), Permission: 'Private' },
              media('d'),
              media('a'),
            ],
          },
        ],
      }
    },
    opts,
  )
  assert.deepEqual(calls, ['d'])
  assert.deepEqual(gallery(db), ['c', 'd', 'a'])
  assert.equal(db.prepare("SELECT 1 FROM downloads WHERE media_key='b'").get(), undefined)
  await sync(db, page({ ...listing, MlgCanView: false }), { allPhotos: true, getCover: shouldNotCall })
  assert.deepEqual(gallery(db), [])
  assert.deepEqual(currentListings(db), [])
  assert.equal(db.prepare('SELECT count(*) n FROM downloads').get().n, 0)
})

test('a partial gallery survives restart, refuses mode changes and only requests unfinished images', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const file = join(dir, 'idx.sqlite')
  let db = gridStore(file)
  const listing = { ...home, Media: [media('a'), media('b'), media('c')] }
  const prior = checkpoint(db)
  const calls = []
  const opts = {
    allPhotos: true,
    getCover: async (_, key) => {
      calls.push(key)
      if (calls.length === 2) throw Error('connection interrupted')
      return image
    },
  }
  await assert.rejects(sync(db, page(listing), opts), /interrupted/)
  db.close()
  assert.equal(stageStatus(dir).pendingMode, 'all-photos')
  assert.equal(stageStatus(dir).stagedPhotos, 1)
  db = gridStore(file)
  t.after(() => db.close())
  assert.deepEqual(checkpoint(db), prior)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentPhoto(db, home.ListingKey, 0), null)
  for (const mode of [withCover, { listingsOnly: true }, { ...withCover, rebuild: true }])
    await assert.rejects(sync(db, shouldNotCall, mode), /different photo setting/)
  assert.equal((await sync(db, page(listing), opts)).downloaded, 2)
  assert.deepEqual(calls, ['a', 'b', 'b', 'c'])
  assert.deepEqual(gallery(db), ['a', 'b', 'c'])
  db.prepare('UPDATE replication SET started=started-?,completed=completed-?').run(8 * day, 8 * day)
  await assert.rejects(sync(db, shouldNotCall, opts), /removal history/)
  assert.equal(currentPhoto(db, home.ListingKey, 1), null)
  assert.equal(stageStatus(dir).requiresReseed, true)
})

test('a failed final page leaves the last verified gallery intact and hidden until resume', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page({ ...home, Media: [media('a'), media('b')] }), withGallery)
  const previous = checkpoint(db)
  const changed = { ...home, ModificationTimestamp: later, Media: [media('c'), media('a')] }
  await assert.rejects(
    sync(
      db,
      async (url) => {
        if (url.searchParams.has('$skip')) throw Error('page unavailable')
        return { value: [changed], '@odata.nextLink': url.href + '&$skip=10' }
      },
      withGallery,
    ),
    /page unavailable/,
  )
  assert.deepEqual(checkpoint(db), previous)
  assert.deepEqual(gallery(db), ['a', 'b'])
  assert.equal(currentPhoto(db, home.ListingKey, 1), null)
  await sync(db, page(), { allPhotos: true, getCover: shouldNotCall })
  assert.deepEqual(gallery(db), ['c', 'a'])
  assert.equal(checkpoint(db).cursor, later)
  assert.equal(db.prepare('SELECT count(*) n FROM downloads').get().n, 2)
})

test('legacy covers and a staged replacement migrate without fetching either image again', async (t) => {
  const file = join(temp(t), 'old.sqlite')
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE covers(listing TEXT PRIMARY KEY,media_key TEXT UNIQUE NOT NULL,jpeg BLOB NOT NULL) STRICT;
    CREATE TABLE downloads(media_key TEXT PRIMARY KEY,listing TEXT NOT NULL,jpeg BLOB NOT NULL) STRICT;
    CREATE TABLE incoming(key TEXT PRIMARY KEY,data TEXT NOT NULL,media_key TEXT) STRICT;
    CREATE TABLE listings(key TEXT PRIMARY KEY,data TEXT NOT NULL) STRICT;
    CREATE TABLE replication(id INTEGER PRIMARY KEY,cursor TEXT,completed INTEGER,started INTEGER,state TEXT) STRICT;
    CREATE TABLE transfer(id INTEGER PRIMARY KEY, started INTEGER,full INTEGER,high TEXT,next TEXT,pages INTEGER,media INTEGER) STRICT;`)
  const now = Date.now()
  old.prepare("INSERT INTO replication VALUES(1,?,?,?,'syncing')").run(home.ModificationTimestamp, now, now)
  old.prepare('INSERT INTO transfer VALUES(1,?,0,?,?,1,1)').run(now, later, secondPage)
  old.prepare("INSERT INTO listings VALUES(?, '{}')").run(home.ListingKey)
  old.prepare("INSERT INTO incoming VALUES(?, '{}', 'new')").run(home.ListingKey)
  old.prepare("INSERT INTO covers VALUES(?, 'old', ?)").run(home.ListingKey, image)
  old.prepare("INSERT INTO downloads VALUES('new', ?, ?)").run(home.ListingKey, image)
  old.close()
  const db = gridStore(file)
  t.after(() => db.close())
  assert.deepEqual(gallery(db), ['old'])
  assert.equal(currentCover(db, home.ListingKey), null)
  await sync(db, page(), { getCover: shouldNotCall })
  assert.deepEqual(gallery(db), ['new'])
  assert.deepEqual(currentCover(db, home.ListingKey), image)
  assert.equal(db.prepare('SELECT count(*) n FROM downloads').get().n, 1)
})

test('gallery requests require a confirmed window and stop before requesting a photo outside it', async (t) => {
  const dir = temp(t)
  const data = join(dir, 'private')
  const env = withWindow(dir)
  const opts = { initial: true, allPhotos: true }
  writeFileSync(join(dir, 'mls-grid-token'), 'fixture-only', { mode: 0o600 })
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const fetch = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url.hostname, 'api.mlsgrid.com')
    assert.equal(opts.headers.Authorization, 'Bearer fixture-only')
    now = Date.parse(env.SOMO_IDX_WINDOW_END) - 20000
    return Response.json({ value: [home] })
  })
  for (const override of [
    { SOMO_IDX_WINDOW_START: undefined, SOMO_IDX_WINDOW_END: undefined },
    { SOMO_IDX_WINDOW_START: env.SOMO_IDX_WINDOW_END },
    { SOMO_IDX_WINDOW_END: env.SOMO_IDX_WINDOW_START },
    { SOMO_IDX_WINDOW_END: 'not a date' },
  ])
    await assert.rejects(approvedImport(data, { ...env, ...override }, opts), /confirmed MLS Grid window/)
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(approvedImport(data, env, opts), /confirmed MLS Grid window/)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(stageStatus(data).readable, false)
  assert.equal(stageStatus(data).photos, 0)
})

test('photo content must match a supported image format', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  )
  const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')
  for (const [type, bytes] of [
    ['image/gif', Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')],
    ['image/png', png],
    ['image/webp', webp],
    ['image/jpeg', image],
  ]) {
    const [item] = choosePhotos([{ ...media('key'), MediaType: type }])
    const respond = (body) => async () => new Response(body, { headers: { 'Content-Type': type } })
    assert.deepEqual(await readCover(item.MediaURL, respond(bytes)), bytes)
    await assert.rejects(readCover(item.MediaURL, respond(type === 'image/jpeg' ? png : image)), /photo/)
  }
})

test('explicit IDX and public media permissions work as labels or lists, restrictions always win', () => {
  for (const Permission of ['Public', 'IDX', ['IDX'], ['IDX', 'VOW'], ['Public', 'IDX']])
    assert.equal(choosePhotos([{ ...media('test'), Permission, MediaType: 'jpeg' }]).length, 1)
  for (const Permission of [
    [],
    null,
    'Private',
    'VOW',
    ['VOW'],
    ['Public', 'Private'],
    ['IDX', 'Office Only'],
  ])
    assert.equal(choosePhotos([{ ...media('test'), Permission }]).length, 0)
  assert.equal(choosePhotos([{ ...media('test'), MediaStatus: 'Deleted' }]).length, 0)
})

test('a missing or partial media expansion cannot silently replace a complete gallery', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page(home), withGallery)
  const last = checkpoint(db)
  for (const incomplete of [
    { Media: undefined, PhotosCount: 3 },
    { Media: [], PhotosCount: 2 },
    { Media: {} },
    { 'Media@odata.nextLink': 'https://example.invalid' },
  ]) {
    await assert.rejects(
      sync(db, page({ ...home, ...incomplete }), { allPhotos: true, getCover: shouldNotCall }),
      /expansion/,
    )
    assert.deepEqual(checkpoint(db), last)
    assert.deepEqual(gallery(db), ['first'])
    assert.equal(currentCover(db, home.ListingKey), null)
  }
  await sync(db, page({ ...home, PhotosCount: 0, Media: [] }), withGallery)
  assert.deepEqual(gallery(db), [])
})

test('queued map details preserve source facts without exposing withheld locations, owners or private notes', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const example = {
    ...home,
    Longitude: -93.28,
    Latitude: 37.18,
    PublicRemarks: 'Test listing only.',
    OwnerName: 'hidden',
    AssociationFee: 25,
    AssociationFeeFrequency: 'Monthly',
    TaxAnnualAmount: 1250,
  }
  await sync(
    db,
    async (url) => {
      assert.match(url.searchParams.get('$select'), /Latitude,Longitude,PublicRemarks/)
      return {
        value: [
          example,
          { ...example, ListingKey: 'hidden', InternetAddressDisplayYN: false },
          { ...example, ListingKey: 'bad-coordinates', Media: [], Longitude: 0, Latitude: 0 },
        ],
      }
    },
    { queuePhotos: true },
  )
  const rows = currentListings(db)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0].point, [-93.28, 37.18])
  assert.equal(rows[0].remarks, 'Test listing only.')
  assert.equal(rows[0].fee, 25)
  assert.equal(rows[1].point, undefined)
  assert.doesNotMatch(JSON.stringify(rows), /hidden|never-retain|MediaURL/)
})

test('a one-time map projection resumes the next page, honors removals and never advances freshness', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const two = { ...home, ListingKey: 'key2', ListingId: 'SOM2', Media: [] }
  const three = { ...two, ListingKey: 'key3', ListingId: 'SOM3' }
  await sync(db, page(home, two, three), { queuePhotos: true })
  const before = checkpoint(db)
  const next = secondPage.replace('&$expand=Media', '')
  const extra = { ...home, Latitude: 37.21, Longitude: -93.27, PublicRemarks: 'Available for testing' }
  await assert.rejects(
    fillWebDetails(db, async (url) => {
      if (url.searchParams.has('$skip')) throw Error('offline')
      assert.equal(url.searchParams.has('$expand'), false)
      assert.doesNotMatch(url.searchParams.get('$select'), /Media|Owner|Private/)
      return { value: [extra], '@odata.nextLink': next }
    }),
    /offline/,
  )
  assert.equal(currentRefresh(db), undefined)
  assert.equal(currentListings(db).length, 0)
  const resumed = await fillWebDetails(db, async (url) => {
    assert.equal(url.searchParams.get('$skip'), '50')
    return {
      value: [
        { ...two, MlgCanView: false },
        { ...three, Latitude: 37.2, Longitude: -93.1, ModificationTimestamp: later },
      ],
    }
  })
  assert.deepEqual(resumed, { pages: 1, updated: 0, removed: 1 })
  assert.deepEqual(checkpoint(db), before)
  assert.equal(currentRefresh(db).readable, true)
  assert.equal(currentRefresh(db, before.started + 12 * hour), undefined)
  assert.equal(currentListings(db).length, 2)
  assert.deepEqual(currentListings(db)[0].point, [-93.27, 37.21])
  assert.equal(currentListings(db)[1].point, undefined)
  assert.deepEqual(await fillWebDetails(db, shouldNotCall), { pages: 0, updated: 0, removed: 0 })
})

test('only explicit listing facts and permitted addresses are retained for home search', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const item = {
    ...home,
    UnparsedAddress: '123 Fictional Test St',
    PostalCode: '00001',
    BedroomsTotal: 3,
    BathroomsFull: 2,
    BathroomsHalf: 1,
    LivingArea: 1200,
    LivingAreaUnits: 'Square Feet',
    GarageSpaces: 0,
    LotSizeAcres: -1,
    YearBuilt: null,
    NewConstructionYN: false,
    OwnerName: 'do-not-store',
    Latitude: 1,
  }
  await sync(
    db,
    async (url) => {
      assert.match(url.searchParams.get('$filter'), /StandardStatus eq 'Active'/)
      const selected = url.searchParams.get('$select')
      assert.match(selected, /UnparsedAddress/)
      assert.match(selected, /BedroomsTotal/)
      assert.match(selected, /PhotosCount/)
      assert.doesNotMatch(selected, /OwnerName|PrivateRemarks|Latitude|LivingAreaUnits|NewConstructionYN/)
      return { value: [item, { ...item, ListingKey: 'hidden', InternetAddressDisplayYN: false }] }
    },
    withGallery,
  )
  const results = currentListings(db)
  assert.equal(results.length, 1)
  assert.deepEqual(results[0], {
    number: '12345',
    firm: home.ListOfficeName,
    city: home.City,
    contact: home.ListOfficeEmail,
    address: item.UnparsedAddress,
    zip: '00001',
    beds: 3,
    fullBaths: 2,
    halfBaths: 1,
    livingArea: 1200,
    garageSpaces: 0,
    status: 'Active',
    price: home.ListPrice,
    timestamp: home.ModificationTimestamp,
  })
})

test('SOMO queues signed images without a category and never retains links or requests files while syncing', async (t) => {
  const dir = temp(t)
  stageStatus(dir)
  const file = join(dir, 'idx.sqlite')
  const db = gridStore(file)
  t.after(() => db.close())
  const opts = { queuePhotos: true, getCover: shouldNotCall }
  const item = (id) => ({ ...media(id), MediaCategory: undefined })
  const row = {
    ...home,
    Media: [
      item('a'),
      item('b'),
      { ...item('no'), Permission: 'Private' },
      { ...item('doc'), MediaURL: item('doc').MediaURL.replace('/images/', '/documents/') },
      { ...item('denied'), MediaCategory: 'Document' },
    ],
  }
  const result = await sync(
    db,
    async (url) => {
      assert.equal(url.searchParams.get('$expand'), 'Media')
      assert.match(url.searchParams.get('$filter'), /StandardStatus eq 'Active'/)
      assert.doesNotMatch(url.searchParams.get('$select'), /LivingAreaUnits|NewConstructionYN/)
      return { value: [row] }
    },
    opts,
  )
  assert.equal(result.downloaded, 0)
  assert.equal(stageStatus(dir).pendingPhotos, 2)
  assert.deepEqual(
    db
      .prepare('SELECT media_key FROM photo_queue ORDER BY position')
      .all()
      .map((r) => r.media_key),
    ['a', 'b'],
  )
  assert.ok(!readFileSync(file).includes('media.mlsgrid.com'))
  await assert.rejects(sync(db, shouldNotCall, withGallery), /different photo setting/)
  await sync(db, page({ ...home, MlgCanView: false, ModificationTimestamp: later }), opts)
  assert.equal(stageStatus(dir).pendingPhotos, 0)
  assert.deepEqual(currentListings(db), [])
})

test('queued photos verify fresh rights, serve covers first, resume after interruption and respect deltas', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const one = { ...home, Media: [media('a'), { ...media('b'), Order: 2 }] }
  const two = { ...home, ListingKey: 'KEY2', ListingId: 'SOM456', Media: [media('c')] }
  const mode = { queuePhotos: true }
  await sync(db, page(one, two), mode)
  const initial = checkpoint(db)
  const query = async (url) => {
    const scope = url.searchParams.get('$filter')
    assert.match(scope, /^OriginatingSystemName eq 'somo' and ListingId in /)
    assert.equal(url.searchParams.get('$expand'), 'Media')
    return { value: [one, two].filter((r) => scope.includes("'" + r.ListingId + "'")) }
  }
  let received = []
  const photo = async (_, key) => {
    received.push(key)
    return image
  }
  assert.equal((await downloadQueued(db, query, photo, 2)).downloaded, 2)
  assert.deepEqual(received.sort(), ['a', 'c'])
  assert.equal(currentPhoto(db, one.ListingKey, 1), null)
  await assert.rejects(
    downloadQueued(
      db,
      query,
      async () => {
        throw Error('offline')
      },
      2,
    ),
    /offline/,
  )
  assert.deepEqual(checkpoint(db), initial)
  assert.equal(db.prepare('SELECT count(*) n FROM photo_queue').get().n, 1)
  const refused = await downloadQueued(db, page({ ...one, ModificationTimestamp: later }), shouldNotCall, 1)
  assert.equal(refused.deferredListings, 1)
  assert.equal((await downloadQueued(db, query, photo, 3)).downloaded, 1)
  assert.deepEqual(received, ['a', 'c', 'b'])
  assert.deepEqual(checkpoint(db), initial)
  assert.equal((await downloadQueued(db, shouldNotCall, shouldNotCall, 10)).downloaded, 0)
  await sync(
    db,
    page(
      { ...one, ModificationTimestamp: later, Media: [media('b'), media('new')] },
      { ...two, MlgCanView: false },
    ),
    mode,
  )
  assert.deepEqual(gallery(db), ['b'])
  assert.equal(db.prepare('SELECT count(*) n FROM downloads').get().n, 1)
  assert.equal(db.prepare('SELECT media_key FROM photo_queue').get().media_key, 'new')
  db.prepare('UPDATE replication SET started=started-?,completed=completed-?').run(12 * hour, 12 * hour)
  await assert.rejects(downloadQueued(db, shouldNotCall, shouldNotCall, 1), /Refresh listings/)
  db.prepare('UPDATE replication SET started=started-?,completed=completed-?').run(8 * day, 8 * day)
  await assert.rejects(downloadQueued(db, shouldNotCall, shouldNotCall, 1), /reseed/)
})

test('SOMO allows only one signed image redirect to the configured R2 bucket with no API credential', async () => {
  const host = 'mlsgrid.' + '1'.repeat(32) + '.r2.cloudflarestorage.com'
  const url = media('fixture').MediaURL
  const destination =
    'https://' +
    host +
    '/images/fixture.jpeg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=' +
    'f'.repeat(64)
  const redirected = (location) => new Response(null, { status: 307, headers: { location } })
  const mock = async (link, opts) => {
    assert.equal(opts.headers.Authorization, undefined)
    if (link === url) {
      assert.equal(opts.redirect, 'manual')
      return redirected(destination)
    }
    assert.equal(link, destination)
    assert.equal(opts.redirect, 'error')
    assert.equal(opts.credentials, 'omit')
    return new Response(image, { headers: { 'Content-Type': 'application/octet-stream' } })
  }
  assert.deepEqual(await readCover(url, mock, host), image)
  for (const wrong of [
    destination.replace('https:', 'http:'),
    destination.replace(host, 'example.invalid'),
    destination.replace('fixture.jpeg', 'other.jpeg'),
    destination.split('?')[0],
    destination.replace('mlsgrid.', 'mlsgrid.' + '2'.repeat(32) + '.'),
  ]) {
    let n = 0
    await assert.rejects(
      readCover(
        url,
        async () => {
          n++
          return redirected(wrong)
        },
        host,
      ),
      /redirect/,
    )
    assert.equal(n, 1)
  }
  await assert.rejects(
    readCover(url, async () => redirected(destination)),
    /307/,
  )
  await assert.rejects(
    readCover(url, async () => redirected(destination), host),
    /307/,
  )
  await assert.rejects(
    readCover(
      url,
      async () => new Response('not an image', { headers: { 'Content-Type': 'application/octet-stream' } }),
      host,
    ),
    /photo/,
  )
})

test('a queue refresh revokes withdrawn homes and their cover without advancing the sync clock', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const listing = { ...home, Media: [media('photo-a'), media('photo-b')] }
  await sync(db, page(listing), { queuePhotos: true })
  const before = checkpoint(db)
  await downloadQueued(db, page(listing), async () => image, 1)
  assert.ok(currentCover(db, home.ListingKey))
  const result = await downloadQueued(db, page({ ...listing, MlgCanView: false }), shouldNotCall, 1)
  assert.equal(result.removed, 1)
  assert.deepEqual(checkpoint(db), before)
  for (const table of ['photo_queue', 'gallery', 'downloads', 'listings'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + table).get().n, 0)
})

test('downloading a queued photo never retries a cooling link and a conflicting key blocks a delta', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page(home), { queuePhotos: true })
  reserveRequest(db, 'first')
  assert.equal((await downloadQueued(db, page(home), shouldNotCall, 1)).deferredListings, 1)
  db.exec('DELETE FROM attempts')
  await downloadQueued(db, page(home), async () => image, 1)
  const before = checkpoint(db)
  await assert.rejects(
    sync(db, page({ ...home, ListingKey: 'conflict', ListingId: 'SOM456' }), { queuePhotos: true }),
    /Inconsistent MLS media key/,
  )
  assert.deepEqual(checkpoint(db), before)
  assert.equal(currentCover(db, home.ListingKey), null)
})

test('street parts only fill missing authorized addresses, preserving units and unnumbered parcels', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const parts = {
    ...home,
    StreetNumber: '123A',
    StreetDirPrefix: 'N',
    StreetName: 'Test',
    StreetSuffix: 'St',
    StreetDirSuffix: 'NW',
    UnitNumber: '5',
  }
  const data = async (extra) => {
    await sync(db, page({ ...parts, ...extra }))
    return currentListings(db)[0]
  }
  assert.equal((await data({})).address, '123A N Test St NW #5')
  assert.equal((await data({ UnitNumber: 'Unit 2' })).address, '123A N Test St NW Unit 2')
  assert.equal((await data({ UnparsedAddress: 'Unchanged' })).address, 'Unchanged')
  assert.equal((await data({ StreetNumber: '0' })).address, undefined)
  assert.equal((await data({ StreetNumber: undefined })).street, 'N Test St NW')
  assert.equal(await data({ InternetAddressDisplayYN: false }), undefined)
})

test('a long or resumed import cannot extend IDX visibility beyond 12 hours from its start', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const started = now
  await sync(
    db,
    async () => {
      now += 12 * hour
      return { value: [home] }
    },
    withCover,
  )
  assert.equal(checkpoint(db).started, started)
  assert.equal(checkpoint(db).completed, now)
  assert.deepEqual(currentListings(db), [])
  assert.equal(currentCover(db, home.ListingKey), null)
  await sync(db, page(), withCover)
  assert.equal(currentListings(db).length, 1)
  assert.ok(currentCover(db, home.ListingKey))
})

test('opening old stores strips unapproved unsolicited fields without resetting sync history', async (t) => {
  const dir = temp(t)
  const file = join(dir, 'idx.sqlite')
  let db = gridStore(file)
  await sync(db, page(home), withCover)
  const before = checkpoint(db)
  db.exec(
    `PRAGMA user_version=0; UPDATE listings SET data=json_set(data,'$.areaUnits','Square Feet','$.newConstruction',0)`,
  )
  db.close()
  db = gridStore(file)
  t.after(() => db.close())
  assert.deepEqual(checkpoint(db), before)
  assert.equal(currentListings(db).length, 1)
  assert.equal('areaUnits' in currentListings(db)[0], false)
  assert.equal('newConstruction' in currentListings(db)[0], false)
})

test('active-only IDX rejects withdrawn, expired, pending and compensation fields; existing rows are removed by delta', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(
    db,
    page({ ...home, BuyerAgencyCompensation: 10, ListAgentEmail: 'private@example.invalid' }),
    withCover,
  )
  const entry = currentListings(db)[0]
  assert.ok(entry)
  assert.doesNotMatch(JSON.stringify(entry), /compensation|private@example/i)
  for (const status of ['Expired', 'Withdrawn', 'Pending', 'Closed', 'Coming Soon']) {
    await sync(db, page({ ...home, StandardStatus: status, ModificationTimestamp: later }), withCover)
    assert.deepEqual(currentListings(db), [])
    assert.equal(currentCover(db, home.ListingKey), null)
    await sync(db, page(home), withCover)
  }
})

test('one-shot gallery drain resumes existing work, prioritizes covers and refreshes while processing', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await assert.rejects(finishQueued(db, shouldNotCall, shouldNotCall), /different photo setting/)
  const one = { ...home, Media: [media('first'), { ...media('extra'), Order: 2 }] }
  const two = { ...home, ListingId: 'SOM456', ListingKey: 'KEY2', Media: [media('second')] }
  await sync(db, page(one, two), { queuePhotos: true })
  const got = [],
    logs = []
  const query = async (url) => {
    const f = url.searchParams.get('$filter')
    if (f.includes('ModificationTimestamp gt')) {
      assert.ok(!f.includes('MlgCanView'))
      return { value: [{ ...one, MlgCanView: false, ModificationTimestamp: later }] }
    }
    return { value: [one, two].filter((r) => f.includes("'" + r.ListingId + "'")) }
  }
  const result = await finishQueued(
    db,
    query,
    async (_, key) => {
      got.push(key)
      return image
    },
    {
      batchSize: 2,
      progress: (r) => logs.push(r),
      now: () => Date.now() + (got.length ? 901000 : 0),
    },
  )
  assert.deepEqual(got.sort(), ['first', 'second'])
  assert.deepEqual(result, { batches: 1, updates: 1, downloaded: 2, removed: 0, pending: false })
  assert.deepEqual(
    logs.map((r) => r.step),
    ['gallery', 'refresh'],
  )
  assert.equal(currentCover(db, one.ListingKey), null)
  assert.deepEqual(currentCover(db, two.ListingKey), image)
  assert.equal((await finishQueued(db, shouldNotCall, shouldNotCall)).batches, 0)
})

test('one-shot drain never keeps asking for deferred media or retries a provider error', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  const one = { ...home, Media: [media('first'), { ...media('extra'), Order: 2 }] }
  await sync(db, page(one), { queuePhotos: true })
  let pages = 0
  const changed = await finishQueued(
    db,
    async () => {
      pages++
      return { value: [{ ...one, ModificationTimestamp: later }] }
    },
    shouldNotCall,
  )
  assert.equal(pages, 1)
  assert.equal(changed.pending, true)
  assert.equal(changed.downloaded, 0)
  let calls = 0
  await assert.rejects(
    finishQueued(
      db,
      page(one),
      async () => {
        calls++
        if (calls === 2) throw Error('MLS Grid returned status 429')
        return image
      },
      { batchSize: 1 },
    ),
    /429/,
  )
  assert.equal(calls, 2)
  assert.deepEqual(currentCover(db, home.ListingKey), image)
  const keys = []
  const done = await finishQueued(
    db,
    page(one),
    async (_, key) => {
      keys.push(key)
      return image
    },
    { batchSize: 1 },
  )
  assert.deepEqual(keys, ['extra'])
  assert.equal(done.pending, false)
  db.exec("INSERT INTO web_backfill VALUES(1,'in progress',1)")
  await assert.rejects(finishQueued(db, shouldNotCall, shouldNotCall), /pending field update/)
})

test('one-shot photo resume after the seven-day removal horizon requires a clean reseed', async (t) => {
  const db = gridStore(':memory:')
  t.after(() => db.close())
  await sync(db, page(home), { queuePhotos: true })
  db.exec('UPDATE replication SET started=started-691200000,completed=completed-691200000')
  await assert.rejects(finishQueued(db, shouldNotCall, shouldNotCall), /reseed/)
  assert.equal(db.prepare('SELECT state FROM replication').get().state, 'reseed')
  assert.equal(currentRefresh(db), undefined)
})
