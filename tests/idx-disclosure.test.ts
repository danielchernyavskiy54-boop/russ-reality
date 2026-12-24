import { test } from 'node:test'
import assert from 'node:assert/strict'
import { somoCopyright, somoCopyrightInfo, somoDisclosure } from '../src/idxDisclosure.ts'

test('SOMO disclosure requires a confirmed brokerage name and includes the mandatory consumer wording', () => {
  assert.throws(() => somoDisclosure(' '), /confirmed displaying brokerage/)
  const result = somoDisclosure('Fictional Brokerage')
  for (const phrase of [
    'other than Fictional Brokerage',
    'IDX logo',
    'name of the listing Brokers',
    'personal, noncommercial use',
    'not guaranteed',
    'verified by the consumer',
    'all listing available to the public through the IDX data feed',
    somoCopyright,
  ]) assert.ok(result.includes(phrase), phrase)
  assert.equal(somoCopyrightInfo, 'https://www.somomls.com/')
})
