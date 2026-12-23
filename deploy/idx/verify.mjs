// One read-only permissions check. No import, identifiers, media or pagination.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readPage } from '../../server/idx-transport.mjs'

export async function verifyAccess(token, request = fetch) {
  if (!token || /\s/.test(token)) throw Error('Missing credential')
  const url = new URL('https://api.mlsgrid.com/v2/Property')
  url.searchParams.set('$filter', "OriginatingSystemName eq 'somo' and MlgCanView eq true and StandardStatus eq 'Active'")
  url.searchParams.set('$select', 'OriginatingSystemName,MlgCanView,MlgCanUse')
  url.searchParams.set('$top', '1')
  const page = await readPage(url, token, request)
  if (!Array.isArray(page?.value) || page.value.length > 1) throw Error('Unexpected result')
  if (!page.value.length) return 'empty'
  const [entry] = page.value
  if (entry?.OriginatingSystemName !== 'somo') throw Error('Unexpected source')
  return entry.MlgCanView === true && Array.isArray(entry.MlgCanUse) && entry.MlgCanUse.includes('IDX')
    ? 'confirmed'
    : 'unconfirmed'
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 2 || !process.env.CREDENTIALS_DIRECTORY) throw Error('Invalid setup')
    const file = join(process.env.CREDENTIALS_DIRECTORY, 'mls-grid-token')
    const result = await verifyAccess(readFileSync(file, 'utf8').trim())
    console.log('SOMO property endpoint reached. IDX permission check:', result)
    if (result !== 'confirmed') process.exitCode = 2
  } catch (error) {
    // Neither provider errors nor network failures should disclose URLs or records.
    console.error(/^MLS Grid returned status \d{3}$/.test(error.message)
      ? error.message
      : 'Unable to verify the SOMO property endpoint.')
    process.exitCode = 1
  }
}
