import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newBuyer, budget, matchingHomes, describeBuyer, termsFor, kinds, type Buyer } from '../src/buyer.ts'
import { estimate } from '../src/math.ts'
import { homes, matches } from '../src/data.ts'
import { articles } from '../src/editorial.ts'
import { metadata, paths } from '../src/seo.ts'

function answers(partial: Partial<Buyer> = {}): Buyer {
  return {
    ...newBuyer(),
    city: 'Still exploring',
    kind: 'Still deciding',
    mode: 'Monthly payment',
    limit: '2300',
    unknownFunds: true,
    ...partial,
  }
}
test('Nixa below $200k stays empty and cannot fall back to a more expensive or distant property', () => {
  const a = answers({ mode: 'Purchase price', limit: '199999', city: 'Nixa' })
  assert.deepEqual(matchingHomes(a, homes), [])
  a.limit = '375000'
  assert.deepEqual(
    matchingHomes(a, homes),
    homes.filter((h) => matches(h, new URLSearchParams('q=Nixa&max=375000'))),
  )
  assert.equal(matchingHomes({ ...a, city: 'Another area' }, homes).length, 0)
})
test('Price ceiling agrees to the dollar with calculator at different rates, terms, HOA and down payments', () => {
  for (const percent of [0, 3, 5, 10, 20, 35])
    for (const rate of [0, 5.25, 6.5, 8])
      for (const years of [15, 30])
        for (const hoa of [0, 150]) {
          const a = answers()
          Object.assign(a.terms, { percent, rate, years, hoa })
          const { cap, cost } = budget(a)
          assert.ok(cost.monthly <= 2300 + 1e-7)
          assert.ok(estimate(termsFor(a, cap + 1)).monthly > 2300)
        }
})
test('Savings cap, down payment, and closing costs all use one scenario', () => {
  const a = answers({ funds: '20000', unknownFunds: false })
  const { cap, cost } = budget(a)
  assert.equal(cap, 250000)
  assert.equal(cost.cash, 20000)
  assert.equal(Math.round(cost.monthly), 1968)
  assert.equal(budget({ ...a, funds: '0' }).cap, 0)
  assert.equal(matchingHomes({ ...a, limit: '200' }, homes).length, 0)
})
test('Per-home HOA costs determine eligibility and cash buyers skip principal and interest', () => {
  const h = homes[0],
    a = answers()
  a.limit = String(Math.ceil(estimate(termsFor(a, h.price, 0)).monthly))
  assert.equal(matchingHomes(a, [h]).length, 0)
  assert.equal(matchingHomes(a, [{ ...h, hoa: 0 }]).length, 1)
  const cash = answers({ mode: 'Cash purchase', limit: '', funds: '257500', unknownFunds: false })
  const model = budget(cash)
  assert.equal(model.cap, 250000)
  assert.equal(model.cost.monthly.toFixed(2), '347.92')
  assert.equal(model.cost.pi, 0)
  assert.equal(model.cost.mi, 0)
})
test('Unknown budgets are labelled examples and property filters still apply', () => {
  const a = answers({ mode: 'Not sure yet', kind: kinds[1] })
  assert.equal(budget(a).cap, Infinity)
  assert.deepEqual(
    matchingHomes(a, homes).map((h) => h.name),
    ['Lantern Court', 'Oak Terrace'],
  )
  assert.deepEqual(matchingHomes(a, []), [])
  assert.ok(matchingHomes({ ...a, kind: kinds[3] }, homes).every((h) => h.land >= 1))
})
test('Email summary separates private answers from general preferences', () => {
  const a = answers({ funds: '14789', unknownFunds: false, stage: 'Preapproved', help: true })
  const summary = describeBuyer(a)
  assert.doesNotMatch(JSON.stringify(summary.general), /2,300|14,789|Preapproved|assistance/)
  assert.match(JSON.stringify(summary.privateDetails), /14,789/)
  assert.match(JSON.stringify(summary.privateDetails), /Preapproved/)
})
test('Canonical links and shared images use the official HTTPS domain on every page', () => {
  for (const path of paths) {
    const { url, image } = metadata(path)
    assert.equal(url, 'https://russrealty417.com' + path)
    assert.equal(new URL(image).origin, 'https://russrealty417.com')
  }
})
test('Guide URLs are unique, sourced, pre-renderable and have their own descriptions', () => {
  assert.equal(paths.length, new Set(paths).size)
  for (const a of articles) {
    const path = '/insights/' + a.id
    assert.ok(a.sources.length > 0)
    assert.ok(a.sources.every((s) => s.url.startsWith('https://')))
    assert.ok(paths.includes(path))
    assert.equal(metadata(path).description, a.excerpt)
  }
})
