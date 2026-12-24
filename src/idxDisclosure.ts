// §18.3.2 in the supplied November 2024 rules and GSBOR's July 2026 edition.
// Confirm against the current agreement before a live licensed display.
export const somoCopyright = '© 2019 Southern Missouri Regional MLS, LLC. All rights reserved.'
export const somoCopyrightInfo = 'https://www.somomls.com/'

// Supplied only by the licensed site configuration. Never use listing fields,
// visitor input, or a sample logo as a substitute for approved artwork or copy.
export type GridDisplay = {
  displayingBroker: string
  gridLogo: string
  asOfNotice: string
  dmcaContact: string
  dmcaParagraphs: [string, string]
}

export type VerifiedRefresh = {
  readable: boolean
  lastComplete: string | null
  refreshBefore: string | null
}

export const localMark = (path: string) =>
  /^\/assets\/[a-zA-Z0-9_-][a-zA-Z0-9._-]*\.(?:png|svg|webp|gif)$/.test(path)

function insertOnce(copy: string, field: string, value: string) {
  const parts = copy.split(field)
  if (parts.length !== 2 || !parts[0].trim() || /[{}<>]/.test(parts.join('')))
    throw Error('Incomplete MLS Grid notice')
  return parts.join(value)
}

// A final rendering check, in addition to the database read gate. Time comes
// from the successful replication checkpoint, never a photo request or render.
export function gridDisclosure(config: GridDisplay, refresh: VerifiedRefresh, now = Date.now()) {
  const complete = Date.parse(refresh.lastComplete ?? '')
  const cutoff = Date.parse(refresh.refreshBefore ?? '')
  if (
    refresh.readable !== true ||
    !(complete > 0 && complete <= now && now < cutoff && cutoff <= complete + 12 * 3600000)
  )
    throw Error('No verified current MLS refresh')
  if (
    !config.displayingBroker.trim() ||
    !localMark(config.gridLogo) ||
    !/^[^\s@<>{}]+@[^\s@<>{}]+\.[^\s@<>{}]+$/.test(config.dmcaContact) ||
    config.dmcaParagraphs.length !== 2 ||
    !config.dmcaParagraphs[1].trim() ||
    /[{}<>]/.test(config.dmcaParagraphs[1])
  )
    throw Error('Missing required MLS Grid display information')
  const obtained = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'long',
  }).format(complete)
  return {
    asOf: insertOnce(config.asOfNotice, '{obtainedAt}', obtained),
    dmca: insertOnce(config.dmcaParagraphs[0], '{contactEmail}', config.dmcaContact),
    instructions: config.dmcaParagraphs[1],
  }
}

export function somoDisclosure(displayingBroker: string): string {
  if (!displayingBroker.trim()) throw Error('A confirmed displaying brokerage name is required')
  return (
    'The data relating to real estate for sale on this web page comes in part from the Internet Data Exchange (IDX) of the ' +
    'Southern Missouri Regional MLS, LLC, Inc. Real estate listings held by Brokerage firms other than ' +
    displayingBroker.trim() +
    ' are marked with the IDX logo and detailed information about them includes the name of the listing Brokers. ' +
    'The information being provided is for consumers’ personal, noncommercial use and may not be used for any purpose other than ' +
    'to identify prospective properties consumers may be interested in purchasing. The information being provided is not ' +
    'guaranteed, and all information should be verified by the consumer. Any representation that a web site contains all listings ' +
    'shall only mean that the website contains all listing available to the public through the IDX data feed. ' +
    'There may be other properties offered through a REALTOR® that have not been displayed on this site. ' +
    somoCopyright
  )
}
