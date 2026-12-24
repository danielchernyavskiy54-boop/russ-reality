import { mkdtempSync, writeFileSync, mkdirSync, chmodSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { gridStore, sync, downloadQueued } from '../../server/idx.mjs'
import { idxSite } from '../../server/idx-site.mjs'
import { officeServer } from '../../server/office.mjs'
import { openStore } from '../../server/store.mjs'
import jpeg from 'jpeg-js'

const image = jpeg.encode({ width: 1, height: 1, data: Buffer.from([180, 200, 125, 255]) }).data
export function sample(index = 0) {
  const city = ['Springfield', 'Ozark', 'Nixa', 'Branson'][index % 4]
  const key = 'SOMDO-NOT-PUBLISH-' + index
  const center = [
    [-93.292, 37.208],
    [-93.21, 37.02],
    [-93.296, 37.042],
    [-93.23, 36.648],
  ][index % 4]
  return {
    OriginatingSystemName: 'somo',
    ListingKey: key,
    ListingId: 'SOM' + (10000 + index),
    ListOfficeName: 'Fictional Homes',
    ListOfficePhone: '555-0100',
    ListAgentFullName: 'Not in responses',
    City: city,
    StateOrProvince: 'MO',
    PostalCode: ['65807', '65721', '65714', '65616'][index % 4],
    UnparsedAddress: 100 + index + ' Example Lane',
    PropertyType: index % 6 === 5 ? 'Land' : 'Residential',
    PropertySubType: index % 6 === 5 ? 'Lot' : 'Single Family Residence',
    BedroomsTotal: 2 + (index % 4),
    BathroomsFull: 2,
    BathroomsHalf: 1,
    YearBuilt: 1990 + (index % 32),
    GarageSpaces: 2,
    LotSizeAcres: 0.6 + (index % 5),
    Latitude: center[1] + Math.sin(index * 12.3) * 0.033,
    Longitude: center[0] + Math.cos(index * 991) * 0.05,
    InternetAddressDisplayYN: true,
    InternetEntireListingDisplayYN: true,
    MlgCanUse: ['IDX'],
    MlgCanView: true,
    StandardStatus: 'Active',
    ListPrice: 190000 + index * 500,
    PrivateRemarks: 'not permitted',
    PublicRemarks:
      'Fictional example. An open kitchen looks out over the garden. The back porch is just off the living room.',
    OriginalEntryTimestamp: new Date(Date.UTC(2024, 10, 1) - index * 1000000).toISOString(),
    ModificationTimestamp: new Date(Date.UTC(2025, 1, 1) + index * 1000).toISOString(),
    Media: [0, 1, 2].map((i) => ({
      MediaKey: 'rawtest' + index + '-' + i,
      MediaCategory: 'Photo',
      MediaType: 'image/jpeg',
      Order: i,
      MediaURL: 'https://media.mlsgrid.com/fictional/images/file-' + index + '-' + i + '.jpeg',
    })),
  }
}
export async function fixture(rows, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'idx-public-test-'))
  const database = join(dir, 'idx.sqlite'),
    streets = options.streets || join(dir, 'streets.sqlite'),
    file = join(dir, 'cfg.json')
  const db = gridStore(database)
  chmodSync(database, 0o600)
  if (!options.streets) {
    const tiles = new DatabaseSync(streets)
    tiles.exec(
      "CREATE TABLE tile(z,x,y,body);CREATE TABLE glyph(name,body);CREATE TABLE license(text);INSERT INTO license VALUES('Test license')",
    )
    tiles.close()
    chmodSync(streets, 0o600)
  }
  mkdirSync(join(dir, 'assets'))
  for (const f of ['grid', 'somo']) writeFileSync(join(dir, 'assets', f + '.png'), image)
  const config = {
    enabled: true,
    database,
    streets,
    publicRoot: dir,
    displayingBroker: 'Test brokerage',
    gridLogo: '/assets/grid.png',
    officialIcon: '/assets/somo.png',
    asOfNotice: 'Test status as of {obtainedAt}.',
    dmcaContact: 'agent@example.invalid',
    dmcaParagraphs: ['Test notices to {contactEmail}.', 'Test instructions.'],
  }
  writeFileSync(file, JSON.stringify(config), { mode: 0o600 })
  await sync(db, async () => ({ value: rows }), { queuePhotos: true })
  const byNumber = new Map(rows.map((row) => [row.ListingId, row]))
  if (options.photos !== false)
    await downloadQueued(
      db,
      async (url) => ({
        value: [...url.searchParams.get('$filter').matchAll(/'(SOM\d+)'/g)].map((m) => byNumber.get(m[1])),
      }),
      async (_, key) => options.photo?.(key) || image,
      40000,
    )
  const office = openStore(':memory:')
  const reader = idxSite(file, options.requestRefresh)
  const server = officeServer(
    office,
    options.origin || 'https://russrealty417.com',
    { Russ: 'fixture-only' },
    undefined,
    undefined,
    undefined,
    undefined,
    reader,
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port
  return {
    dir,
    db,
    base,
    file,
    config,
    status: reader.status,
    get: (path, headers = {}) =>
      fetch(base + '/api/idx/' + path, { headers: { 'X-Russ-Search': '1', ...headers } }),
    close: () => {
      server.close()
      db.close()
      office.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
