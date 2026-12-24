import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  gridDisclosure,
  localMark,
  somoCopyright,
  somoCopyrightInfo,
  somoDisclosure,
  type GridDisplay,
} from '../src/idxDisclosure.ts'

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
  ])
    assert.ok(result.includes(phrase), phrase)
  assert.equal(somoCopyrightInfo, 'https://www.somomls.com/')
})

const sample: GridDisplay = {
  displayingBroker: 'Fictional Brokerage',
  gridLogo: '/assets/test-only.svg',
  asOfNotice: 'Sample refresh at {obtainedAt}.',
  dmcaContact: 'test@example.invalid',
  dmcaParagraphs: ['Sample contact {contactEmail}.', 'Sample instructions.'],
}
const refresh = {
  readable: true,
  lastComplete: '2026-01-01T14:30:00.000Z',
  refreshBefore: '2026-01-02T02:15:00.000Z',
}
const now = Date.parse('2026-01-01T15:00:00.000Z')

test('the Grid notice uses the verified feed time in Central time and configured copyright contact', () => {
  const notice = gridDisclosure(sample, refresh, now)
  assert.match(notice.asOf, /Jan 1, 2026/)
  assert.match(notice.asOf, /8:30:00.*AM.*CST/)
  assert.equal(notice.dmca, 'Sample contact test@example.invalid.')
  assert.equal(notice.instructions, sample.dmcaParagraphs[1])
  assert.equal(localMark('/assets/fixture.png'), true)
  assert.equal(localMark('/assets/../fixture.png'), false)
})

test('the disclosure blocks stale, incomplete, future and invalid checkpoints', () => {
  for (const change of [
    { readable: false },
    { lastComplete: null },
    { lastComplete: '2026-01-01T15:00:01.000Z' },
    { refreshBefore: null },
    { refreshBefore: '2026-01-01T15:00:00.000Z' },
    { refreshBefore: '2026-01-02T02:30:00.001Z' },
  ]) {
    assert.throws(() => gridDisclosure(sample, { ...refresh, ...change }, now), /verified current/)
  }
})

test('no fallback for an external logo, missing notice, duplicate date or absent designated contact', () => {
  for (const change of [
    { gridLogo: 'https://example.invalid/logo.svg' },
    { gridLogo: '' },
    { displayingBroker: '  ' },
    { asOfNotice: 'Missing the date' },
    { asOfNotice: 'Sample {obtainedAt} and {obtainedAt}' },
    { dmcaContact: '' },
    { dmcaParagraphs: ['No insertion point', 'Instructions'] as [string, string] },
    { dmcaParagraphs: ['Contact {contactEmail}', '  '] as [string, string] },
  ]) {
    assert.throws(() => gridDisclosure({ ...sample, ...change }, refresh, now), /MLS Grid/)
  }
})
