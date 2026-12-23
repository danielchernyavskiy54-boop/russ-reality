import test from 'node:test'
import assert from 'node:assert/strict'
import { base, homes } from '../src/data.ts'
import { articles, publishedGuides } from '../src/editorial.ts'
import { indexablePaths, metadata, paths, siteRobots } from '../src/seo.ts'

test('only the approved public destinations and reviewed guides can enter the sitemap', () => {
  assert.deepEqual(indexablePaths.filter((p) => !p.startsWith('/insights/')).sort(), [
    '/about',
    '/contact',
    '/financing',
    '/funding',
    '/insights',
    '/sell',
  ])
  assert.equal(indexablePaths.length, new Set(indexablePaths).size)
  for (const path of indexablePaths) {
    assert.ok(paths.includes(path))
    assert.match(metadata(path).robots, /^index,follow/)
    assert.equal(metadata(path).url, base + path)
    assert.equal(metadata(path).json?.url, base + path)
  }
  assert.ok(siteRobots.includes('Sitemap: https://russrealty417.com/sitemap.xml'))
  assert.doesNotMatch(siteRobots, /Disallow: \//)
})

test('sample inventory, private and unknown routes never receive search markup', () => {
  for (const path of [
    '/',
    '/buy',
    '/invest',
    '/admin',
    '/sold',
    '/saved',
    '/valuation',
    '/plan',
    '/api/office',
    '/credits',
    '/terms',
    '/privacy',
    '/insights/unreviewed',
    '/missing',
    ...homes.map((home) => '/homes/' + home.id),
  ]) {
    assert.ok(!indexablePaths.includes(path))
    assert.match(metadata(path).robots, /^noindex/)
    assert.equal(metadata(path).json, null)
  }
})

test('review builds and local previews keep every path private', () => {
  for (const path of paths) {
    const meta = metadata(path, true)
    assert.match(meta.robots, /^noindex,nofollow/)
    assert.equal(meta.json, null)
  }
})

test('links from demo listings stay out of search and campaign labels never enter metadata', () => {
  for (const path of ['/contact', '/financing']) {
    const demo = metadata(path, false, '?utm_source=campaign&home=' + homes[0].id)
    assert.match(demo.robots, /^noindex/)
    assert.equal(demo.json, null)
    assert.equal(demo.url, base + path)
    assert.deepEqual(metadata(path, false, '?utm_campaign=guide&gclid=abc'), metadata(path))
  }
})

test('guide structured data and related reading point to real canonical pages', () => {
  for (const [slug, related] of Object.entries(publishedGuides)) {
    const guide = articles.find((item) => item.id === slug)
    assert.ok(guide)
    const page = metadata('/insights/' + slug).json
    assert.ok(page && 'breadcrumb' in page && page.breadcrumb)
    assert.equal(page.mainEntity?.['@type'], 'Article')
    assert.equal(page.mainEntity?.headline, guide.title)
    assert.equal(page.breadcrumb.itemListElement[0].item, base + '/insights')
    assert.equal(page.breadcrumb.itemListElement[1].name, guide.title)
    assert.equal(new Set([slug, ...related]).size, 3)
    for (const other of related) assert.ok(indexablePaths.includes('/insights/' + other))
    assert.doesNotMatch(JSON.stringify(page), /aggregateRating|reviewCount|\/homes\//)
  }
})
