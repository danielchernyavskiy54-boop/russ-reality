import test from 'node:test'
import assert from 'node:assert/strict'
import {
  budget,
  describeBuyer,
  fitsLimits,
  matchingHomes,
  newBuyer,
  paymentForHome,
  type Buyer,
} from '../src/buyer.ts'
import { homes } from '../src/data.ts'
import {
  amountAt,
  asPercent,
  defaults,
  estimate,
  exampleLoan,
  paymentBreakdown,
  priceForPayment,
} from '../src/math.ts'
import {
  compareOffer,
  emptySale,
  emptyProceeds,
  proceeds,
  proceedsSummary,
  sellerSummary,
} from '../src/proceeds.ts'

function buyer(p: Partial<Buyer> = {}): Buyer {
  return {
    ...newBuyer(),
    city: 'Still exploring',
    kind: 'Still deciding',
    mode: 'Monthly payment',
    limit: '2500',
    funds: '10000',
    ...p,
  }
}

test('A $600 total monthly budget leaves room for the loan, taxes and both kinds of insurance', () => {
  const a = buyer({ limit: '600', unknownFunds: true })
  const { cap, cost, terms } = budget(a)
  assert.equal(cap, 66471)
  assert.equal(cost.loan.toFixed(2), '63147.45')
  assert.equal(cost.cash.toFixed(2), '5317.68')
  assert.equal(cost.pi.toFixed(2), '399.13')
  assert.equal(cost.firstInterest.toFixed(2), '342.05')
  assert.equal(cost.firstPrincipal.toFixed(2), '57.09')
  assert.equal(cost.annualTax.toFixed(2), '631.47')
  assert.equal(cost.annualInsurance, 1400)
  assert.equal(cost.mi.toFixed(2), '31.57')
  assert.equal(cost.monthly.toFixed(2), '600.00')
  assert.ok(cost.monthly <= 600)
  assert.ok(estimate(amountAt(terms, cap + 1)).monthly > 600)
  assert.deepEqual(estimate(exampleLoan(cap)), cost)
  assert.deepEqual(paymentBreakdown(cost), {
    pi: 399,
    tax: 53,
    insurance: 117,
    mi: 31,
    hoa: 0,
    principal: 57,
    interest: 342,
  })
  const summary = describeBuyer(a).privateDetails
  assert.equal(summary['Example search price'], '$66,471')
  assert.equal(summary['Monthly estimate'], '$600')
})

test('Only explicit quotes reproduce the old $510 deduction. Zero is a valid override.', () => {
  const terms = { ...defaults, tax: 3000, insurance: 1800, mi: 110 }
  const m = budget(buyer({ terms, limit: '600', unknownFunds: true }))
  assert.equal(m.minimumMonthly, 510)
  assert.equal(m.cap, 14988)
  assert.equal(priceForPayment(terms, 510), 0)
  assert.equal(priceForPayment({ ...terms, tax: 0, insurance: 0, mi: 0 }, 600), 99922)
  assert.equal(priceForPayment({ ...terms, tax: null, insurance: null, mi: null }, 600), 66471)
  assert.equal(estimate(amountAt(terms, 80000)).annualTax, 3000)
  assert.equal(estimate(amountAt(terms, 80000, 20)).mi, 0)
})

test('Automatic costs scale with price and loan while individual overrides stay fixed', () => {
  const a = estimate(exampleLoan(250000))
  const b = estimate(exampleLoan(500000))
  assert.equal(b.annualInsurance, a.annualInsurance * 2)
  assert.equal(b.annualTax, a.annualTax * 2)
  assert.equal(b.mi, a.mi * 2)
  assert.equal(estimate(exampleLoan(250000, 10)).mi, 112.5)
  assert.equal(estimate(exampleLoan(250000, 20)).mi, 0)
  const quote = { ...exampleLoan(90000), insurance: 950.24, mi: 0 }
  const changed = estimate(amountAt(quote, 350000, 10))
  assert.equal(changed.annualInsurance, 950.24)
  assert.equal(changed.mi, 0)
  assert.equal(changed.annualTax, 3325)
  assert.equal(estimate({ ...quote, insurance: null }).annualInsurance, 1400)
})

