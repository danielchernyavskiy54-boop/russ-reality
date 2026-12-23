import type { Home } from './data'

// Supply official artwork and current license text only after review. No marks on demo listings.
export type Attribution = {
  number: string
  status: string
  firm: string
  contact: string
  timestamp: string
  icon: string
  copyright: string
}
export function ListingSource({
  home,
  compact = false,
}: {
  home: Home & { attribution?: Attribution }
  compact?: boolean
}) {
  const m = home.attribution
  if (!m)
    return compact ? null : (
      <div className="attribution">
        This home and its photos are examples. It isn’t listed for sale or available to tour here.
      </div>
    )
  return (
    <div className="attribution">
      <img src={m.icon} alt="IDX" width="36" height="25" /> MLS #{m.number} · {m.status}
      <div>
        Listed by {m.firm} · {m.contact}
      </div>
      <div>Southern Missouri Regional MLS via MLS Grid · Updated {m.timestamp}</div>
      <div>{m.copyright}</div>
    </div>
  )
}
