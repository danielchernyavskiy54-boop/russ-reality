import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { fixture, sample } from '../tests/fixtures/idx-site.mjs'

const dist = resolve('dist')
const origin = 'https://layout.invalid'
assert.match(
  readFileSync(resolve(dist, 'index.html'), 'utf8'),
  /name="russ-catalog" content="idx"/,
  'Run pnpm run build:idx first',
)

// Only fixture data is available. Even a broken form action cannot send a real lead.
const rows = [0, 1, 2].map((i) => ({
  ...sample(i),
  ListOfficeName: 'The Agency Real Estate',
  ListAgentFullName: 'Ruslan Prisyazhnyuk',
}))
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
})
const site = await fixture(rows, { origin }).catch(async (error) => {
  await browser.close()
  throw error
})
try {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const errors = []
  let inventory = 'available'
  const sent = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    if (url.origin === origin && path === '/api/inquiries' && request.method() === 'POST') {
      sent.push(request.postDataJSON())
      return route.fulfill({ json: { received: true } })
    }
    if (url.origin !== origin || request.method() !== 'GET') {
      errors.push('Unexpected request to ' + url.origin + path)
      return route.abort()
    }
    if (path === '/api/testimonials') return route.fulfill({ json: { quotes: [], examples: false } })
    if (path.startsWith('/api/idx/')) {
      const featured = path === '/api/idx/featured'
      if (featured && inventory === 'offline') return route.fulfill({ status: 503 })
      const response = await site.get(path.slice('/api/idx/'.length) + url.search)
      if (featured && inventory === 'empty') {
        return route.fulfill({ json: { ...(await response.json()), items: [] } })
      }
      return route.fulfill({
        status: response.status,
        contentType: response.headers.get('content-type') || 'application/octet-stream',
        body: Buffer.from(await response.arrayBuffer()),
      })
    }
    const root = [site.config.gridLogo, site.config.officialIcon].includes(path) ? site.dir : dist
    const file = resolve(root, '.' + path, extname(path) ? '' : 'index.html')
    assert.ok(file.startsWith(root + sep))
    return route.fulfill({ path: file })
  })

  const loc = (selector) => page.locator(selector).first()
  const click = (selector) => loc(selector).click()
  const button = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const go = async (path) => {
    await page.goto(origin + path)
    await page.evaluate(() => document.fonts.ready)
  }
  const fits = async () => {
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      page.url() + ' overflows',
    )
  }
  const visible = async (selector) => {
    const bounds = await loc(selector).boundingBox()
    assert.ok(
      bounds && bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height,
      selector + ' below fold',
    )
  }
  const contact = async () => {
    await loc('.contactFields').waitFor()
    assert.equal(await page.locator('.contactFields :checked[type=checkbox]').count(), 0)
    assert.ok(await loc('input[name=permission]').evaluate((el) => el.required))
    await fits()
  }

  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [390, 844],
    [600, 810],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await go('/')
    await loc('#featured .idxPrice').waitFor()
    await fits()
    await visible('.homeSearch')
    await visible('.homeSearch button')
    assert.equal(await loc('.homeSearch button').getAttribute('aria-label'), 'Search homes')
    await visible('#featured .idxPrice')
    assert.equal(await page.locator('#featured .idxCard').count(), rows.length)
    assert.equal(await page.locator('.homeIntro img, .homeAdvice img').count(), 0)
    assert.deepEqual(
      await page
        .locator('.buyerTools a')
        .evaluateAll((links) => links.map((link) => [link.getAttribute('href'), link.offsetHeight >= 44])),
      [
        ['/funding?goal=down-payment', true],
        ['/plan', true],
        ['/financing', true],
      ],
    )
    assert.equal(await loc('.homeSellerLink').getAttribute('href'), '/sell')
    if (width === 320) {
      await loc('.homePlan input').fill('1700')
      await click('.homePlan .assume summary')
      await fits()
    }
    await go('/about')
    await fits()
    assert.equal(await page.locator('main .brand').count(), 0)
    await visible('.russPullquote')
    await go('/sell')
    await fits()
    await visible('.saleHero .btn')
    await go('/contact')
    await contact()
    await visible('.contactDirect a[href^="tel:"]')
    await visible('input[name=name]')
    console.log('Layout checked', width, height)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  for (inventory of ['empty', 'offline']) {
    const response = page.waitForResponse(origin + '/api/idx/featured')
    await go('/')
    await response
    await loc('.featuredPending').waitFor({ state: 'detached' })
    assert.equal(await page.locator('#featured, .idxCard, .property').count(), 0)
    await visible('.idxShortcuts a')
    await fits()
  }
  inventory = 'available'
  await go('/')
  await loc('.homeSearch input').fill('Nix')
  await loc('.homeSearch [role=option]').waitFor()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForURL(origin + '/buy?q=Nixa')
  await go('/')
  await click('#featured .fav')
  await loc('#featured .fav[aria-pressed="true"]').waitFor()
  await button('Next featured listing')
  await page.waitForFunction(() => document.querySelector('.idxFeaturedRail').scrollLeft > 100)
  await page.locator('#featured .idxOpen').nth(1).click()
  const listing = new URL(page.url()).searchParams.get('listing')
  assert.ok(listing)
  await loc('.idxDescription dl + .idxAttribution').waitFor()
  assert.equal(await page.locator('.idxListing .idxAttribution').count(), 1)
  await click('a[href*="topic=Showing"]')
  await contact()
  assert.equal(
    new URL(await loc('.contactFields input[type=text]').inputValue()).searchParams.get('listing'),
    listing,
  )
  assert.ok(await loc('textarea[required]').inputValue())
  await go('/')
  await loc('#featured .fav[aria-pressed="true"]').waitFor()

  await click('.buyerTools a[href*="down-payment"]')
  await page.waitForURL(origin + '/funding?goal=down-payment')
  await click('header .brand')
  await click('.buyerTools a[href="/financing"]')
  await click('a[href^="/contact?"][href*="from=calculator"]')
  await contact()
  await loc('a[href*="#payment"]').waitFor()
  await loc('label.tick:has-text("Include my budget")').waitFor()
  await click('header .brand')
  await loc('.homePlan input').fill('1750')
  await loc('.trialResult strong').waitFor()
  await click('.homePlan .btn')
  await button('Nixa')
  await button('Continue')
  await click('header .brand')
  assert.equal(await loc('.buyerTools a[href="/plan"]').innerText(), 'Resume my plan')
  await click('.buyerTools a[href="/plan"]')
  await button('Single-family home')
  await button('Continue')
  assert.equal((await loc('.amount input').inputValue()).replaceAll(',', ''), '1750')
  await button('Continue')
  await click('.stepBody input[type="checkbox"]')
  await button('Continue')
  await button('Preapproved')
  await button('Continue')
  await button('Just exploring')
  await button('Continue')
  await button('Flexible')
  await button('See my plan')
  await click('a[href^="/contact?"][href*="from=plan"]')
  await contact()
  await loc('label.tick:has-text("Include my home preferences")').waitFor()
  await click('header .brand')
  assert.equal(await loc('.buyerTools a[href="/plan"]').innerText(), 'View my plan')
  await loc('.idxShortcuts a[href="/buy?plan=1"]').waitFor()

  await click('.homeSellerLink')
  await button('Repairs')
  assert.equal(await loc('.sellerDecision a').getAttribute('href'), '/insights/prepare-to-sell')
  await button('Offers')
  await click('.sellerDecision a')
  await page.waitForURL(origin + '/sell#proceeds')
  const fill = async (selector, values) => {
    for (const [index, value] of values.entries()) await page.locator(selector).nth(index).fill(value)
  }
  await fill('.saleFields input', ['300000', '100000', '5000', '3000', '2000'])
  assert.equal(await loc('.saleResult strong').innerText(), '$190,000')
  await click('.offerCompare summary')
  await fill('.offerCompare input', ['302000', '5000'])
  await loc('.offerCompare [role=status]').waitFor()
  await click('a[href^="/contact?"][href*="from=proceeds"]')
  await contact()
  await loc('label.tick:has-text("Include my sale estimate")').waitFor()
  await click('a[href="/sell#proceeds"]')
  await click('.saleHero .btn')
  const select = async (...values) => {
    for (const [index, value] of values.entries())
      await page.locator('.saleSteps select').nth(index).selectOption(value)
  }
  await select('Nixa', 'House')
  await button('Continue')
  await click('header .brand')
  assert.equal(await loc('.homeSellerLink').getAttribute('href'), '/valuation')
  await click('.homeSellerLink')
  await select('Move-in ready')
  await button('Continue')
  await select('Next year', 'A quick sale', 'No')
  await button('See my plan')
  await click('a[href^="/contact?"][href*="from=seller"]')
  await contact()
  await loc('label.tick:has-text("Include my property details")').waitFor()
  assert.equal(sent.length, 0)

  await go('/')
  await click('.homeNotes a[href*="topic=Property"]')
  await contact()
  await loc('.contactFields input[type=text]').waitFor()
  await go('/contact')
  const question = loc('textarea[required]')
  assert.equal(await question.inputValue(), '')
  await loc('.contactFields select').selectOption('Both')
  assert.equal(await question.inputValue(), '')
  await question.fill('A local layout check only')
  await loc('.contactFields select').selectOption('Property')
  assert.equal(await question.inputValue(), 'A local layout check only')
  await loc('.contactFields input[type=text]').fill('123 Example Lane')
  await loc('input[name=name]').fill('Test Visitor')
  await loc('input[name=email]').fill('visitor@example.invalid')
  await click('.contactFields button[type=submit]')
  assert.equal(sent.length, 0)
  await loc('input[name=permission]').check()
  await click('.contactFields button[type=submit]')
  await loc('.sentReceipt').waitFor()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message, 'A local layout check only')
  assert.equal(sent[0].property, '123 Example Lane')
  assert.equal(sent[0].consent, 'contact-v1')
  assert.equal(sent[0].financial, '')
  assert.equal(sent[0].summary, '')
  assert.deepEqual(errors, [])
  console.log(
    'Search, favorites, tour, calculator, buying and selling plans, offers and contact checks passed',
  )
} finally {
  await browser.close()
  site.close()
}
