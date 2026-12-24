// Inspect the generated files that crawlers actually receive, without contacting any service.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { base } from '../src/data.ts'
import { indexablePaths, paths } from '../src/seo.ts'

const staging = process.argv.includes('--staging')
const dist = staging ? '.deployment/staging/site' : 'dist'
const read = (file) => readFileSync(dist + file, 'utf8')
const expected = staging ? [] : indexablePaths
const licensed = read('/index.html').includes('name="russ-catalog" content="idx"')
if (process.argv.includes('--idx')) assert.ok(licensed && !staging)
const rendered = paths.filter(
  (path) => (!staging || path !== '/admin') && (!licensed || !path.startsWith('/homes/')),
)
const actual = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith('.html'))
assert.deepEqual(
  actual.sort(),
  rendered.map((p) => p.slice(1) + (p === '/' ? '' : '/') + 'index.html').sort(),
)
assert.equal(existsSync(dist + '/sitemap.xml'), !staging)
if (staging) {
  assert.equal(read('/robots.txt').trim(), 'User-agent: *\nDisallow: /')
} else {
  assert.equal(read('/robots.txt').trim(), 'User-agent: *\nAllow: /\nSitemap: ' + base + '/sitemap.xml')
  const urls = Array.from(read('/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1])
  assert.deepEqual(
    urls,
    expected.map((path) => base + path),
  )
  assert.equal(new Set(urls).size, urls.length)
  assert.ok(expected.every((p) => rendered.includes(p)))
}

const titles = new Set()
const descriptions = new Set()
const links = new Map()
for (const path of rendered) {
  const html = read(path + '/index.html')
  const head = html.split('</head>')[0]
  const approved = expected.includes(path)
  const single = (pattern) => {
    const matches = Array.from(head.matchAll(pattern))
    assert.equal(matches.length, 1, path + ' needs exactly one ' + pattern)
    return matches[0][1]
  }
  const robots = single(/<meta name="robots" content="([^"]+)"/g).split(',')
  assert.equal(robots.includes('noindex'), !approved, path)
  assert.equal(robots.includes('index'), approved, path)
  assert.equal(single(/<link rel="canonical" href="([^"]+)"/g), base + path, path)
  assert.equal(head.includes('name="google-site-verification"'), !staging && path === '/', path)
  assert.equal(head.includes('application/ld+json'), approved, path)
  if (!approved) continue
  for (const [seen, value] of [
    [titles, single(/<title>([^<]+)<\/title>/g)],
    [descriptions, single(/<meta name="description" content="([^"]+)"/g)],
  ]) {
    assert.ok(value.trim() && !seen.has(value), path + ' has missing or duplicate metadata')
    seen.add(value)
  }
  const data = JSON.parse(single(/<script type="application\/ld\+json" id="page-data">([^<]+)<\/script>/g))
  assert.equal(data.url, base + path)
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1, path + ' needs one main heading')
  assert.doesNotMatch(html, /href="\/homes\/|[?&]home=|&amp;home=/, path + ' links to sample inventory')
  const targets = Array.from(html.matchAll(/<a [^>]*href="(\/[^"]*)"/g), (m) => m[1].split(/[?#]/)[0])
  assert.ok(targets.includes('/contact'), path + ' has no direct contact link')
  for (const target of targets) assert.ok(rendered.includes(target), path + ' links to missing ' + target)
  links.set(path, targets)
}
// Every approved page must be discoverable through ordinary HTML links from the guide hub.
if (!staging) {
  const reachable = new Set(['/insights'])
  for (const page of reachable) {
    for (const target of links.get(page) ?? []) if (links.has(target)) reachable.add(target)
  }
  assert.deepEqual(reachable, new Set(expected))
}
console.log('Search checks passed for', rendered.length, 'pages,', expected.length, 'indexable.')
