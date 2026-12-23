import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estimate, defaults } from '../src/math.ts'
import { homes, matches } from '../src/data.ts'
test('Fixed term principal and interest plus recurring housing costs', () => {
  const m = estimate({
    ...defaults,
    price: 250000,
    percent: 20,
    rate: 6,
    tax: 3000,
    insurance: 1800,
    mi: 0,
    hoa: 30,
  })
  assert.equal(m.pi.toFixed(2), '1199.10')
  assert.equal(m.monthly.toFixed(2), '1629.10')
  assert.equal(m.cash, 57500)
  assert.equal(m.interest.toFixed(2), '231676.38')
})
test('Zero interest and cash purchase keep non-loan costs', () => {
  const m = estimate({ ...defaults, price: 200000, percent: 10, rate: 0 })
  assert.equal(m.pi, 500)
  assert.equal(m.interest, 0)
  assert.equal(estimate({ ...defaults, percent: 100 }).monthly.toFixed(2), '347.92')
})
test('Filters combine location, budget and features', () => {
  const get = (q: string) => homes.filter((h) => matches(h, new URLSearchParams(q))).map((h) => h.id)
  assert.deepEqual(get('q=65714&max=400000&land=2&beds=3&f3=yes'), ['clover-field'])
  assert.deepEqual(get('q=65714&max=300000'), [])
  assert.deepEqual(get('q=Springfield&garage=3'), ['stone-hollow'])
})