test('Whole-dollar prices round-trip at the insurance threshold and with mixed costs', () => {
  for (const terms of [
    defaults,
    { ...defaults, insurance: 0, hoa: 33.27 },
    { ...defaults, tax: 765.43, mi: 9.15 },
    { ...defaults, rate: 0, percent: 20 },
  ]) {
    for (const price of [1, 10000, 66471, 194444, 194445, 250000, 1800000]) {
      const m = estimate(amountAt(terms, price))
      assert.equal(priceForPayment(terms, m.monthly), price)
      const { pi, tax, insurance, mi, hoa, principal, interest } = paymentBreakdown(m)
      assert.equal(pi + tax + insurance + mi + hoa, Math.round(m.monthly))
      assert.equal(principal + interest, pi)
    }
  }
})

test('Monthly target and upfront limit stay separate, and assistance is never presumed', () => {
  for (const help of [true, false]) {
    const a = buyer({ help })
    const m = budget(a)
    assert.equal(m.target, 317609)
    assert.equal(m.goal?.monthly.toFixed(2), '2500.00')
    assert.equal(m.goal?.cash.toFixed(2), '25408.72')
    assert.equal(m.shortfall.toFixed(2), '15408.72')
    assert.equal(m.cap, 125000)
    assert.equal(m.cost.down, 6250)
    assert.equal(m.cost.closing, 3750)
    assert.equal(m.cost.monthly.toFixed(2), '1025.58')
    assert.deepEqual(matchingHomes(a, homes), [])
    assert.equal(budget({ ...a, unknownFunds: true }).cap, 317609)
  }
})

test('A down-payment-only budget still shows the closing expense', () => {
  const a = buyer({ fundsUse: 'down' })
  const m = budget(a)
  assert.equal(m.cap, 200000)
  assert.equal(m.cost.down, 10000)
  assert.equal(m.cost.closing, 6000)
  assert.equal(m.cost.cash, 16000)
  assert.equal(m.shortfall.toFixed(2), '5880.45')
  assert.equal(describeBuyer(a).privateDetails['Down payment budget'], '$10,000')
  assert.deepEqual(
    matchingHomes(a, homes).map((h) => h.id),
    ['lantern-court'],
  )
})

test('The same $375k home has the same costs in the plan, listing, comparison and calculator', () => {
  const h = homes.find((h) => h.id === 'clover-field')!
  const a = buyer({ mode: 'Purchase price', limit: '375000', funds: '30000' })
  const result = budget(a)
  const detail = paymentForHome(h, a)
  assert.equal(result.cap, 375000)
  assert.deepEqual(detail, paymentForHome(h))
  assert.deepEqual(detail, { terms: result.terms, ...result.cost })
  assert.deepEqual(result.terms, exampleLoan(h.price))
  assert.equal(detail.monthly.toFixed(2), '2951.74')
  assert.equal(detail.cash, 30000)
  assert.equal(fitsLimits(a, h), true)
  const changed = { ...a, terms: amountAt(a.terms, h.price, 10) }
  const ten = paymentForHome(h, changed)
  assert.equal(ten.monthly.toFixed(2), '2823.85')
  assert.equal(ten.cash, 48750)
  assert.equal(fitsLimits(changed, h), false)
  assert.equal(budget(changed).target, h.price)
  assert.equal(budget(changed).shortfall, 18750)
})

test('An explicit $0 and an unknown amount have different meanings', () => {
  const a = buyer({ funds: '0' })
  assert.equal(budget(a).cap, 0)
  assert.equal(budget(a).goal?.down, 15880.45)
  assert.equal(budget({ ...a, unknownFunds: true }).cap, 317609)
  assert.equal(budget({ ...a, mode: 'Not sure yet', limit: '', unknownFunds: true }).cap, Infinity)
  assert.equal(budget({ ...a, limit: '500', unknownFunds: true }).cap, 52718)
})

test('Card dues replace generic dues and the 20% threshold preserves custom insurance for later edits', () => {
  const h = homes.find((h) => h.id === 'lantern-court')!
  const loan = { ...defaults, mi: 104.52, hoa: 15 }
  const a = buyer({ funds: '', unknownFunds: true, terms: loan })
  const above = amountAt(loan, h.price, 20)
  assert.equal(estimate(above).mi, 0)
  assert.equal(estimate(amountAt(above, h.price, 5)).mi, 104.52)
  assert.equal(paymentForHome(h, a).terms.hoa, h.hoa)
  const ceiling = Math.floor(paymentForHome(h, a).monthly)
  assert.equal(fitsLimits({ ...a, limit: String(ceiling) }, h), false)
  assert.equal(fitsLimits({ ...a, limit: String(ceiling + 1) }, h), true)
  assert.equal(asPercent(0, 0), 0)
  assert.equal(asPercent(50000, 250000), 20)
  assert.equal(asPercent(300000, 250000), 100)
})

