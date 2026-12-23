import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Maximize2, Minimize2 } from 'lucide-react'

// Keep the same map canvas mounted while expanding, including year, position,
// route and search. The space it occupied preserves the page's scroll offset.
export function MapPanel({
  visible,
  search,
  children,
  title,
  sub,
  details,
  record,
  summary,
}: {
  visible: boolean
  search: ReactNode
  children: ReactNode
  title: string
  sub: ReactNode
  details: string
  record?: ReactNode
  summary?: string
}) {
  const [expanded, expand] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const jump = useRef(false)
  const full = visible && expanded
  function showDetails() {
    const panel = card.current?.parentElement?.nextElementSibling as HTMLElement | null
    panel?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
    panel?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }
  // On short phones the dashboard bars can cover half the map on arrival.
  // Move only enough to clear the bottom bar, keeping search in reach.
  useLayoutEffect(() => {
    if (!visible || !card.current || !matchMedia('(max-width: 800px)').matches) return
    const rect = card.current.getBoundingClientRect()
    const bottom = document.querySelector('.rr-rail nav')?.getBoundingClientRect().top ?? innerHeight
    const offset = Math.min(rect.bottom - bottom + 8, rect.top - 80)
    if (offset > 0) window.scrollBy({ top: offset, behavior: 'instant' })
  }, [visible])
  useLayoutEffect(() => {
    if (!visible) expand(false)
    if (!full && visible && jump.current && card.current) {
      jump.current = false
      showDetails()
    }
    if (!full || !card.current) return
    const map = card.current
    const muted: HTMLElement[] = []
    for (let node: HTMLElement | null = map; node && node !== document.body; node = node.parentElement) {
      for (const other of node.parentElement?.children || []) {
        if (other !== node && other instanceof HTMLElement && !other.inert && other.tagName !== 'SCRIPT') {
          other.inert = true
          muted.push(other)
        }
      }
    }
    const exit = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !map.querySelector('.rg-suggestions')) {
        e.preventDefault()
        e.stopPropagation()
        expand(false)
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        map.querySelector('input')?.focus()
      }
    }
    document.addEventListener('keydown', exit, true)
    toggle.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', exit, true)
      muted.forEach((el) => {
        el.inert = false
      })
      map.parentElement?.style.removeProperty('height')
      if (!jump.current) toggle.current?.focus({ preventScroll: true })
    }
  }, [visible, full])
  function change() {
    if (!full && card.current) {
      card.current.parentElement!.style.height = card.current.offsetHeight + 'px'
    }
    expand(!full)
  }
  return (
    <div className="rg-slot">
      <div
        className={'rg-left rr-card' + (full ? ' rg-expanded' : '')}
        ref={card}
        role={full ? 'dialog' : undefined}
        aria-modal={full || undefined}
        aria-label={full ? 'Area map' : undefined}
      >
        <div className="rg-bar">
          {search}
          <button
            type="button"
            ref={toggle}
            className="rg-expand"
            onClick={change}
            aria-expanded={full}
            title={full ? 'Exit full screen' : 'Expand map'}
            aria-label={full ? 'Exit full screen' : 'Expand map'}
          >
            {full ? (
              <>
                <Minimize2 />
                Done
              </>
            ) : (
              <Maximize2 />
            )}
          </button>
        </div>
        {children}
        {(full || !!record) && (
          <button
            type="button"
            className="rg-summary"
            onClick={() => {
              if (!full) return showDetails()
              jump.current = true
              expand(false)
            }}
          >
            <span>
              <b>{!full && /^\d[^,]*[a-z][^,]*,/i.test(title) ? title.split(',')[0] : title}</b>
              <small>{!full && summary ? summary : sub}</small>
            </span>
            <span>
              {details}
              <ChevronDown />
            </span>
          </button>
        )}
        {full && record}
      </div>
    </div>
  )
}
