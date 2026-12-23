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
    (url.searchParams.has('$expand') &&
      (!allowMedia ||
        url.searchParams.getAll('$expand').length !== 1 ||
        url.searchParams.get('$expand') !== 'Media')) ||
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

const formats = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

// RESO Permission can be a multi-select. An explicit restriction or unknown
// designation must not get overridden by a public flag on the same photo.
function allowed(permission) {
  if (permission === undefined) return true
  const values = Array.isArray(permission) ? permission : [permission]
  return (
    values.some((v) => v === 'IDX' || v === 'Public') &&
    values.every((v) => v === 'IDX' || v === 'Public' || v === 'VOW')
  )
}

export function choosePhotos(media) {
  if (!Array.isArray(media)) return []
  const denied = new Set()
  const photos = []
  for (const item of media) {
    const key = item?.MediaKey
    if (typeof key !== 'string' || !key || key.trim() !== key || key.length > 256) continue
    if (
      // SOMO's Media schema omits MediaCategory. Only infer a photo from
      // the provider's signed image path. Never override an explicit category.
      !(
        item.MediaCategory === 'Photo' ||
        (item.MediaCategory === undefined &&
          signedImage(item.MediaURL) &&
          /\/images\/[^?#]+\.(?:jpe?g|png|webp|gif)$/i.test(item.MediaURL))
      ) ||
      (item.MlgCanView !== undefined && item.MlgCanView !== true) ||
      (item.MlgCanUse !== undefined && !(Array.isArray(item.MlgCanUse) && item.MlgCanUse.includes('IDX'))) ||
      (item.MediaStatus !== undefined && !['Active', 'New', 'Updated', 'Added'].includes(item.MediaStatus)) ||
      !allowed(item.Permission)
    ) {
      // A conflicting duplicate must never re-enable a restricted image.
      denied.add(key)
      continue
    }
    if (
      item.MediaType !== undefined &&
      (typeof item.MediaType !== 'string' || !/^(?:image\/)?(?:jpe?g|png|webp|gif)$/i.test(item.MediaType))
    )
      continue
    if (signedImage(item.MediaURL)) photos.push(item)
  }
  photos.sort(
    (a, b) =>
      Number(b.PreferredPhotoYN === true) - Number(a.PreferredPhotoYN === true) ||
      (a.Order ?? Infinity) - (b.Order ?? Infinity),
  )
  const seen = new Set()
  return photos.filter(({ MediaKey }) => {
    if (denied.has(MediaKey) || seen.has(MediaKey)) return false
    seen.add(MediaKey)
    return true
  })
}

export function chooseCover(media) {
  return choosePhotos(media)[0] ?? null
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
  if (!expected.includes(type) || Number(response.headers.get('content-length')) > limit) {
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
  return { data: Buffer.concat(chunks, size), type }
}

export async function readPage(link, token, request = fetch, received = () => {}) {
  const url = propertyPage(link)
  if (!url.searchParams.has('$filter')) throw Error('Missing SOMO query scope')
  const { data } = await download(
    url,
    {
      Authorization: 'Bearer ' + token,
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
    },
    pageLimit,
    ['application/json'],
    request,
  )
  received(data.length)
  try {
    return JSON.parse(data.toString('utf8'))
  } catch {
    throw Error('Invalid MLS response')
  }
}

export function photoType(data) {
  if (
    data.length >= 14 &&
    ['GIF87a', 'GIF89a'].includes(data.toString('latin1', 0, 6)) &&
    data.at(-1) === 0x3b
  )
    return 'image/gif'
  if (data.length >= 4 && data.readUInt16BE(0) === 0xffd8 && data.readUInt16BE(data.length - 2) === 0xffd9)
    return 'image/jpeg'
  if (
    data.length >= 45 &&
    data.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
    data.toString('latin1', 12, 16) === 'IHDR' &&
    data.toString('latin1', data.length - 8, data.length - 4) === 'IEND'
  )
    return 'image/png'
  if (
    data.length >= 20 &&
    data.toString('latin1', 0, 4) === 'RIFF' &&
    data.readUInt32LE(4) === data.length - 8 &&
    data.toString('latin1', 8, 15) === 'WEBPVP8'
  )
    return 'image/webp'
  throw Error('Invalid MLS photo')
}

export async function readCover(link, request = fetch, mediaHost) {
  if (!signedImage(link)) throw Error('Unexpected MLS image address')
  // MLS Grid can issue a short-lived R2 download redirect. Opt in to one
  // verified storage host only. No API token, redirects or referrer on that hop.
  if (mediaHost && !/^mlsgrid\.[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(mediaHost))
    throw Error('Unexpected MLS image address')
  const fetchImage = async (url, options) => {
    if (!mediaHost) return request(url, options)
    const response = await request(url, { ...options, redirect: 'manual' })
    if (response.status !== 307) return response
    await response.body?.cancel()
    const location = response.headers.get('location')
    const target = URL.parse(location)
    if (
      !target ||
      target.origin !== 'https://' + mediaHost ||
      target.username ||
      target.password ||
      target.hash ||
      target.href !== location ||
      location.length > 8192 ||
      target.searchParams.get('X-Amz-Algorithm') !== 'AWS4-HMAC-SHA256' ||
      !/^[a-f0-9]{64}$/i.test(target.searchParams.get('X-Amz-Signature') ?? '') ||
      !target.pathname.endsWith('/' + new URL(url).pathname.split('/').at(-1))
    )
      throw Error('Unexpected MLS photo redirect')
    return request(location, { ...options, referrerPolicy: 'no-referrer', credentials: 'omit' })
  }
  const binary = ['application/octet-stream', 'binary/octet-stream']
  const { data, type } = await download(
    link,
    { Accept: formats.join(', ') },
    imageLimit,
    [...formats, 'image/jpg', ...binary],
    fetchImage,
  )
  const detected = photoType(data)
  if (!binary.includes(type) && detected !== (type === 'image/jpg' ? 'image/jpeg' : type))
    throw Error('Invalid MLS photo')
  return data
}
