import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  compareAid,
  estimateText,
  introText,
  mhdc,
  newQuote,
  overPlan,
  remainingAid,
  sameQuoteBasis,
  type ProgramQuote,
} from '../src/assistance.ts'
import { defaults, estimate } from '../src/math.ts'
import { budget, fitsLimits, matchingHomes, newBuyer } from '../src/buyer.ts'
import { homes } from '../src/data.ts'

const loan = { ...defaults, rate: 7.15 }
const va: ProgramQuote = {
  ...newQuote('VA'),
  baseRate: '6',
  assistedRate: '6.25',
  financed: '0',
  atClosing: '0',
}
const fha: ProgramQuote = { ...va, type: 'FHA', financed: '4156.25', insurance: '109' }

test('The $250k illustration uses 4% of the mortgage, not the price', () => {
  const v = compareAid(loan).result!
  assert.deepEqual(
    [v.principal, v.second, v.upfront, v.after, v.reduction],
    [237500, 9500, 20000, 10500, 9500],
  )
  assert.deepEqual(
    [v.rate, v.assistedRate, v.monthly, v.assistedMonthly, v.change],
    [7.15, 7.5, 2071, 2127, 56],
  )
  assert.equal(v.monthlyFee, 118.75)
  assert.equal(v.capped, false)
})
test('Only an assisted rate changes, with each buyer override preserved on both sides', () => {
  const t = Object.freeze({
    ...loan,
    percent: 10,
    price: 312500,
    rate: 6.125,
    closing: 4.25,
    tax: 4567,
    insurance: 1975,
    mi: 71.6,
    hoa: 122,
  })
  for (const r of ['5.8', '6.125', '7.125']) {
    const v = compareAid(t, { ...newQuote(), assistedRate: r }).result!
    assert.equal(v.upfront, Math.round(estimate(t).cash))
    assert.equal(v.monthly, Math.round(estimate(t).monthly))
    assert.equal(v.assistedMonthly, Math.round(estimate({ ...t, rate: +r }).monthly))
    assert.equal(Math.sign(v.change), Math.sign(+r - t.rate))
    assert.equal(v.monthlyFee, 71.6)
  }
  assert.equal(compareAid({ ...t, percent: 20 }).result!.monthlyFee, 0)
})
test('The second loan can exceed modeled expenses, but upfront cash can never turn negative', () => {
  const v = compareAid({ ...loan, percent: 3, closing: 0 }).result!
  assert.deepEqual([v.second, v.reduction, v.upfront, v.after, v.capped], [9700, 7500, 7500, 0, true])
  for (const price of [31999, 62909, 100001, 250001, 450025, 566354, 692211])
    for (const percent of [3, 3.5, 5, 8.125, 20, 65])
      for (const closing of [0, 1, 3.25, 6]) {
        const t = { ...loan, price, percent, closing }
        const a = compareAid(t).result!
        assert.equal(a.upfront, Math.round(estimate(t).cash))
        assert.equal(a.after + a.reduction, a.upfront)
        assert.ok(a.after >= 0 && a.after <= a.upfront)
        assert.equal(a.change, a.assistedMonthly - a.monthly)
      }
})
test('No forgiveness in the first five years, then 60 monthly reductions', () => {
  for (const [months, balance] of [
    [0, 9500],
    [36, 9500],
    [60, 9500],
    [61, 9341.67],
    [84, 5700],
    [119, 158.33],
    [120, 0],
    [150, 0],
  ])
    assert.equal(remainingAid(9500, months), balance)
})
test('Exclude cash, investment, incompatible terms, unsupported prices and invalid inputs', () => {
  for (const changes of [
    { percent: 100 },
    { percent: 0 },
    { percent: 2.999 },
    { years: 15 },
    { years: 25 },
    { price: 0 },
    { price: NaN },
    { price: mhdc.max + 1 },
    { tax: -1 },
    { rate: NaN },
    { insurance: Infinity },
  ]) {
    const response = compareAid({ ...loan, ...changes })
    assert.ok(response.issue)
    assert.equal(response.result, undefined)
  }
  assert.equal(compareAid(loan, newQuote(), true).result, undefined)
  for (const input of ['', '-1', '7x', '0', '7.1234', '101', 'NaN', 'Infinity'])
    assert.ok(compareAid(loan, { ...newQuote(), assistedRate: input }).issue)
})
test('FHA and USDA use supplied program fees instead of conventional PMI, including financed amounts once', () => {
  for (const type of ['FHA', 'USDA Guaranteed'] as const) {
    const q = { ...fha, type }
    assert.ok(compareAid(loan, newQuote(type)).issue)
    for (const field of ['assistedRate', 'baseRate', 'insurance', 'financed', 'atClosing'])
      assert.ok(compareAid(loan, { ...q, [field]: '' }).issue)
    assert.ok(compareAid(loan, { ...q, insurance: '0' }).issue)
    assert.ok(compareAid(loan, { ...q, financed: '0' }).issue)
    const v = compareAid({ ...loan, mi: 999 }, q).result!
    assert.equal(v.monthlyFee, 109)
    assert.equal(v.principal, 241656.25)
    assert.equal(v.second, 9666.25)
    assert.equal(v.upfront, 20000)
    const basePayment = (241656.25 * 0.005) / (1 - Math.pow(1.005, -360))
    assert.equal(v.monthly, Math.round(basePayment + 2375 / 12 + 1800 / 12 + 109))
    const paid = compareAid(loan, { ...q, financed: '0', atClosing: '4156.25' }).result!
    assert.equal(paid.principal, 237500)
    assert.equal(paid.upfront, 24156)
    assert.equal(paid.second, 9500)
  }
  assert.ok(compareAid({ ...loan, percent: 3 }, fha).issue)
})
test('VA example requires an explicit funding fee or exemption, and never adds monthly insurance', () => {
  const t = { ...loan, percent: 0, mi: 777 }
  assert.ok(compareAid(t, newQuote('VA')).issue)
  assert.ok(compareAid(t, { ...va, atClosing: '' }).issue)
  const v = compareAid(t, va).result!
  assert.deepEqual([v.monthlyFee, v.principal, v.after], [0, 250000, 0])
  assert.equal(compareAid(t, { ...va, financed: '5000' }).result!.second, 10200)
})
test('A preview never raises a plan cap, alters its shortfall, or changes home matches', () => {
  const a = {
    ...newBuyer(),
    mode: 'Purchase price' as const,
    limit: '250000',
    funds: '10500',
    help: true,
    terms: loan,
    city: 'Still exploring',
  }
  const old = budget(a)
  const matches = matchingHomes(a, homes)
  assert.equal(old.shortfall, 9500)
  const example = compareAid(old.goalTerms!).result!
  assert.equal(example.after, 10500)
  assert.equal(budget(a).cap, 131250)
  assert.deepEqual(budget(a), old)
  assert.deepEqual(matchingHomes(a, homes), matches)
  assert.equal(fitsLimits(a, { ...homes[0], price: 250000 }), false)
  const monthly = { ...a, mode: 'Monthly payment' as const, limit: '600', funds: '' }
  const t = budget(monthly).terms
  assert.equal(t.price, 62909)
  assert.equal(compareAid(t).result!.monthly, 600)
  assert.ok(compareAid(t).result!.assistedMonthly > 600)
})
test('An initial text asks about help without inserting estimates or answers', () => {
  assert.doesNotMatch(introText, /[\d$%]/)
  const extra = estimateText(loan.price, compareAid(loan).result!)
  assert.match(extra, /\$250,000.*\$20,000.*\$10,500.*possible \$9,500/)
  assert.doesNotMatch(extra, /eligib|approved|qualified/i)
})
test('Do not confuse down-payment-only funds with total cash or change quote bases', () => {
  const a = { ...newBuyer(), mode: 'Monthly payment' as const, limit: '2000', funds: '7800' }
  const v = compareAid(loan).result!
  assert.deepEqual(overPlan(v, a), { cash: 2700, monthly: 127 })
  assert.deepEqual(overPlan(v, { ...a, fundsUse: 'down' }), { cash: 0, monthly: 127 })
  assert.deepEqual(overPlan(v, { ...a, unknownFunds: true }), { cash: 0, monthly: 127 })
  assert.deepEqual(overPlan(v, { ...a, mode: 'Purchase price', funds: '0' }), { cash: 10500, monthly: 0 })
  assert.deepEqual(overPlan(v), { cash: 0, monthly: 0 })
  assert.equal(sameQuoteBasis(loan, { ...loan, rate: 6.8 }), true)
  for (const changes of [{ price: 210000 }, { percent: 4 }, { years: 15 }])
    assert.equal(sameQuoteBasis(loan, { ...loan, ...changes }), false)
})
