import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { clients, deskData, receive, changeClients } from '../server/clients.mjs'
import { campaign, rememberCampaign } from '../src/entry.ts'
import { dayOf } from '../src/desk/model.ts'
import {
  channels,
  pilotCap,
  campaignURL,
  searchPerformance,
  costPerMeeting,
  pilotResults,
  combine,
} from '../src/desk/campaigns.ts'

test('organic reporting opens only the verified property, apart from paid ad tracking', () => {
  const report = new URL(searchPerformance)
  assert.equal(report.origin, 'https://search.google.com')
  assert.equal(report.pathname, '/search-console/performance/search-analytics')
  assert.deepEqual([...report.searchParams], [['resource_id', 'https://russrealty417.com/']])
  assert.equal(report.hash, '')
  assert.equal(channels[0].name, 'Google Ads')
  assert.equal(channels[0].medium, 'cpc')
})

function fixture(t) {
  const db = clients()
  t.after(() => db.close())
  const data = () => deskData(db, 'Pilot')
  const results = () => pilotResults(data())
  const lead = (sourceIndex, offerIndex, id) => {
    const ch = channels[sourceIndex]
    const uri = new URL(campaignURL(ch, ch.offers[offerIndex].code))
    rememberCampaign(uri.search)
    receive(db, {
      name: 'Test owner',
      email: 'test' + id + '@example.invalid',
      phone: '',
      message: 'Compare the credits',
      topic: 'Valuation',
      intent: 'Both',
      requestId: randomUUID(),
      consent: 'contact-v1',
      sharePlan: false,
      shareNumbers: false,
      ...campaign(),
    })
  }
  return { db, data, results, lead, save: (method, args) => changeClients(db, 'Pilot', method, args) }
}
test('every pilot link reaches the existing form label parser and the correct first-source report', (t) => {
  const { data, results, lead, save } = fixture(t)
  assert.equal(pilotCap, 50000)
  let id = 0
  const codes = new Set()
  for (const [i, ch] of channels.entries()) {
    for (const [o, offer] of ch.offers.entries()) {
      assert.ok(!codes.has(offer.code))
      codes.add(offer.code)
      const uri = new URL(campaignURL(ch, offer.code))
      assert.equal(uri.origin, 'https://russrealty417.com')
      assert.deepEqual([...uri.searchParams.keys()], ['utm_source', 'utm_medium', 'utm_campaign'])
      assert.equal(uri.pathname + uri.hash, offer.path)
      assert.match(offer.code, /^[a-z0-9_-]{1,60}$/)
      lead(i, o, ++id)
      const p = data().people.find((person) => person.campaign === offer.code)
      assert.equal(p.source, ch.source)
      assert.equal(p.medium, ch.medium)
      save('spend', { source: ch.source, campaign: offer.code, day: dayOf(), cents: 100 * id })
      const row = results().find((r) => r.code === offer.code)
      assert.deepEqual(row.figures, { spend: 100 * id, leads: 1, held: 0, closed: 0, received: null })
    }
  }
  assert.throws(() => campaignURL(channels[0], 'unknown'))
  assert.equal(codes.size, 7)
  assert.deepEqual(combine(results().map((r) => r.figures)), {
    spend: 2800,
    leads: 7,
    held: 0,
    closed: 0,
    received: null,
  })
})
test('paper campaigns match the public handouts down to anchor and parameter order', () => {
  const links = channels[2].offers.map((o) => campaignURL(channels[2], o.code))
  assert.deepEqual(links, [
    'https://russrealty417.com/sell?utm_source=website&utm_medium=print&utm_campaign=paper_net_v1#proceeds',
    'https://russrealty417.com/financing?utm_source=website&utm_medium=print&utm_campaign=paper_bill_v1',
    'https://russrealty417.com/contact?utm_source=website&utm_medium=print&utm_campaign=paper_lot_v1',
  ])
})
test('a returning seller/buyer, reschedules and repeat meetings cannot inflate held contacts', (t) => {
  const { data, lead, save, results } = fixture(t)
  lead(0, 0, 1)
  lead(1, 0, 1)
  const person = data().people[0].id
  assert.equal(data().people.length, 1)
  assert.equal(data().deals.length, 2)
  assert.equal(results()[0].figures.leads, 1)
  assert.equal(results()[2].figures.leads, 0)
  save('activity', { person, kind: 'Appointment', due: dayOf() + 'T12:00' })
  save('activity', { person, kind: 'Replied' })
  save('activity', { person, kind: 'Call' })
  assert.equal(results()[0].figures.held, 0)
  for (let n = 0; n < 2; n++) save('activity', { person, kind: 'Meeting' })
  assert.equal(results()[0].figures.held, 1)
  assert.equal(costPerMeeting(results()[0].figures), null)
  save('spend', { source: 'Website', campaign: 'search_net_v1', day: dayOf(), cents: 5900 })
  assert.equal(results()[0].figures.spend, null)
  save('spend', { source: 'Google', campaign: 'search_net_v1', day: dayOf(), cents: 9999 })
  assert.equal(costPerMeeting(results()[0].figures), 9999)
})
test('exclude unrelated campaigns and unpaid commissions, keep paid zero separate from missing', (t) => {
  const { data, lead, save, results } = fixture(t)
  const figures = () => combine(results().map((row) => row.figures))
  assert.equal(costPerMeeting(figures()), null)
  save('spend', { source: 'Google', campaign: 'other', day: dayOf(), cents: 12000 })
  lead(2, 0, 1)
  for (const deal of data().deals)
    save('deal', {
      ...deal,
      stage: 'Closed',
      value: 30000000,
      gross: 300000,
      split: 60000,
      fees: 20000,
      referral: 10000,
      closeDate: dayOf(),
    })
  assert.deepEqual(figures(), { spend: null, leads: 1, held: 0, closed: 2, received: null })
  save('deal', { ...data().deals[0], paid: dayOf() })
  assert.equal(figures().received, 210000)
  save('deal', { ...data().deals[1], paid: dayOf() })
  assert.equal(figures().received, 420000)
  assert.equal(combine([{ ...figures(), received: 0 }]).received, 0)
  assert.equal(costPerMeeting({ ...figures(), held: 0, spend: 300 }), null)
  assert.equal(costPerMeeting({ ...figures(), held: 3, spend: 1100 }), 367)
})
