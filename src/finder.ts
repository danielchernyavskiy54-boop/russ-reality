import { kinds, priorities, type Buyer } from './buyer.ts'
import { cities } from './data.ts'
import type { Goal, OptionId } from './funding.ts'

export const questions = [
  {
    key: 'area',
    title: 'Where are you buying?',
    choices: [
      ['springfield', 'Springfield, MO'],
      ['rural', 'Rural Missouri'],
      ['missouri', 'Elsewhere in Missouri'],
      ['outside', 'Outside Missouri'],
    ],
  },
  {
    key: 'use',
    title: 'Will this be your main home?',
    choices: [
      ['primary', 'Yes, I’ll live there'],
      ['rental', 'No, it’s a rental'],
      ['second', 'No, it’s a second home'],
    ],
  },
  {
    key: 'owned',
    title: 'In the past 3 years, did you own the home you lived in most of the time?',
    choices: [
      ['no', 'No'],
      ['yes', 'Yes'],
    ],
  },
  {
    key: 'saved',
    title: 'How much have you set aside for the purchase?',
    choices: [
      ['little', 'Under $5,000'],
      ['some', '$5,000 to $14,999'],
      ['more', '$15,000 or more'],
    ],
  },
  {
    key: 'service',
    title: 'Could you qualify for a VA loan through military service or as a surviving spouse?',
    choices: [
      ['yes', 'Yes or maybe'],
      ['no', 'No'],
    ],
  },
] as const

export type Answers = Partial<{ [Q in (typeof questions)[number] as Q['key']]: Q['choices'][number][0] }>
export type Suggestion = { id: OptionId; why: string }

// Only reuse facts the buyer already supplied. Owning a single-family
// home or looking for acreage does not establish occupancy or rural status.
export function planAnswers(buyer?: Buyer): Answers {
  const a: Answers = {}
  if (!buyer) return a
  if (buyer.city === 'Springfield') a.area = 'springfield'
  else if (cities.includes(buyer.city)) a.area = 'missouri'
  if (buyer.kind === kinds[4]) a.use = 'rental'
  if (buyer.funds && !buyer.unknownFunds && buyer.fundsUse === 'total') {
    a.saved = +buyer.funds < 5000 ? 'little' : +buyer.funds < 15000 ? 'some' : 'more'
  }
  return a
}
export function startingPoints(a: Answers, goal?: Goal, buyer?: Buyer) {
  const matches: Suggestion[] = []
  const add = (id: OptionId, why: string) => {
    if (matches.length < 3 && !matches.some((m) => m.id === id)) matches.push({ id, why })
  }
  if (buyer?.mode === 'Cash purchase') {
    add(
      'cash',
      'You plan to pay cash. Check closing costs and ask how to show the seller you have the funds.',
    )
    return matches
  }
  if (a.use === 'rental' || (!a.use && (goal === 'investment' || buyer?.kind === kinds[4]))) {
    add('investment', 'A lender can check your income and the savings you’ll have after buying.')
    add('dscr', 'See how a lender compares rent with loan payments.')
    add('private', 'Check the written terms if an individual is financing the rental.')
    return matches
  }
  if (a.use === 'second') {
    add('conventional', 'Tell the lender this is a second home so the down payment reflects that use.')
    add('seller-credits', 'Ask if a seller can cover some approved expenses on this second home.')
    add('lender-credits', 'Compare what you’d save at closing with what you’d pay extra each month.')
    return matches
  }
  if (!a.use) {
    add(
      'conventional',
      'Tell your lender whether you’ll live in the home. It can change how much you need down.',
    )
    add('seller-credits', 'Ask which closing costs the seller could pay.')
    add('lender-credits', 'See how trading a higher rate for lower closing costs works.')
    return matches
  }
  const missouri = !!a.area && a.area !== 'outside'
  const lowerCash = a.saved === 'little' || a.saved === 'some' || goal === 'down-payment' || buyer?.help
  const monthly = goal === 'monthly' || buyer?.wants.includes(priorities[0])
  if (a.service === 'yes')
    add('va', 'Check your service benefit and whether you can buy without a down payment.')
  if (a.area === 'rural')
    add('usda', 'Check both the rural address and USDA’s income limit for your household.')
  if (goal === 'credit') add('fha', 'Ask what credit score you’ll need and how it affects your down payment.')
  if (missouri && a.owned === 'no')
    add(
      'first-place',
      'If you haven’t owned your main home in three years, check Missouri’s income and price limits.',
    )
  if (missouri && a.owned !== 'no' && (lowerCash || a.owned === 'yes'))
    add(
      'next-step',
      'Repeat buyers can apply, too. Check the income limit and when you might owe money back.',
    )
  if (a.area === 'springfield' && a.owned === 'no' && lowerCash)
    add(
      'restore-sgf',
      'Check the five eligible Springfield neighborhoods and the $2,000 you’ll need to contribute.',
    )
  if (monthly && a.saved === 'more')
    add('points', 'See how long it would take your monthly savings to cover the fee for a lower rate.')
  if (a.saved === 'little')
    add(
      'seller-credits',
      'If the seller covers some closing costs, you may have more left for the down payment.',
    )
  if (lowerCash)
    add('homeready', 'A smaller down payment may leave more for the move. Check the income limit.')
  if (a.owned === 'no')
    add(
      'conventional-97',
      'This 3% down option may fit even if you earn too much for other first-home programs.',
    )
  if (a.area === 'rural') add('usda-direct', 'Ask USDA about direct loans for households with lower incomes.')
  add('conventional', 'Compare the same price with different down payments and mortgage insurance.')
  add('fha', 'Ask what you’d pay for FHA mortgage insurance upfront and each month.')
  add('seller-credits', 'Check which closing costs the seller can pay.')
  return matches
}
