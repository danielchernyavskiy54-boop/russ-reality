import assert from 'node:assert/strict'
import { clients, changeClients } from '../server/clients.mjs'
import { importPartners } from '../server/partners.mjs'
import { dayOf } from '../src/desk/model.ts'
import { checkOffice } from './check-office.mjs'
const crm = clients()
const seed = Array.from({ length: 12 }, (_, i) => ({
  name:
    i === 0
      ? 'Cedar Studio'
      : i === 1
        ? 'Workshop & Moving Company of Southwest Missouri'
        : 'Test business ' + i,
  contact: 'Pat',
  category: i ? 'Moving' : 'Builder',
  email: 'contact' + i + '@example.invalid',
  guide: 'buy-and-sell',
  campaign: 'email_test_' + i,
  subject: 'When is a good time to sell?',
  intro: 'What would help a homeowner plan a move?',
  response: 'Here is the guide you requested.',
}))
importPartners(crm, seed)
changeClients(crm, 'Russ', 'person', {
  name: 'Test Lead',
  phone: '4175550155',
  email: '',
  intent: 'Seller',
  source: 'Referral',
})
const box = { enabled: false, connected: false, configured: false, sender: '', address: '' }
const sent = []
const mail = {
  status: () => box,
  call: async (actor, b) => {
    if (b.kind === 'check')
      return {
        messages: [
          {
            from: seed[0].email,
            remote: 'reply1',
            thread: 'thread1',
            messageId: '<reply@example.invalid>',
            at: new Date().toISOString(),
            body: 'Please share that guide.',
            subject: 'Re: ' + seed[0].subject,
          },
        ],
      }
    assert.equal(b.kind, 'send')
    assert.match(b.to, /@example\.invalid$/)
    sent.push(b)
    return { status: 'Sent', thread: 'thread1', remote: 'test' + sent.length, messageId: b.messageId }
  },
}

await checkOffice(
  { crm, mail, tab: 'partners', shots: process.env.PARTNER_SHOTS },
  async ({ page, click, button, visible, fit, snap, errors }) => {
    await visible('Suggested introduction')
    await page.evaluate(() => document.fonts.ready)
    await snap('desktop')
    for (const w of [1440, 1080, 1001, 940, 810, 768, 720, 390, 355, 320]) await fit(w)
    await fit(390)
    await snap('phone')
    await page.locator('.rp-rows button').first().click()
    await click('Write email')
    await visible('Save draft')
    await snap('compose')
    assert.equal(await button('Review email').count(), 0)
    await page.locator('textarea').fill('Test only. Can I share a guide?')
    await click('Save draft')
    await visible('Edit draft')
    await page.reload()
    await page.locator('.rp-rows button').first().click()
    await visible('Test only. Can I share a guide?')
    assert.equal(sent.length, 0)
    await click('Log activity')
    await page.locator('textarea').fill('Fixture note')
    await click('Save activity')
    await visible('Fixture note')
    await page.locator('.rp-next button').first().click()
    await page.locator('input[type=date]').fill(dayOf())
    await click('Save next step')
    await visible('Follow up Today')
    await page.locator('.rp-next button').last().click()
    await page.locator('dialog input[type=search]').fill('Test Lead')
    await page.locator('dialog .rr-hit').first().click()
    await page.locator('.rp-next button').filter({ hasText: '1 referral' }).waitFor()
    await page.locator('.rp-next button').last().click()
    await click('Add a new referred lead')
    const label = page.locator('dialog input[name="campaign"]')
    assert.equal(await label.inputValue(), 'email_test_0')
    await page.locator('dialog input[name="name"]').fill('Second referral')
    await page.locator('dialog input[name="email"]').fill('another@example.invalid')
    await page.locator('dialog').getByRole('button', { name: 'Add lead', exact: true }).click()
    await page.getByRole('dialog', { name: 'Second referral' }).waitFor()
    await click('Close panel')
    await page.locator('.rp-next button').filter({ hasText: '2 referrals' }).waitFor()
    await click('Today')
    await page.locator('button.rr-event').filter({ hasText: 'Cedar Studio' }).click()
    await visible('Edit draft')
    await snap('detail')
    await click('All partners')
    await click('Add partner')
    await page.locator('input[name=name]').fill('Additional partner')
    await page.locator('input[name=email]').fill('add@example.invalid')
    await page.locator('dialog').getByRole('button', { name: 'Add partner' }).click()
    await page.getByRole('heading', { name: 'Additional partner' }).waitFor()
    assert.equal(sent.length, 0)
    Object.assign(box, {
      enabled: true,
      connected: true,
      configured: true,
      sender: 'writer@example.invalid',
      address: '100 Test Road, Test City, MO 00000',
    })
    await fit(1280)
    await page.reload()
    await click('Edit draft')
    await click('Review email')
    await visible('Send to ' + seed[0].email)
    assert.equal(sent.length, 0)
    await click('Send to ' + seed[0].email)
    await visible('Write reply')
    assert.equal(sent.length, 1)
    await click('Check replies')
    await visible('Please share that guide.')
    await snap('reply')
    await click('Write reply')
    await click('Add guide link')
    assert.match(await page.locator('textarea').inputValue(), /utm_campaign=email_test_0/)
    await click('Save draft')
    await visible('Edit draft')
    assert.equal(sent.length, 1)
    assert.deepEqual(errors, [])
    console.log(
      'Partners UI passed. Passkey sign-in, navigation, responsive layout, draft, notes, reminders, referrals, simulated send and threaded reply.',
    )
  },
)
