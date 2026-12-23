export const clientRoles = ['Buyer', 'Seller', 'Buyer & seller', 'Investor', 'Client'] as const
export const quoteLimit = 1500
export const nameLimit = 55
export const cityLimit = 60

export type Review = { quote: string; byline: string }
export type ClientQuote = Review & {
  city: string
  role: (typeof clientRoles)[number]
}

export type Testimonial = ClientQuote & {
  id: number
  position: number | null
  revision: number
  approvedBy: string | null
  approvedAt: string | null
}

export function hasContactDetails(text: string) {
  return /@|https?:\/\/|www\.|(?:\d[\s().+-]*){10}/i.test(text)
}

// A public review always comes from the published feed. Empty feeds stay empty.
export function isTestimonialFeed(feed: unknown): feed is { quotes: Review[] } {
  if (!feed || typeof feed !== 'object' || !('quotes' in feed) || !Array.isArray(feed.quotes)) return false
  return feed.quotes.every(
    (item) =>
      item &&
      typeof item.quote === 'string' &&
      item.quote.trim() &&
      item.quote.length <= quoteLimit &&
      typeof item.byline === 'string' &&
      item.byline.trim() &&
      item.byline.length <= nameLimit &&
      !hasContactDetails(item.quote + ' ' + item.byline),
  )
}
