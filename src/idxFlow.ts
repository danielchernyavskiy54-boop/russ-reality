import { budget, kinds, priorities, type Buyer } from './buyer.ts'
import type { Listing } from './idxSearch.ts'

// Send only search criteria to this site. Income, savings, rates and private answers stay in the tab.
export function planSearch(buyer: Buyer) {
  const query = new URLSearchParams()
  const cap = budget(buyer).cap
  if (Number.isFinite(cap)) query.set('max', String(Math.max(0, Math.floor(cap))))
  if (buyer.city && !['Still exploring', 'Another area'].includes(buyer.city)) query.set('city', buyer.city)
  if (buyer.kind === kinds[0]) query.set('type', 'House')
  else if (buyer.kind === kinds[1]) query.set('type', 'Condo or townhome')
  else if (buyer.kind === kinds[4]) query.set('type', 'Multifamily')
  else query.set('homeOnly', '1')
  if (buyer.kind === kinds[3]) query.set('land', '1')
  if (buyer.kind === kinds[2]) query.set('sort', 'Newest build')
  else {
    const sort = ['Lowest price', 'Most living area', 'Most land', 'Most garage space', 'Newest build'][
      priorities.indexOf(buyer.wants[0])
    ]
    if (sort) query.set('sort', sort)
  }
  return query
}
export function monthlyDues(home: Listing) {
  if (home.fee === undefined) return
  const months = (
    { monthly: 1, quarterly: 3, semiannually: 6, annually: 12, yearly: 12 } as Record<string, number>
  )[home.frequency?.toLowerCase().replace(/[-\s]/g, '') || '']
  return Number.isFinite(months) ? Math.round((100 * home.fee) / months) / 100 : undefined
}
export function displayedLocation(h: Listing) {
  const where = [h.city, h.state].filter(Boolean).join(', ') + (h.zip ? ' ' + h.zip : '')
  const name = h.address || h.street
  return name && !name.toLowerCase().includes(h.city.toLowerCase()) ? name + ', ' + where : name || where
}
