import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaults, estimate, paymentBreakdown, upfrontBreakdown } from '../src/math.ts'
import {
  calculatorTerms,
  editPayment,
  paymentUnits,
  paymentValue,
  restoreCost,
  type PaymentField,
  type PaymentUnit,
} from '../src/paymentEdit.ts'
import { planLoanAt, type PlanLoan } from '../src/planCosts.ts'
import { budget, newBuyer } from '../src/buyer.ts'

const original = Object.freeze({ ...defaults, rate: 7.15 })
function apply(s: PlanLoan, field: PaymentField, unit: PaymentUnit, value: number) {
  const next = editPayment(s, field, unit, value)
  if (typeof next === 'string') assert.fail(next)
  return next
}
function near(actual: number, value: number, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - value) < tolerance, actual + ' vs ' + value)
}

test('phone example lets the buyer replace two estimates without changing the loan or original draft', () => {
  const before = estimate(original)
  assert.deepEqual(paymentBreakdown(before), {
    pi: 1604,
    tax: 198,
    insurance: 150,
    mi: 119,
    hoa: 0,
    principal: 189,
    interest: 1415,
  })
  assert.equal(Math.round(before.monthly), 2071)
  const bill = apply(original, 'tax', 'yearly', 3600)
  const quote = apply(bill, 'insurance', 'monthly', 75)
  assert.equal(paymentValue(quote, 'tax', 'monthly'), 300)
  assert.equal(paymentValue(quote, 'insurance', 'yearly'), 900)
  assert.equal(Math.round(estimate(quote).monthly), 2098)
  assert.equal(estimate(quote).cash, 20000)
  assert.equal(estimate(quote).pi, before.pi)
  const twenty = apply(quote, 'down', 'percent', 20)
  assert.equal(Math.round(estimate(twenty).monthly), 1726)
  assert.equal(estimate(twenty).mi, 0)
  assert.equal(estimate(original).annualTax, 2375)
})

test('manual mortgage insurance switches off at 20% and returns below, including when the quote is zero', () => {
  for (const fee of [0, 93.12]) {
    const quote = apply(original, 'mi', 'monthly', fee)
    for (const down of [19.9999, 20, 20.0001, 30, 100, 15, 0]) {
      const next = apply(quote, 'down', 'percent', down)
      assert.equal(estimate(next).mi, down < 20 ? fee : 0)
      assert.equal(next.mi, fee)
      if (down >= 20) assert.equal(typeof editPayment(next, 'mi', 'monthly', 100), 'string')
    }
    assert.equal(estimate(restoreCost(quote, 'mi')).mi, estimate(original).mi)
  }
})

test('manual bills preserve cents, zero, multiple periods and individual resets', () => {
  const quoted = apply(
    apply(apply(original, 'insurance', 'yearly', 875.23), 'tax', 'monthly', 0),
    'hoa',
    'yearly',
    999.97,
  )
  assert.equal(quoted.tax, 0)
  near(paymentValue(quoted, 'hoa', 'yearly'), 999.97)
  assert.equal(paymentValue(quoted, 'insurance', 'yearly'), 875.23)
  near(estimate(quoted).annualInsurance / 12, 875.23 / 12)
  const repriced = calculatorTerms({ ...quoted, price: 420000 })
  assert.equal(estimate(repriced).annualInsurance, 875.23)
  assert.equal(estimate(repriced).annualTax, 0)
  const auto = restoreCost(repriced, 'tax')
  assert.equal(estimate(auto).annualTax, 3990)
  assert.equal(auto.insurance, 875.23)
  near(auto.hoa, 999.97 / 12)
  assert.equal(apply(auto, 'tax', 'monthly', 175.18).tax, 2102.16)
  assert.deepEqual(paymentUnits('hoa'), ['monthly', 'yearly'])
})

test('percentage entries track the right base, survive handoff and can be replaced by a fixed bill', () => {
  const byRate = apply(
    apply(apply(original, 'mi', 'percent', 0.5), 'tax', 'percent', 1.2),
    'insurance',
    'percent',
    0.4,
  )
  const moved = calculatorTerms({ ...byRate, price: 400000 })
  const cost = estimate(moved)
  assert.equal(cost.annualTax, 4800)
  assert.equal(cost.annualInsurance, 1600)
  near(cost.mi, (380000 * 0.005) / 12)
  near(paymentValue(moved, 'mi', 'percent'), 0.5)
  const fixed = apply(moved, 'insurance', 'monthly', 100)
  assert.equal(fixed.insuranceRate, undefined)
  const plan = budget({ ...newBuyer(), mode: 'Purchase price', limit: '300000', terms: fixed })
  assert.equal(plan.cost.annualInsurance, 1200)
  assert.equal(plan.cost.annualTax, 3600)
  near(plan.cost.mi, (285000 * 0.005) / 12)
  assert.equal(restoreCost(byRate, 'tax').taxRate, undefined)
  assert.equal(restoreCost(byRate, 'tax').tax, null)
})

