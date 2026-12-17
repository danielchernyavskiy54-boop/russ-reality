import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { homes, photo, base } from '../src/data.ts'
import { articles } from '../src/editorial.ts'
const template = await readFile('dist/index.html', 'utf8')
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const pages = [
  [
    '/',
    'Real Estate. Real Results.',
    'Explore the Russ Realty Group preview for Southwest Missouri. All homes and images are illustrative.',
    '/assets/ozarks.webp',
  ],
  ...Object.entries({
    buy: 'Explore homes',
    invest: 'Invest',
    sell: 'Sell your home',
    sold: 'Sold portfolio',
    financing: 'Financing',
    about: 'Meet Russ',
    insights: 'Market insights',
    contact: 'Talk to Russ',
    plan: 'Your buying plan',
    valuation: 'Your selling plan',
    saved: 'Saved homes',
    credits: 'Image credits',
  }).map(([path, name]) => [
    '/' + path,
    name,
    name + ' with Russ Realty Group in Southwest Missouri. Interactive preview only.',
    '/assets/ozarks.webp',
  ]),
  ...homes.map((h) => [
    '/homes/' + h.id,
    h.name + ' in ' + h.city,
    'Fictional home for demonstration. ' + h.copy,
    photo(h),
  ]),
  ...articles.map((a) => ['/insights/' + a.id, a.title, a.excerpt, a.image]),
]
for (const [path, title, description, img] of pages) {
  const url = base + path,
    safe = escape(title + ' | Russ Realty Group')
  const html = template
    .replace(/<title>.*?<\/title>/, '<title>' + safe + '</title>')
    .replace(
      /(<meta (?:name="description"|property="og:description") content=")[^"]*/g,
      '$1' + escape(description),
    )
    .replace(/(property="og:title" content=")[^"]*/, '$1' + safe)
    .replace(/(property="og:image" content=")[^"]*/, '$1' + base + img)
    .replace(/(rel="canonical" href=")[^"]*/, '$1' + url)
    .replace(
      '</head>',
      '<meta property="og:url" content="' +
        url +
        '"/><meta name="twitter:card" content="summary_large_image"/><script type="application/ld+json">' +
        JSON.stringify({
          '@context': 'https://schema.org',
          '@type': path.startsWith('/insights/') ? 'Article' : 'WebPage',
          name: title,
          description,
          url,
          image: base + img,
        }) +
        '</script></head>',
    )
  await mkdir('dist' + path, { recursive: true })
  await writeFile('dist' + path + '/index.html', html)
}
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    pages.map(([path]) => '<url><loc>' + base + path + '</loc></url>').join('') +
    '</urlset>',
)
