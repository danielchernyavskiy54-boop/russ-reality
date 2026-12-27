// Full dashboard exercise against temporary databases and fake providers.
// A private Chromium context can reach only this local fixture.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extname, resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { officeServer } from '../server/office.mjs'
import { openStore } from '../server/store.mjs'

export async function checkOffice({ crm, mail, calendar, tab, shots }, exercise) {
  const root = resolve('dist'),
    origin = 'https://office.invalid'
  const db = openStore(':memory:')
  const server = officeServer(
    db,
    origin,
    { Danny: 'temporary-test-code', Russ: 'other-test-code' },
    crm,
    undefined,
    undefined,
    undefined,
    undefined,
    mail,
    calendar,
  )
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const local = 'http://127.0.0.1:' + server.address().port
  const browser = await chromium.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
  )
  const page = await browser.newPage({ viewport: { width: 1370, height: 920 }, serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(5000)
  const snap = async (name) => {
    if (shots) await page.screenshot({ animations: 'disabled', path: shots + '/' + name + '.png' })
  }
  try {
    await page.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url())
      if (u.origin !== origin) return route.abort()
      if (u.pathname.startsWith('/api/')) {
        const r = await route.fetch({ url: local + u.pathname, maxRedirects: 0 })
        return route.fulfill({ response: r })
      }
      const file = resolve(root, '.' + (u.pathname === '/admin' ? '/admin/index.html' : u.pathname))
      if (!file.startsWith(root + sep)) return route.abort()
      try {
        const type = {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.woff2': 'font/woff2',
          '.webp': 'image/webp',
          '.svg': 'image/svg+xml',
          '.png': 'image/png',
          '.json': 'application/json',
        }[extname(file)]
        await route.fulfill({ contentType: type, body: readFileSync(file) })
      } catch {
        await route.fulfill({ status: 404, body: '' })
      }
    })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('WebAuthn.enable')
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    const button = (name) => page.getByRole('button', { name, exact: true })
    const click = async (name) => button(name).click()
    const visible = async (text) =>
      page.getByText(text, { exact: true }).first().waitFor({ state: 'visible' })
    const fit = async (width) => {
      await page.setViewportSize({ width, height: width < 768 ? 854 : 920 })
      const issues = await page.evaluate(() => {
        const problems = []
        if (document.documentElement.scrollWidth > innerWidth) problems.push('page')
        for (const el of document.querySelectorAll(
          'nav[aria-label="Office"] button, .rc-tools button, .rc-dates button, .rc-month, .rc-row, .rc-day, .rc-quick button,.rr-sheet, .rp :is(button,.rp-profile,.rp-address,.rp-next,.rp-letter)',
        )) {
          const rect = el.getBoundingClientRect()
          if (
            rect.width &&
            (rect.right > innerWidth + 1 || rect.left < -1 || el.scrollWidth > el.clientWidth + 2)
          )
            problems.push(el.textContent.slice(0, 20))
        }
        return problems
      })
      assert.deepEqual(issues, [], 'Overflow at ' + width + ' px. ' + issues.join(', '))
    }
    await page.goto(origin + '/admin?tab=' + tab)
    await click('Enter access code')
    await page.locator('input[name=code]').fill('temporary-test-code')
    await click('Continue')
    await click('Create passkey')
    await click('Sign in')

    await exercise({ page, click, button, visible, fit, snap, errors })
    assert.deepEqual(errors, [])
  } catch (error) {
    await snap('error')
    console.log(errors, (await page.locator('body').innerText()).slice(-700))
    throw error
  } finally {
    await browser.close()
    server.close()
    db.close()
    crm.close()
  }
}
