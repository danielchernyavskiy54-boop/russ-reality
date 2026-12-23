import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, newBuyer, paymentForHome } from '../src/buyer.ts'
import { homes } from '../src/data.ts'
import { paymentGuide } from '../src/guides.ts'
import { defaults, estimate, paymentBreakdown, upfrontBreakdown } from '../src/math.ts'
import { formatDay, latestSurvey, oldSurvey, surveyRate, surveyUrl, withRate } from '../src/rates.ts'

const report = {
  source: surveyUrl,
  date: '2026-12-17',
  checked: '2026-12-18',
  thirty: 7.15,
  fifteen: 6.55,
}
const now = Date.parse('2026-12-26T12:00:00Z')
const next = { ...report, date: '2026-12-24', checked: '2026-12-25', thirty: 6.5, fifteen: 6 }

test('Display the survey date, accept newer rates together and flag stale reports', () => {
  assert.equal(formatDay(report.date), 'Dec 17, 2026')
  assert.equal(latestSurvey(report, next, now), next)
  assert.equal(oldSurvey(report, now), false)
  assert.equal(oldSurvey(report, now + 2 * 86400000), true)
  assert.equal(latestSurvey(next, report, now), next)
  for (const invalid of [
    null,
    undefined,
    {},
    { ...next, fifteen: undefined },
    { ...next, thirty: 0 },
    { ...next, fifteen: NaN },
    { ...next, thirty: Infinity },
    { ...next, thirty: -1 },
    { ...next, thirty: '6.5' as unknown as number },
    { ...next, source: 'https://example.com' },
    { ...next, date: '2026-12-31' },
    { ...next, date: '2026-12-00' },
    { ...next, checked: '2026-12-30' },
    { ...next, checked: '2026-12-20' },
    { ...report, checked: report.date },
  ])
    assert.equal(latestSurvey(report, invalid, now), report)
})

test('Automatic rates track term changes while manual entries, including zero, remain fixed', () => {
  const thirty = withRate(defaults, report)
  const fifteen = withRate({ ...thirty, years: 15 }, report)
  assert.equal(estimate(thirty).monthly.toFixed(2), '2070.76')
  assert.equal(estimate(fifteen).monthly.toFixed(2), '2542.08')
  assert.equal(withRate(fifteen, next).rate, 6)
  for (const years of [10, 20, 25]) {
    assert.equal(surveyRate(years, report), null)
    assert.equal(withRate({ ...fifteen, years }, report).rate, 6.5)
  }
  for (const rate of [0, report.thirty, 5.875]) {
    const manual = { ...thirty, rate, customRate: true, years: 15 }
    assert.equal(withRate(manual, next), manual)
    assert.equal(withRate({ ...manual, customRate: false }, next).rate, next.fifteen)
  }
  const cash = { ...thirty, percent: 100 }
  assert.deepEqual(estimate(cash), estimate(withRate(cash, next)))
})

test('The buying plan, property estimate and guide use the same rate as the calculator', () => {
  const terms = withRate(defaults, report)
  const plan = { ...newBuyer(), terms, mode: 'Monthly payment' as const, limit: '600', unknownFunds: true }
  const { cap, cost } = budget(plan)
  assert.equal(cap, 62909)
  assert.equal(Math.round(cost.monthly), 600)
  assert.deepEqual(upfrontBreakdown(cost), { down: 3145, closing: 1888, loan: 59764 })
  assert.equal(Math.round(cost.cash), 5033)
  assert.equal(paymentBreakdown(cost).pi, 403)
  assert.equal(paymentForHome({ ...homes[0], price: cap, hoa: 0 }, plan).monthly, cost.monthly)
  const section = paymentGuide(report).sections[1].text
  assert.match(section, /Dec 17, 2026/)
  assert.match(section, /7\.15%/)
  assert.ok(section.includes('$2,071'))
  assert.ok(paymentGuide(next).sections[1].text.includes('$1,968'))
})

test('Rounded upfront rows always add up without changing actual cash needed', () => {
  for (const price of [62909, 250010, 90003, 107725, 130031, 250000]) {
    for (const percent of [0, 3, 5, 12.25, 20, 100]) {
      for (const closing of [0, 2.55, 3]) {
        const cost = estimate({ ...defaults, price, percent, closing })
        const parts = upfrontBreakdown(cost)
        assert.equal(parts.down + parts.closing, Math.round(cost.cash))
        assert.equal(parts.down + parts.loan, price)
        assert.ok(parts.closing >= 0 && Math.abs(parts.closing - cost.closing) < 1.001)
        assert.ok(Math.abs(cost.cash - (price * (percent + closing)) / 100) < 1e-7)
      }
    }
  }
})
