import assert from 'node:assert/strict'
import test from 'node:test'
import { dollarsAt, hasBase, percentageOf, priced, readAmount } from '../src/amounts.ts'
import { budget, fitsLimits, newBuyer, paymentForHome, termsFor, type Buyer } from '../src/buyer.ts'
import { homes } from '../src/data.ts'
import { defaults, estimate } from '../src/math.ts'
import { compareOffer, proceeds, proceedsSummary, saleAmounts } from '../src/proceeds.ts'
import { compareAid, newQuote } from '../src/assistance.ts'

test('Dollar and percent conversions handle cents, monthly values, empty, zero and missing prices', () => {
  assert.equal(dollarsAt(5, 250000), '12500')
  assert.equal(percentageOf('12500', 250000), 5)
  assert.equal(dollarsAt(2.375, 250001), '5937.52')
  assert.equal(dollarsAt(1.005, 100), '1.01')
  assert.equal(dollarsAt(0.6, 200000, 12), '100')
  assert.equal(percentageOf('100', 200000, 12), 0.6)
  assert.equal(percentageOf('', 250000), undefined)
  assert.equal(percentageOf('0', 250000), 0)
  assert.equal(dollarsAt(0, 250000), '0')
  for (const n of [NaN, Infinity, 0, -10]) {
    assert.equal(hasBase(n), false)
    assert.equal(percentageOf('100', n), undefined)
    assert.equal(dollarsAt(5, n), '')
  }
  assert.equal(priced('100.12', undefined, 0), '100.12')
})

test('Monetary paste and decimal entry keep precision without silently accepting invalid units', () => {
  assert.equal(readAmount('$12,345.67', false), '12345.67')
  assert.equal(readAmount('0.', false), '0.')
  assert.equal(readAmount('.5%', true), '0.5')
  assert.equal(readAmount('2.0125', true), '2.0125')
  assert.equal(readAmount('', false), '')
  for (const invalid of ['-1', '4%', '1.223', '1,2', '1e7', 'NaN'])
    assert.equal(readAmount(invalid, false), null)
  for (const invalid of ['-1', '$40', '2.25778', '1e7']) assert.equal(readAmount(invalid, true), null)
})

test('Seller costs recalculate on each offer, with separate credits and fixed dollars preserved', () => {
  const sale = {
    price: '250000',
    payoff: '140000',
    fees: '',
    closing: '2000',
    credits: '',
    rates: { fees: 2.5, credits: 1 },
  }
  assert.equal(proceeds(sale).net, 99250)
  assert.equal(proceeds({ ...sale, price: '' }).complete, false)
  assert.equal(saleAmounts({ ...sale, price: '300000' }).fees, '7500')
  assert.equal(compareOffer(sale, { price: '300000', credits: '1000' })?.net, 149500)
  const alt = { price: '300000', credits: '', creditRate: 2 }
  assert.deepEqual(compareOffer(sale, alt), { net: 144500, difference: 45250 })
  assert.match(JSON.stringify(proceedsSummary(sale, alt)), /144,500/)
  assert.match(JSON.stringify(proceedsSummary(sale, alt)), /6,000/)
  assert.equal(compareOffer(sale, { price: '300000', credits: '' }), null)
})

test('Fixed plan amounts and annual rates resolve independently for each home and normal loan', () => {
  const buyer = newBuyer()
  buyer.terms = {
    ...defaults,
    fixedDown: 20000,
    fixedClosing: 4000,
    taxRate: 1.2,
    insuranceRate: 0.75,
    miRate: 0.6,
  }
  for (const price of [100000, 160000, 250000, 289475]) {
    const values = paymentForHome({ ...homes[0], price, hoa: 35 }, buyer)
    assert.ok(Math.abs(values.down - 20000) < 1e-7)
    assert.equal(values.closing, 4000)
    assert.equal(values.annualTax, (price * 1.2) / 100)
    assert.equal(values.annualInsurance, (price * 0.75) / 100)
    assert.equal(values.mi, price <= 100000 ? 0 : ((price - 20000) * 0.6) / 1200)
    assert.equal('fixedDown' in values.terms, false)
    assert.equal('taxRate' in values.terms, false)
  }
  assert.equal(estimate(termsFor({ ...buyer, mode: 'Cash purchase' }, 250000)).cash, 254000)
  assert.equal(estimate(termsFor(buyer, 15000)).loan, 0)
})

test('Monthly and savings limits use the same amounts as each individual listing', () => {
  for (const fixedDown of [undefined, 0, 10000, 38500])
    for (const fixedClosing of [undefined, 0, 4500])
      for (const fundsUse of ['down', 'total'] as const)
        for (const hoa of [0, 88, 1500]) {
          const a: Buyer = {
            ...newBuyer(),
            mode: 'Monthly payment',
            limit: '1775',
            funds: '44000',
            fundsUse,
            terms: { ...defaults, fixedDown, fixedClosing, taxRate: 1.05, miRate: 0.52, insuranceRate: 0.74 },
          }
          const b = budget(a, hoa)
          assert.equal(b.target, budget({ ...a, funds: '1' }, hoa).target)
          assert.ok(Number.isFinite(b.cap))
          if (b.cap > 0) assert.ok(fitsLimits(a, { ...homes[0], price: b.cap, hoa }))
          assert.equal(fitsLimits(a, { ...homes[0], price: b.cap + 1, hoa }), false)
        }
})

test('Lender percentages convert to the same quote as monthly and upfront amounts', () => {
  const base = estimate(defaults).loan
  const q = {
    ...newQuote('FHA'),
    baseRate: '6',
    assistedRate: '6.5',
    financed: dollarsAt(1, base),
    atClosing: '0',
    insurance: dollarsAt(0.48, base, 12),
  }
  const result = compareAid(defaults, q).result
  assert.equal(result?.fee, 2375)
  assert.equal(result?.monthlyFee, 95)
  assert.equal(compareAid(defaults, { ...q, insurance: '' }).result, undefined)
})

test('A fixed down payment above available cash keeps the original target and flags the gap', () => {
  const a: Buyer = {
    ...newBuyer(),
    mode: 'Purchase price',
    limit: '250000',
    funds: '10000',
    terms: { ...defaults, fixedDown: 15000, fixedClosing: 2500 },
  }
  const result = budget(a)
  assert.equal(result.cap, 0)
  assert.equal(result.fixedGap, true)
  assert.equal(result.goalTerms?.price, 250000)
  assert.equal(result.shortfall, 7500)
  assert.equal(fitsLimits(a, { ...homes[0], price: 6000, hoa: 0 }), false)
  assert.equal(budget({ ...a, funds: '17500' }).cap, 250000)
  assert.equal(budget({ ...a, funds: '15000', fundsUse: 'down' }).cap, 250000)
})
