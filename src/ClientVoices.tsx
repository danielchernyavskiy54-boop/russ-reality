import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { staging } from './staging'
import { isTestimonialFeed, type Review } from './testimonials'
import './clientVoices.css'

function ClientWords({ item }: { item: Review }) {
  const block = useRef<HTMLQuoteElement>(null)
  const [open, expand] = useState(false)
  const [long, overflow] = useState(false)
  useEffect(() => {
    const node = block.current
    if (!node || open) return
    const measure = () => overflow(node.scrollHeight > node.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [item.quote, open])

  return (
    <figure>
      <blockquote
        ref={block}
        data-size={item.quote.length > 225 ? 'long' : item.quote.length > 120 ? 'medium' : 'short'}
        className={open ? '' : 'cv-fold'}
      >
        {item.quote}
      </blockquote>
      {long && (
        <button
          type="button"
          className="cv-more"
          aria-expanded={open}
          onClick={() => {
            if (open && block.current && block.current.getBoundingClientRect().top < 0)
              block.current.scrollIntoView({ block: 'start', behavior: 'instant' })
            expand(!open)
          }}
        >
          {open ? 'Show less' : 'Read full review'}
        </button>
      )}
      <figcaption>{item.byline}</figcaption>
    </figure>
  )
}

export function QuotePanel({ items, preview = false }: { items: Review[]; preview?: boolean }) {
  const [index, select] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const current = index < items.length ? index : 0
  const item = items[current]
  if (!item) return null
  const move = (by: number) => select((current + by + items.length) % items.length)
  return (
    <section
      className="clientVoices"
      aria-label={preview ? 'Website preview' : 'Client testimonials'}
      aria-roledescription={items.length > 1 ? 'carousel' : undefined}
    >
      <div
        className="cv-inner"
        onTouchStart={(e) => {
          const touch = e.touches[0]
          start.current = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
        }}
        onTouchCancel={() => {
          start.current = null
        }}
        onTouchEnd={(e) => {
          const point = start.current
          start.current = null
          if (!point || items.length < 2 || !e.changedTouches.length) return
          const dx = e.changedTouches[0].clientX - point.x
          const dy = e.changedTouches[0].clientY - point.y
          if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx < 0 ? 1 : -1)
        }}
      >
        <div className="cv-ornament" aria-hidden="true">
          <svg viewBox="0 0 49 36" fill="currentColor">
            <path d="M19 0C8 5 0 14 0 25c0 7 4 11 10 11 5 0 9-4 9-9s-4-9-9-9H8C10 11 14 6 21 2L19 0Zm27 0C35 5 27 14 27 25c0 7 4 11 10 11 5 0 9-4 9-9s-4-9-9-9h-2C37 11 41 6 48 2L46 0Z" />
          </svg>
        </div>
        <div aria-live={preview ? 'off' : 'polite'} aria-atomic="true">
          <ClientWords key={preview ? 'preview' : JSON.stringify(item)} item={item} />
        </div>
        {items.length > 1 && (
          <div className="cv-controls">
            <button className="cv-prev" aria-label="Previous review" onClick={() => move(-1)} type="button">
              <ArrowLeft aria-hidden />
            </button>
            <span className="cv-count">
              {current + 1} <i>/</i> {items.length}
            </span>
            <button className="cv-next" aria-label="Next review" onClick={() => move(1)} type="button">
              <ArrowRight aria-hidden />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export function ClientVoices() {
  const [quotes, set] = useState<Review[]>([])
  const visible = quotes.length > 0
  const linked = useRef(false)
  useEffect(() => {
    if (staging) return
    let active: AbortController | undefined
    async function load() {
      active?.abort()
      const request = new AbortController()
      active = request
      const timeout = window.setTimeout(() => request.abort(), 8000)
      try {
        const response = await fetch('/api/testimonials', {
          credentials: 'omit',
          cache: 'no-store',
          signal: request.signal,
        })
        const list = response.ok ? await response.json() : null
        if (active === request) set(isTestimonialFeed(list) ? list.quotes : [])
      } catch {
        if (active === request) set([])
      } finally {
        window.clearTimeout(timeout)
      }
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void load()
    }
    void load()
    window.addEventListener('focus', load)
    window.addEventListener('pageshow', restore)
    return () => {
      active?.abort()
      active = undefined
      window.removeEventListener('focus', load)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  useEffect(() => {
    if (!linked.current && visible && location.hash === '#testimonials') {
      linked.current = true
      document.getElementById('testimonials')?.scrollIntoView({ behavior: 'instant' })
    }
  }, [visible])
  if (!visible) return null
  return (
    <div className="wrap cv-wrap" id="testimonials">
      <QuotePanel key={quotes.length} items={quotes} />
    </div>
  )
}
