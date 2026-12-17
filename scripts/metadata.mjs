import { build } from 'vite'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { researchedAt } from '../src/editorial.ts'
import { paths, metadata } from '../src/seo.ts'
process.env.NODE_ENV = 'production'
await build({
  build: { ssr: 'src/render.tsx', outDir: '.deployment/render', copyPublicDir: false, emptyOutDir: true },
})
const { render } = await import('../.deployment/render/render.js')
const template = await readFile('dist/index.html', 'utf8')
const escape = (v) => v.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
await copyFile('src/market.json', 'dist/market.json')
for (const path of paths) {
  const { url, title, description, image, article, name } = metadata(path)
  const json = {
    '@context': 'https://schema.org',
    '@type': article ? 'Article' : 'WebPage',
    name,
    description,
    url,
    image,
    ...(article ? { headline: name, dateModified: researchedAt } : {}),
  }
  const head = [
    '<title>' + escape(title) + '</title>',
    '<meta name="description" content="' + escape(description) + '"/>',
    '<link rel="canonical" href="' + url + '"/>',
    ...Object.entries({
      title,
      description,
      url,
      image,
      type: article ? 'article' : 'website',
      site_name: 'Russ Realty Group',
    }).map(([k, v]) => '<meta property="og:' + k + '" content="' + escape(v) + '"/>'),
    '<meta name="twitter:card" content="summary_large_image"/>',
    '<script type="application/ld+json" id="page-data">' +
      JSON.stringify(json).replaceAll('<', '\\u003c') +
      '</script>',
  ].join('\n')
  const html = template
    .replace('</head>', () => head + '</head>')
    .replace(
      '<div id="root"></div>',
      () => '<div id="root">' + (path === '/admin' ? '' : render(path)) + '</div>',
    )
  await mkdir('dist' + path, { recursive: true })
  await writeFile('dist' + path + '/index.html', html)
}
const eligible = paths.filter(
  (path) =>
    !path.startsWith('/homes/') &&
    !['/credits', '/saved', '/sold', '/admin', '/privacy', '/terms'].includes(path),
)
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    eligible.map((path) => '<url><loc>' + metadata(path).url + '</loc></url>').join('') +
    '</urlset>',
)
