import {
  gridDisclosure,
  localMark,
  somoCopyright,
  somoCopyrightInfo,
  somoDisclosure,
  type GridDisplay,
  type VerifiedRefresh,
} from './idxDisclosure'

// The existing inventory is fictional, and intentionally has no MLS branding.
// Do not pass MLS records into sample cards, saved homes or galleries.
export function ListingSource({ compact = false }: { compact?: boolean }) {
  return compact ? null : (
    <div className="attribution">
      This home and its photos are examples. It isn’t listed for sale or available to tour here.
    </div>
  )
}

export type IdxAttribution = {
  number: string
  status: string
  firm: string
  contact: string
  timestamp: string
}

// For the isolated licensed view only. The official artwork
// must be provisioned as a locally hosted asset, not a URL supplied by a listing.
// Render adjacent to the listing facts; never substitute a generic IDX badge.
const listingTime = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Chicago',
})
export function IdxListingSource({
  attribution: m,
  officialIcon,
}: {
  attribution: IdxAttribution
  officialIcon: string
}) {
  if (
    ![m.number, m.firm, m.contact, m.timestamp, m.status].every((value) => value.trim()) ||
    m.status !== 'Active' ||
    !Number.isFinite(Date.parse(m.timestamp)) ||
    !localMark(officialIcon)
  ) {
    throw Error('Incomplete or unapproved IDX attribution; do not display this listing')
  }
  return (
    <div className="attribution idxAttribution">
      <div>
        <img src={officialIcon} alt="SOMO MLS IDX" width="64" height="30" /> MLS #{m.number} · {m.status}
      </div>
      <div>
        <strong>Listed by {m.firm}</strong> · {m.contact}
      </div>
      <div>
        Southern Missouri Regional MLS via MLS Grid · Updated{' '}
        <time dateTime={m.timestamp}>{listingTime.format(new Date(m.timestamp))} CT</time>
      </div>
      <div>{somoCopyright}</div>
    </div>
  )
}

// Place immediately after the search results or detail information, outside
// any property link. Broker and SOMO approval of the current wording is required.
export function IdxDisclosure({
  config,
  refresh,
  serverTime,
}: {
  config: GridDisplay & { officialIcon?: string }
  refresh: VerifiedRefresh
  serverTime?: number
}) {
  const notice = gridDisclosure(config, refresh, serverTime)
  return (
    <section className="attribution idxAttribution" aria-label="SOMO IDX disclosure">
      <p>
        <strong>{config.displayingBroker}</strong> provides this search. Listings come from Southern Missouri
        Regional MLS and are distributed by MLS GRID.
      </p>
      <img className="gridMark" src={config.gridLogo} alt="MLS Grid" />
      <p>Some IDX listings have been excluded from this website.</p>
      <p>
        Only consumers looking to buy property may search or use these listings. All other uses, including
        automated collection, are prohibited. MLS GRID considers the information reliable but does not
        guarantee it. Your use may be subject to the MLS end user license agreement.
      </p>
      <p>{notice.asOf}</p>
      <p>
        {config.officialIcon && <img src={config.officialIcon} alt="SOMO MLS IDX" width="64" height="30" />}{' '}
        {somoDisclosure(config.displayingBroker)}
      </p>
      <a href={somoCopyrightInfo}>SOMO MLS copyright and infringement information</a>
      <h2>Copyright notices</h2>
      <p>{notice.dmca}</p>
      <p>{notice.instructions}</p>
    </section>
  )
}