test('The search cutoff is the same as the plan for each home’s price and dues', () => {
  for (const mode of ['Monthly payment', 'Purchase price', 'Cash purchase', 'Not sure yet'] as const)
    for (const fundsUse of ['total', 'down'] as const)
      for (const unknownFunds of [true, false]) {
        const a = buyer({
          mode,
          fundsUse,
          unknownFunds,
          limit: mode === 'Monthly payment' ? '600' : '230000',
        })
        for (const hoa of [0, 120, 700]) {
          const { cap } = budget(a, hoa)
          if (!Number.isFinite(cap)) continue
          if (cap > 0) assert.equal(fitsLimits(a, { ...homes[0], price: cap, hoa }), true)
          assert.equal(fitsLimits(a, { ...homes[0], price: cap + 1, hoa }), false)
        }
      }
})

test('A fractional down payment round-trips across a price boundary and cannot overspend either limit', () => {
  for (const fundsUse of ['total', 'down'] as const)
    for (const percent of [0, 3.5, 5, 10, 15, 20, 25, 33.333])
      for (const closing of [0, 2.5, 3, 5])
        for (const rate of [0, 6.125, 7.5]) {
          const a = buyer({ fundsUse, terms: { ...defaults, closing, percent, rate }, funds: '14555' })
          const { cap, cost } = budget(a)
          assert.ok(Number.isInteger(cap))
          assert.ok(cost.monthly <= 2500 + 1e-7)
          assert.ok((fundsUse === 'down' ? cost.down : cost.cash) <= 14555 + 1e-7)
          const next = estimate({ ...a.terms, price: cap + 1 })
          assert.ok(next.monthly > 2500 || (fundsUse === 'down' ? next.down : next.cash) > 14555)
        }
})

test('Cash purchases include closing costs and no financing', () => {
  const cash = buyer({ mode: 'Cash purchase', limit: '250000', funds: '250000', fundsUse: 'down' })
  const b = budget(cash)
  assert.equal(b.cap, 242718)
  assert.equal(b.shortfall, 7500)
  assert.equal(b.cost.loan, 0)
  assert.equal(b.cost.monthly.toFixed(2), '337.78')
  assert.equal(b.downOnly, false)
  assert.equal('Financing' in describeBuyer(cash).privateDetails, false)
})

const sale = { price: '347000', payoff: '201208', fees: '14211', closing: '4712', credits: '3900' }
test('Proceeds count only explicit costs, distinguish shortfalls, and compare offer credits', () => {
  const m = proceeds(sale)
  assert.equal(m.net, 122969)
  assert.equal(m.expenses, 22823)
  assert.equal(m.positive, true)
  const alternative = { price: '350000', credits: '9000' }
  assert.deepEqual(compareOffer(sale, alternative), { net: 120869, difference: -2100 })
  assert.match(JSON.stringify(proceedsSummary(sale, alternative)), /120,869/)
  assert.equal(compareOffer(sale, { ...alternative, credits: '' }), null)
  assert.equal(proceeds({ ...sale, payoff: '400000' }).net, -75823)
  assert.equal(proceeds({ ...sale, payoff: '400000' }).positive, false)
})

test('A partial sale is never counted as spendable cash', () => {
  for (const field of Object.keys(sale)) {
    const input = { ...sale, [field]: '' }
    assert.equal(proceeds(input).complete, false)
    assert.equal(proceeds(input).positive, false)
    assert.equal(proceedsSummary(input), null)
  }
  assert.equal(proceeds(emptyProceeds).complete, false)
  assert.equal(proceeds({ ...sale, fees: '0', credits: '0', closing: '0', payoff: '0' }).net, 347000)
  assert.equal(proceeds({ ...sale, closing: '-500' }).complete, false)
})

test('Seller preferences never include financials, and land has no room counts', () => {
  const summary = sellerSummary({
    ...emptySale,
    kind: 'Land',
    size: '1–5 acres',
    beds: '3',
    baths: '2',
    updates: ['Survey'],
  })
  assert.equal('Bedrooms' in summary, false)
  assert.equal('Bathrooms' in summary, false)
  assert.equal(summary['Lot size'], '1–5 acres')
  assert.doesNotMatch(JSON.stringify(summary), /347,000|payoff|proceeds|fees/)
})
