// Only the Property endpoint gets the API credential. Media is signed by the
// provider and must never be logged, rewritten, persisted, or sent to a browser.
export const pageLimit = 32 * 1024 * 1024
export const imageLimit = 12 * 1024 * 1024

export function propertyPage(link, allowMedia = true) {
  let url
  try {
    url = new URL(link)
  } catch {
    throw Error('Unexpected MLS pagination')
  }
  if (
    url.origin !== 'https://api.mlsgrid.com' ||
    url.pathname !== '/v2/Property' ||
    url.username ||
    url.password ||
    url.hash ||
    url.href.length > 8192 ||
    (!allowMedia && url.searchParams.has('$expand')) ||
    url.searchParams.getAll('$filter').length > 1 ||
    (url.searchParams.has('$filter') &&
      !url.searchParams.get('$filter').startsWith("OriginatingSystemName eq 'somo' and ")) ||
    [...url.searchParams.keys()].some(
      (key) => !['$filter', '$select', '$top', '$expand', '$skip', '$skiptoken'].includes(key),
    )
  )
    throw Error('Unexpected MLS pagination')
  return url
}

function signedImage(link) {
  if (
    typeof link !== 'string' ||
    !link.startsWith('https://media.mlsgrid.com/') ||
    link.length > 4096 ||
    /[\s\\#]/.test(link)
  )
    return false
  try {
    const url = new URL(link)
    return url.origin === 'https://media.mlsgrid.com' && !url.username && !url.password && url.href === link
  } catch {
    return false
  }
}

export function chooseCover(media) {
  if (!Array.isArray(media)) return null
  // For photo-enabled runs, keep one photo. Do not download documents,
  // tours, private media or unsupported formats as a fallback.
  const photos = media.filter(
    (item) =>
      item?.MediaCategory === 'Photo' &&
      typeof item.MediaKey === 'string' &&
      item.MediaKey.trim() &&
      item.MediaKey.length <= 256 &&
      (item.MlgCanView === undefined || item.MlgCanView === true) &&
      (item.MlgCanUse === undefined || (Array.isArray(item.MlgCanUse) && item.MlgCanUse.includes('IDX'))) &&
      (item.Permission === undefined || item.Permission === 'Public') &&
      (item.MediaType === undefined || item.MediaType === 'image/jpeg') &&
      signedImage(item.MediaURL),
  )
  return (
    photos.sort(
      (a, b) =>
        Number(b.PreferredPhotoYN === true) - Number(a.PreferredPhotoYN === true) ||
        (a.Order ?? Infinity) - (b.Order ?? Infinity),
    )[0] ?? null
  )
}

async function download(url, headers, limit, expected, request) {
  const response = await request(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  if (response.status !== 200 || !response.body || response.redirected) {
    await response.body?.cancel()
    throw Error('MLS Grid returned status ' + response.status)
  }
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (type !== expected || Number(response.headers.get('content-length')) > limit) {
    await response.body.cancel()
    throw Error('Unexpected MLS response type or size')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > limit) throw Error('MLS response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

export async function readPage(link, token, request = fetch, received = () => {}) {
  const url = propertyPage(link)
  if (!url.searchParams.has('$filter')) throw Error('Missing SOMO query scope')
  const data = await download(
    url,
    {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
    },
    pageLimit,
    'application/json',
    request,
  )
  received(data.length)
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw Error('Invalid MLS response')
  }
}

export async function readCover(link, request = fetch) {
  if (!signedImage(link)) throw Error('Unexpected MLS image address')
  const data = await download(link, { Accept: 'image/jpeg' }, imageLimit, 'image/jpeg', request)
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9)
    throw Error('Invalid MLS photo')
  return data
}