test('upfront cash, down, closing and loan adjustments balance to the same price', () => {
  const closed = apply(original, 'closing', 'dollars', 4000)
  const set = apply(closed, 'cash', 'dollars', 29000)
  assert.equal(set.fixedDown, 25000)
  assert.equal(set.percent, 10)
  const moved = calculatorTerms({ ...set, price: 300000 })
  near(estimate(moved).cash, 29000)
  near(estimate(planLoanAt(moved, 410000)).cash, 29000)
  const loan = apply(moved, 'loan', 'dollars', 240000)
  assert.equal(loan.percent, 20)
  assert.equal(estimate(loan).mi, 0)
  const back = apply(apply(loan, 'closing', 'percent', 2.5), 'down', 'percent', 5)
  assert.equal(back.fixedDown, undefined)
  assert.equal(back.fixedClosing, undefined)
  assert.equal(estimate(back).cash, 22500)
  const paid = apply(back, 'loan', 'dollars', 0)
  assert.equal(estimate(paid).pi, 0)
  assert.equal(estimate(paid).mi, 0)
})

test('monthly budget and P&I use the same forward math, holding dollars or percentages down', () => {
  const manual = apply(apply(original, 'tax', 'yearly', 3855), 'insurance', 'monthly', 77.88)
  for (const fixedDown of [undefined, 0, 20000, 50000]) {
    for (const rate of [0, 7.15]) {
      const base = calculatorTerms({ ...manual, fixedDown, rate })
      for (const field of ['monthly', 'pi'] as const) {
        for (const target of [900, 1600, 2300, 4500]) {
          const next = apply(base, field, 'monthly', target)
          assert.equal(next.rate, rate)
          assert.equal(next.fixedDown, fixedDown)
          assert.equal(next.tax, manual.tax)
          assert.equal(next.insurance, manual.insurance)
          assert.ok(estimate(next)[field] <= target + 1e-7)
          assert.ok(estimate(calculatorTerms({ ...next, price: next.price + 1 }))[field] > target)
          assert.equal(Math.round(estimate(next)[field]), target)
          if (fixedDown === undefined) assert.equal(next.percent, 5)
          else near(estimate(next).down, fixedDown)
        }
      }
    }
  }
})

test('unreachable budgets at the 20% threshold surface an explanation instead of a misleading result', () => {
  const s = apply(original, 'down', 'dollars', 50000)
  const goal = estimate(s).monthly + 35
  assert.match(String(editPayment(s, 'monthly', 'monthly', goal)), /20%/)
  assert.equal(estimate(s).mi, 0)
  assert.equal(typeof editPayment(s, 'monthly', 'monthly', 40), 'string')
})

test('cash purchases handle a total budget, fixed monthly bills and direct price edits', () => {
  const cash = apply(original, 'down', 'percent', 100)
  const edited = apply(cash, 'cash', 'dollars', 250001)
  assert.equal(edited.percent, 100)
  assert.equal(edited.price, Math.floor(250001 / 1.03))
  const repriced = apply(edited, 'price', 'dollars', 180000)
  assert.equal(estimate(repriced).loan, 0)
  assert.equal(estimate(repriced).cash, 185400)
  const fixed = apply(apply(repriced, 'tax', 'monthly', 111), 'insurance', 'monthly', 75)
  assert.match(String(editPayment(fixed, 'monthly', 'monthly', 250)), /fixed/)
})

test('invalid or unsupported edits cannot corrupt the loan', () => {
  for (const value of [NaN, -1, Infinity, -Infinity, 1e308]) {
    assert.equal(typeof editPayment(original, 'insurance', 'monthly', value), 'string')
  }
  for (const field of ['down', 'closing', 'loan'] as const) {
    assert.equal(typeof editPayment(original, field, 'dollars', 300000), 'string')
  }
  assert.equal(typeof editPayment(original, 'cash', 'dollars', 1000), 'string')
  assert.equal(typeof editPayment(original, 'cash', 'dollars', 260000), 'string')
  assert.equal(typeof editPayment(original, 'tax', 'percent', 101), 'string')
  assert.equal(typeof editPayment(original, 'hoa', 'percent', 1), 'string')
  assert.equal(typeof editPayment(original, 'monthly', 'monthly', 1e8), 'string')
  assert.equal(estimate(original).cash, 20000)
})

test('rounded rows reconcile after changing amount units', () => {
  const base = apply(apply(original, 'mi', 'yearly', 1300.11), 'tax', 'percent', 1.1234)
  for (let price = 140011; price < 540000; price += 7753) {
    const s = apply(calculatorTerms({ ...base, price }), 'cash', 'dollars', 37222.55)
    const m = estimate(s)
    const parts = paymentBreakdown(m)
    const cash = upfrontBreakdown(m)
    assert.equal(parts.tax + parts.pi + parts.mi + parts.hoa + parts.insurance, Math.round(m.monthly))
    assert.equal(parts.principal + parts.interest, parts.pi)
    assert.equal(cash.down + cash.closing, Math.round(m.cash))
    assert.equal(cash.down + cash.loan, price)
    near(m.cash, 37222.55, 0.006)
  }
})
