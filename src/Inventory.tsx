import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { homes as samples } from './data'
import { staging, licensed } from './staging'
const original = { homes: samples, featured: samples.slice(0, 3) }
const Inventory = createContext<typeof original>(licensed ? { homes: [], featured: [] } : original)
export const useInventory = () => useContext(Inventory)
export type PreviewRow = {
  id: string
  price: number
  slot: number | null
  visible: boolean
  revision: number
}
export function InventoryProvider({ children }: { children: ReactNode }) {
  const [inventory, set] = useState(original)
  useEffect(() => {
    if (staging) return
    let ignore = false
    // Only apply changes to known sample records. Never mix an IDX feed into a demo.
    async function refresh() {
      try {
        const response = await fetch('/api/preview', { cache: 'no-store', credentials: 'omit' })
        if (!response.ok) return
        const rows: PreviewRow[] = await response.json()
        if (!Array.isArray(rows) || rows.length !== samples.length || ignore) return
        const index = new Map(rows.map((r) => [r.id, r]))
        if (samples.some((h) => !index.has(h.id))) return
        const homes = samples
          .filter((h) => index.get(h.id)?.visible)
          .map((h) => ({ ...h, price: index.get(h.id)!.price }))
        const featured = homes
          .filter((h) => index.get(h.id)?.slot)
          .sort((a, b) => index.get(a.id)!.slot! - index.get(b.id)!.slot!)
        if (homes.length && featured.length) set({ homes, featured })
      } catch {
        /* Static preview remains usable during maintenance. */
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      ignore = true
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return <Inventory.Provider value={inventory}>{children}</Inventory.Provider>
}
