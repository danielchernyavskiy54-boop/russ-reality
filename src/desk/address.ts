// Compare street spellings without dropping the house number, direction, unit or ZIP.
export const streetWords: Record<string, string> = {
  street: 'st',
  road: 'rd',
  avenue: 'ave',
  north: 'n',
  south: 's',
  west: 'w',
  east: 'e',
  drive: 'dr',
  circle: 'cir',
  lane: 'ln',
  court: 'ct',
  boulevard: 'blvd',
  terrace: 'ter',
  place: 'pl',
  highway: 'hwy',
  parkway: 'pkwy',
  missouri: 'mo',
  mount: 'mt',
  trail: 'trl',
  suite: 'ste',
  apartment: 'apt',
  ridge: 'rdg',
  crossing: 'xing',
  way: 'way',
}

export function addressWords(text: string) {
  return (
    text
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[,\s]+(?:united states(?: of america)?|u\.?s\.?a\.?)\s*$/, '')
      .replace(/\b(\d{5})-\d{4}$/, '$1')
      .match(/[a-z0-9]+/g) || []
  ).map((w) => (Object.hasOwn(streetWords, w) ? streetWords[w] : w))
}

export function matchesAddress(typed: string, label: string) {
  const words = addressWords(typed)
  const record = addressWords(label)
  // Only auto-open a full street name. Partial or out-of-order matches stay suggestions.
  const street = addressWords(label.split(',')[0])
  if (!/^\d/.test(words[0]) || street.length < 2 || words.length < street.length) return false
  const key = (a: string[]) => a.join(' ').replace(/ mo(?= \d{5}$|$)/, '')
  const input = key(words)
  const full = key(record)
  return input === full || input === full.replace(/ \d{5}$/, '') || input === key(street)
}
