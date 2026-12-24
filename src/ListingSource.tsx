import { somoCopyright, somoCopyrightInfo, somoDisclosure } from './idxDisclosure'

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

// For a future isolated, broker-approved IDX view only. The official artwork
// must be provisioned as a locally hosted asset, not a URL supplied by a listing.
// Render adjacent to the listing facts; never substitute a generic IDX badge.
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
    !/^\/assets\/[a-zA-Z0-9._-]+\.(?:png|svg|webp|gif)$/.test(officialIcon)
  ) {
    throw Error('Incomplete or unapproved IDX attribution; do not display this listing')
  }
  return (
    <div className="attribution idxAttribution">
      <div>
        <img src={officialIcon} alt="IDX" width="36" height="25" /> MLS #{m.number} · {m.status}
      </div>
      <div><strong>Listed by {m.firm}</strong> · {m.contact}</div>
      <div>Southern Missouri Regional MLS via MLS Grid · Listing data timestamp: <time dateTime={m.timestamp}>{m.timestamp}</time></div>
      <div>{somoCopyright}</div>
    </div>
  )
}

// Place immediately after the search results or detail information, outside
// any property link. Broker and SOMO approval of the current wording is required.
export function IdxDisclosure({ displayingBroker }: { displayingBroker: string }) {
  return (
    <section className="attribution idxAttribution" aria-label="SOMO IDX disclosure">
      <p>{somoDisclosure(displayingBroker)}</p>
      <a href={somoCopyrightInfo}>SOMO MLS copyright and infringement information</a>
    </section>
  )
}
