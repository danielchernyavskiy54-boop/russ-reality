import { useEffect, useState } from 'react'
import { gridDisclosure, localMark } from './idxDisclosure'
import type { ResponseMeta } from './idxSearch'

export function remainingDisplayTime(data: ResponseMeta, start: number) {
  const elapsed = Math.max(0, Date.now() - start)
  const left = Date.parse(data.refresh.refreshBefore || '') - data.serverTime - elapsed
  if (!(left > 0 && left <= 43200000) || !localMark(data.config.officialIcon)) throw Error()
  gridDisclosure(data.config, data.refresh, data.serverTime)
  return left
}

type State<T> = { path: string; data?: T; error?: number }
export function useIdx<T extends ResponseMeta>(path: string) {
  const [state, set] = useState<State<T>>({ path: '' })
  const [version, refresh] = useState(0)
  useEffect(() => {
    if (!path) {
      set({ path: '' })
      return
    }
    const controller = new AbortController()
    let expiry: number | undefined
    let visibility: number | undefined
    let loadedAt = Date.now()
    const get = async () => {
      const start = Date.now()
      try {
        const response = await fetch('/api/idx/' + path, {
          cache: 'no-store',
          credentials: 'omit',
          headers: { 'X-Russ-Search': '1' },
          signal: controller.signal,
        })
        if (!response.ok) {
          if (!controller.signal.aborted) set({ path, error: response.status })
          return
        }
        const data: T = await response.json()
        const left = remainingDisplayTime(data, start)
        if (controller.signal.aborted) return
        loadedAt = Date.now()
        set({ path, data })
        // Expire from the server's clock. Never leave a stale gallery in an open tab.
        expiry = window.setTimeout(() => {
          set({ path, error: 503 })
          refresh((n) => n + 1)
        }, left)
      } catch {
        if (!controller.signal.aborted) set({ path, error: 503 })
      }
    }
    const restore = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt > 60000) {
        set({ path })
        refresh((n) => n + 1)
      }
    }
    const onPage = (event: PageTransitionEvent) => {
      if (event.persisted) restore()
    }
    visibility = window.setTimeout(get, path.startsWith('locations?') ? 225 : path.includes('box=') ? 135 : 0)
    document.addEventListener('visibilitychange', restore)
    window.addEventListener('pageshow', onPage)
    return () => {
      controller.abort()
      window.clearTimeout(expiry)
      window.clearTimeout(visibility)
      window.removeEventListener('pageshow', onPage)
      document.removeEventListener('visibilitychange', restore)
    }
  }, [path, version])
  const current = state.path === path ? state : undefined
  return {
    data: current?.data,
    error: current?.error,
    retry: () => {
      set({ path })
      refresh((n) => n + 1)
    },
  }
}
