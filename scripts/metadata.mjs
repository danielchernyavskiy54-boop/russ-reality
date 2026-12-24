import { build } from 'vite'
import { readFile, writeFile, mkdir, copyFile, cp, readdir } from 'node:fs/promises'
import { paths, metadata, indexablePaths, privateRobots, siteRobots } from '../src/seo.ts'
process.env.NODE_ENV = 'production'
const staging = process.argv.includes('--staging')
const dist = staging ? '.deployment/staging/site' : 'dist'
const renderDir = staging ? '.deployment/staging/render' : '.deployment/render'
const licensed = !staging && process.argv.includes('--idx')
const mode = staging ? 'staging' : licensed ? 'idx' : 'production'
if (staging) {
  await build({ mode, build: { outDir: dist, copyPublicDir: false, emptyOutDir: true } })
  for (const item of ['assets', 'robots.txt', 'favicon.svg'])
    await cp('public/' + item, dist + '/' + item, { recursive: true })
}
await build({
  mode,
  build: { ssr: 'src/render.tsx', outDir: renderDir, copyPublicDir: false, emptyOutDir: true },
})
const { render } = await import('../' + renderDir + '/render.js')
const template = await readFile(dist + '/index.html', 'utf8')
const fallback = '<meta name="robots" content="' + privateRobots + '"/>'
if (!template.includes(fallback) || !template.includes('<div id="root"></div>'))
  throw new Error('Build from a fresh Vite template with the private robots default.')
const assets = await readdir(dist + '/assets')
const preloads = assets
  .filter((name) =>
    /^(dm-sans-latin-wght-normal|cormorant-garamond-latin-500-normal)-[\w-]+\.woff2$/.test(name),
  )
  .map((name) => '<link rel="preload" href="/assets/' + name + '" as="font" type="font/woff2" crossorigin/>')
const escape = (v) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
await copyFile('src/market.json', dist + '/market.json')
for (const path of paths) {
  if ((staging && path === '/admin') || (licensed && path.startsWith('/homes/'))) continue
  const { url, title, description, image, article, robots, json } = metadata(path, staging, '', licensed)
  const head = [
    ...(licensed ? ['<meta name="russ-catalog" content="idx"/>'] : []),
    ...(!staging && path === '/'
      ? ['<meta name="google-site-verification" content="J29JR4KkQyAqzSOmLekEEnKdElJdN8o3g9euUqbatkE"/>']
      : []),
    ...(path === '/admin'
      ? [
          '<link rel="manifest" href="/office.webmanifest"/>',
          '<link rel="apple-touch-icon" href="/office-192.png"/>',
          '<meta name="apple-mobile-web-app-capable" content="yes"/>',
        ]
      : []),
    '<title>' + escape(title) + '</title>',
    '<meta name="description" content="' + escape(description) + '"/>',
    '<link rel="canonical" href="' + escape(url) + '"/>',
    ...Object.entries({
      title,
      description,
      url,
      image,
      type: article ? 'article' : 'website',
      site_name: 'Russ Realty Group',
    }).map(([k, v]) => '<meta property="og:' + k + '" content="' + escape(v) + '"/>'),
    '<meta name="twitter:card" content="summary_large_image"/>',
    ...(json
      ? [
          '<script type="application/ld+json" id="page-data">' +
            JSON.stringify(json).replaceAll('<', '\\u003c') +
            '</script>',
        ]
      : []),
  ].join('\n')
  const html = template
    .replace(fallback, () =>
      ['<meta name="robots" content="' + robots + '"/>', ...(json ? preloads : [])].join('\n'),
    )
    .replace('</head>', () => head + '</head>')
    .replace(
      '<div id="root"></div>',
      () => '<div id="root">' + (path === '/admin' ? '' : render(path)) + '</div>',
    )
  await mkdir(dist + path, { recursive: true })
  await writeFile(dist + path + '/index.html', html)
}
if (!staging) {
  await writeFile(
    dist + '/sitemap.xml',
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      indexablePaths.map((path) => '  <url><loc>' + escape(metadata(path).url) + '</loc></url>').join('\n') +
      '\n</urlset>\n',
  )
  await writeFile(dist + '/robots.txt', siteRobots)
}
await import('./check-index.mjs')
