import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { newBuyer, kinds } from '../src/buyer.ts'
import { planAnswers, questions, startingPoints, type Answers } from '../src/finder.ts'
import {
  catalog,
  goalIds,
  goals,
  groupsInOrder,
  optionIds,
  pathFor,
  searchOptions,
  type Goal,
} from '../src/funding.ts'

test('Every funding option has buyer requirements, risk, next step and a source', () => {
  for (const id of optionIds) {
    const p = pathFor(id)
    assert.match(id, /^[a-z0-9-]+$/)
    assert.equal(new URL(p.source[1]).protocol, 'https:')
    for (const item of [p.summary, p.upfront, p.qualify, p.property, p.risk, p.ask, p.name, p.source[0]])
      assert.ok(item.trim(), id)
    assert.ok(groupsInOrder.includes(p.group))
    if (p.group === 'local') assert.ok(p.status && !p.example)
    if (p.example === 'help') assert.equal(p.group, 'state')
    if (p.phone) assert.match(p.phone, /^\d{3}-\d{3}-\d{4}$/)
  }
  for (const group of groupsInOrder) assert.ok(optionIds.some((id) => catalog[id].group === group))
  assert.equal(goalIds.length, 6)
  for (const item of Object.values(goals)) for (const id of item.options) assert.ok(catalog[id])
  for (const id of [
    'first-place',
    'next-step',
    'restore-sgf',
    'homestart',
    'habitat',
    'usda-direct',
    'investment',
  ])
    assert.ok(Object.hasOwn(catalog, id))
})
test('Directory search recognizes common names, punctuation and abbreviations', () => {
  assert.deepEqual(searchOptions('va'), ['va'])
  assert.deepEqual(searchOptions('203(k)'), ['renovation'])
  assert.deepEqual(searchOptions(' USDA '), ['usda', 'usda-direct'])
  assert.deepEqual(searchOptions('0% down'), searchOptions('zero down'))
  assert.ok(searchOptions('military').includes('va'))
  assert.ok(searchOptions('Home$tart').includes('homestart'))
  assert.deepEqual(searchOptions('Downpayment assistance'), [
    'first-place',
    'next-step',
    'restore-sgf',
    'homestart',
  ])
  assert.ok(searchOptions('first time').includes('first-place'))
  assert.ok(searchOptions('DPA').includes('restore-sgf'))
  assert.deepEqual(searchOptions('seller financing'), ['seller-financing'])
  assert.deepEqual(searchOptions('zzzzz'), [])
})
test('Finder only preselects known answers and respects zero or unknown savings', () => {
  const buyer = { ...newBuyer(), city: 'Springfield', funds: '0', kind: kinds[0] }
  assert.deepEqual(planAnswers(buyer), { area: 'springfield', saved: 'little' })
  assert.deepEqual(planAnswers({ ...buyer, city: 'Nixa', funds: '5100', kind: kinds[4] }), {
    area: 'missouri',
    use: 'rental',
    saved: 'some',
  })
  assert.deepEqual(planAnswers({ ...buyer, city: 'Still exploring', unknownFunds: true }), {})
  assert.deepEqual(planAnswers({ ...buyer, city: 'Another area', fundsUse: 'down' }), {})
  assert.equal(planAnswers({ ...buyer, funds: '15000' }).saved, 'more')
  assert.equal(Object.keys(planAnswers()).length, 0)
  assert.equal(questions.length, 5)
})
test('Results reflect the questions without asserting eligibility', () => {
  const first: Answers = { use: 'primary', area: 'springfield', owned: 'no', saved: 'little' }
  const ids = (answers: Answers, goal?: Goal) => startingPoints(answers, goal).map((m) => m.id)
  assert.deepEqual(ids(first), ['first-place', 'restore-sgf', 'seller-credits'])
  assert.equal(ids({ ...first, owned: 'yes' })[0], 'next-step')
  assert.deepEqual(ids({ ...first, area: 'rural', service: 'yes' }), ['va', 'usda', 'first-place'])
  assert.equal(ids({ ...first, saved: 'more' }, 'credit')[0], 'fha')
  assert.ok(ids({ ...first, saved: 'more' }, 'monthly').includes('points'))
  assert.equal(ids({ use: 'rental' })[0], 'investment')
  assert.deepEqual(
    startingPoints(first, undefined, { ...newBuyer(), mode: 'Cash purchase' }).map((p) => p.id),
    ['cash'],
  )
  assert.deepEqual(ids({}), ['conventional', 'seller-credits', 'lender-credits'])
})
test('All combinations including skipped questions keep ownership and location boundaries', () => {
  let combinations: Answers[] = [{}]
  for (const q of questions) {
    combinations = combinations.flatMap((a) => [a, ...q.choices.map(([v]) => ({ ...a, [q.key]: v }))])
  }
  assert.equal(combinations.length, 720)
  for (const a of combinations)
    for (const goal of [undefined, ...goalIds]) {
      const matches = startingPoints(a, goal)
      const ids = matches.map((m) => m.id)
      assert.ok(matches.length > 0 && matches.length <= 3)
      assert.equal(new Set(ids).size, ids.length)
      for (const { id, why } of matches) {
        assert.ok(catalog[id] && why.trim())
        assert.doesNotMatch(why, /you (qualify|are eligible|are approved)/i)
        if (a.use !== 'primary')
          assert.ok(
            ![
              'va',
              'usda',
              'usda-direct',
              'fha',
              'homeready',
              'conventional-97',
              'first-place',
              'next-step',
              'restore-sgf',
            ].includes(id),
          )
        if (a.area === 'outside' || !a.area) assert.ok(!['state', 'local'].includes(catalog[id].group))
        if (a.owned === 'yes') assert.ok(!['first-place', 'conventional-97', 'restore-sgf'].includes(id))
        if (a.service !== 'yes') assert.notEqual(id, 'va')
        if (a.area !== 'springfield') assert.notEqual(id, 'restore-sgf')
      }
    }
})
test('No network calls, persistence, or answer serialization in the optional finder and comparison', () => {
  for (const file of ['funding.ts', 'Funding.tsx', 'finder.ts', 'assistance.ts', 'Assistance.tsx']) {
    const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(
      source,
      /(?:localStorage|sessionStorage|sendBeacon|XMLHttpRequest|fetch\s*\(|document\.cookie|JSON\.stringify)/,
    )
    assert.doesNotMatch(source, /(?:params|next)\.set\([^)]*answers/)
  }
})
