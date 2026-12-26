import { lazy, Suspense, useContext, useEffect, useRef, useState, useMemo } from 'react'
import { Link, useLocation, useSearchParams, useNavigate } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  List,
  SlidersHorizontal,
  Search,
  MapPin,
  House,
  ArrowRight,
  X,
  ArrowLeft,
  Expand,
  Share2,
} from 'lucide-react'
import { money, number } from './data'
import { budget, kinds } from './buyer'
import { useJourney } from './Journey'
import { Modal, Save, savedContext } from './ui'
import { IdxDisclosure, IdxListingSource } from './ListingSource'
import { useIdx } from './useIdx'
import { areaBox, parseArea } from './idxArea'
import { displayedLocation, monthlyDues, planSearch } from './idxFlow'
import {
  category,
  displayAddress,
  type FeaturedResult,
  perPage,
  propertyTypes,
  publicId,
  sorts,
  parseBox,
  openingArea,
  mapHomes,
  saveLimit,
  type Listing,
  type Results,
  type ListingResult,
  type ResponseMeta,
  type Box,
} from './idxSearch'
import { LocationInput } from './LocationInput'
import './licensed.css'
const SearchMap = lazy(() => import('./SearchMap'))

function Credit({ data }: { data: ResponseMeta }) {
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(data.refresh.lastComplete!))
  return (
    <aside className="idxCredit">
      <img src={data.config.officialIcon} width={74} height={35} alt="SOMO MLS IDX" />
      <img src={data.config.gridLogo} width={56} height={36} alt="MLS Grid" />
      <span>
        Southern Missouri Regional MLS via MLS GRID <span>· Updated {time}</span>
      </span>
    </aside>
  )
}
export function Disclosure({ data }: { data: ResponseMeta }) {
  return (
    <div className="idxLegal">
      <IdxDisclosure config={data.config} serverTime={data.serverTime} refresh={data.refresh} />
    </div>
  )
}
function Status({ code, retry }: { code?: number; retry: () => void }) {
  return (
    <div className="idxStatus" role="status">
      <h2>
        {!code
          ? 'Finding properties…'
          : code === 404
            ? 'This listing is no longer available here.'
            : code === 400
              ? 'Check your filters.'
              : code === 429
                ? 'Give search a moment.'
                : 'Listings are being updated.'}
      </h2>
      {code && (
        <p>
          {code === 404 || code === 400 ? (
            <Link to="/buy" className="lineLink">
              Search all properties
            </Link>
          ) : (
            <button className="lineLink" onClick={retry}>
              Try again
            </button>
          )}
        </p>
      )}
    </div>
  )
}
function facts(h: Listing) {
  const parts: string[] = []
  if (h.beds) parts.push(h.beds + (h.beds === 1 ? ' bed' : ' beds'))
  if (h.fullBaths) parts.push(h.fullBaths + (h.fullBaths === 1 ? ' full bath' : ' full baths'))
  if (h.halfBaths) parts.push(h.halfBaths + (h.halfBaths === 1 ? ' half bath' : ' half baths'))
  if (h.acres) parts.push(number(h.acres) + (h.acres === 1 ? ' acre' : ' acres'))
  return parts
}
function Cover({ item, position = 0, eager = false }: { item: Listing; position?: number; eager?: boolean }) {
  const url = item.photos[position]
  const [bad, failed] = useState('')
  return !url || url === bad ? (
    <div className="idxBlank">
      <House size={30} />
      Photo unavailable
    </div>
  ) : (
    <img
      alt={displayAddress(item) + ' · Photo ' + (position + 1)}
      src={url}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => failed(url)}
    />
  )
}
const detailLink = (id: string) => '/buy?listing=' + id
// Keep only the last scroll offsets in this tab, without storing listing data.
let lastPosition: { key: string; top: number; list: number; featured?: number } | undefined
function rememberPosition(key: string) {
  lastPosition = {
    key,
    top: window.scrollY,
    list: document.querySelector('.idxResults')?.scrollTop ?? 0,
    featured: document.querySelector('.idxFeaturedRail')?.scrollLeft,
  }
}
function Card({
  item,
  icon,
  eager = false,
  lit = false,
  hover,
}: {
  item: Listing
  icon: string
  eager?: boolean
  lit?: boolean
  hover?: (id: string) => void
}) {
  const loc = useLocation()
  const name = displayAddress(item)
  const rows = facts(item)
  const featured = loc.pathname === '/'
  if (featured && category(item) === 'Land') rows.unshift('Land')
  return (
    <article
      className={'idxCard' + (lit ? ' idxCardLit' : '')}
      id={'card-' + item.id}
      onMouseEnter={() => hover?.(item.id)}
      onMouseLeave={() => hover?.('')}
      onFocus={() => hover?.(item.id)}
      onBlur={() => hover?.('')}
    >
      <Link
        className="idxOpen"
        to={detailLink(item.id)}
        onClick={() => rememberPosition(loc.key)}
        state={{ back: featured ? '/#featured' : loc.pathname + loc.search, originKey: loc.key }}
      >
        <div className="idxPhoto">
          <Cover item={item} eager={eager} />
        </div>
        <div className="idxCardBody">
          <div className="idxPrice">
            {money(item.price)}
            <ArrowRight size={19} />
          </div>
          <h3>{displayedLocation(item)}</h3>
          {rows.length > 0 && <div className="idxFacts">{rows.slice(0, 3).join(' · ')}</div>}
        </div>
      </Link>
      <Save h={{ id: item.id, name }} />
      <IdxListingSource attribution={item} officialIcon={icon} />
    </article>
  )
}
export function FeaturedListings({ data }: { data: FeaturedResult }) {
  const loc = useLocation()
  const rail = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ prev: false, next: false })
  useEffect(() => {
    const el = rail.current!
    const measure = () => {
      const prev = el.scrollLeft > 1
      const next = el.scrollWidth - el.clientWidth - el.scrollLeft > 1
      setEdges((old) => (old.prev === prev && old.next === next ? old : { prev, next }))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    if (lastPosition?.key === loc.key && lastPosition.featured !== undefined) {
      el.scrollTo({ left: lastPosition.featured, behavior: 'instant' })
      window.scrollTo({ top: lastPosition.top, behavior: 'instant' })
    } else if (loc.hash === '#featured') el.closest('section')?.scrollIntoView({ behavior: 'instant' })
    measure()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [loc.key, loc.hash])
  const move = (direction: number) => {
    const el = rail.current!
    const first = el.children[0],
      second = el.children[1]
    if (!second) return
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left
    el.scrollBy({
      left: step * direction,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <section className="wrap idxPage idxFeatured" id="featured" aria-labelledby="featured-title">
      <div className="row">
        <h2 id="featured-title">Featured listings</h2>
        {(edges.prev || edges.next) && (
          <div className="idxFeaturedNav">
            <button
              type="button"
              aria-label="Previous featured listing"
              disabled={!edges.prev}
              onClick={() => move(-1)}
            >
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              aria-label="Next featured listing"
              disabled={!edges.next}
              onClick={() => move(1)}
            >
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>
      <div className="idxFeaturedRail" ref={rail}>
        {data.items.map((item) => (
          <Card key={item.id} item={item} icon={data.config.officialIcon} />
        ))}
      </div>
      <Credit data={data} />
    </section>
  )
}

function Gallery({ item }: { item: Listing }) {
  const [position, show] = useState(0),
    [expanded, expand] = useState(false)
  const start = useRef<number[] | null>(null)
  const total = item.photos.length
  const i = position < total ? position : 0
  const step = (n: number) => {
    if (total > 1) show((i + total + n) % total)
  }
  const image = (large: boolean) => (
    <div
      className={'idxSlide' + (large ? ' expanded' : '')}
      onTouchStart={(e) => {
        start.current = [e.touches[0].clientX, e.touches[0].clientY]
      }}
      onTouchEnd={(e) => {
        if (!start.current) return
        const dx = e.changedTouches[0].clientX - start.current[0]
        if (
          Math.abs(dx) > 45 &&
          Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - start.current[1]) * 1.6
        )
          step(dx < 0 ? 1 : -1)
        start.current = null
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }}
    >
      <Cover item={item} position={i} eager />
      {total > 0 && !large && (
        <button className="idxExpand" aria-label="Enlarge photo" onClick={() => expand(true)}>
          <Expand size={18} />
        </button>
      )}
      {total > 1 && (
        <>
          <button aria-label="Previous photo" onClick={() => step(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next photo" onClick={() => step(1)}>
            <ChevronRight />
          </button>
          <span aria-live="polite">
            {i + 1} / {total}
          </span>
        </>
      )}
    </div>
  )
  return (
    <div className="idxGallery">
      {image(false)}
      {total > 1 && (
        <div className="idxThumbs">
          {item.photos.map((url, index) => (
            <button
              key={url}
              onClick={() => show(index)}
              aria-pressed={i === index}
              aria-label={'Photo ' + (index + 1)}
            >
              <Cover item={item} position={index} />
            </button>
          ))}
        </div>
      )}
      {expanded && (
        <Modal large title={displayAddress(item)} close={() => expand(false)}>
          {image(true)}
        </Modal>
      )}
    </div>
  )
}
function Detail({ id }: { id: string }) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const back =
    state?.back === '/#featured'
      ? state.back
      : typeof state?.back === 'string' && /^\/(buy|invest|saved)(\?|$)/.test(state.back)
        ? state.back
        : '/buy'
  const { data, error, retry } = useIdx<ListingResult>('listing/' + id)
  const [copied, copy] = useState('')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])
  const item = data?.item
  const share = async () => {
    try {
      const url = window.location.origin + detailLink(id)
      if (navigator.share) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        copy('Link copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') copy('Copy the address bar link')
    }
  }
  return (
    <div className="wrap idxPage idxDetail">
      <div className="idxBack">
        <Link
          to={back}
          onClick={(e) => {
            if (
              state?.originKey &&
              lastPosition?.key === state.originKey &&
              !e.metaKey &&
              !e.ctrlKey &&
              !e.shiftKey &&
              !e.altKey &&
              e.button === 0
            ) {
              e.preventDefault()
              navigate(-1)
            }
          }}
        >
          <ArrowLeft size={17} />
          {back === '/#featured'
            ? 'Featured listings'
            : back.startsWith('/saved')
              ? 'Saved homes'
              : 'Back to search'}
        </Link>
        {item && (
          <>
            <button onClick={share}>
              <Share2 size={17} />
              {copied || 'Share'}
            </button>
            <Save full h={{ id, name: displayAddress(item) }} />
          </>
        )}
      </div>
      {!item || !data ? (
        <Status code={error} retry={retry} />
      ) : (
        <>
          <Credit data={data} />
          <div className="idxListing">
            <div className="idxVisual">
              <Gallery item={item} />
            </div>
            <div className="idxSummary">
              <div className="eyebrow">{item.subtype || item.type || 'For sale'}</div>
              <h1>{money(item.price)}</h1>
              <h2>{displayedLocation(item)}</h2>
              {facts(item).length > 0 && <p className="idxFacts">{facts(item).join(' · ')}</p>}
              <IdxListingSource attribution={item} officialIcon={data.config.officialIcon} />
              <div className="idxNext">
                <strong>Questions about this property?</strong>
                <Link className="btn ink" to={'/contact?topic=Showing&listing=' + item.id}>
                  Ask Russ about a tour <ArrowRight size={17} />
                </Link>
                <Link
                  className="lineLink"
                  to="/financing"
                  state={{ propertyPrice: item.price, hoa: monthlyDues(item) }}
                >
                  Estimate my payment
                </Link>
              </div>
            </div>
            <div className="idxDescription">
              {item.remarks && (
                <>
                  <h2>About the property</h2>
                  <p>{item.remarks}</p>
                </>
              )}
              <dl>
                {[
                  ['Property type', item.subtype || item.type],
                  ['Subdivision', item.subdivision],
                  ['County', item.county],
                  ['Year built', item.yearBuilt || undefined],
                  ['Garage spaces', item.garageSpaces],
                  ['Annual property tax', item.annualTax !== undefined ? money(item.annualTax) : undefined],
                  [
                    'Association fee',
                    item.fee !== undefined ? money(item.fee) + ' · ' + item.frequency : undefined,
                  ],
                ].map(
                  ([label, value]) =>
                    value !== undefined && (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ),
                )}
              </dl>
              <IdxListingSource attribution={item} officialIcon={data.config.officialIcon} />
            </div>
          </div>
          <Disclosure data={data} />
        </>
      )}
    </div>
  )
}
const fields = ['min', 'max', 'beds', 'baths', 'land', 'garage', 'type', 'year'] as const
function Filters({
  params,
  close,
  apply,
}: {
  params: URLSearchParams
  close: () => void
  apply: (next: URLSearchParams) => void
}) {
  const [error, warn] = useState(false)
  return (
    <Modal className="idxFilterDialog" title="Search filters" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          if (form.get('max') && Number(form.get('min')) > Number(form.get('max'))) {
            warn(true)
            return
          }
          const next = new URLSearchParams(params)
          for (const key of fields) {
            const value = String(form.get(key) || '')
            if (value) next.set(key, value)
            else next.delete(key)
          }
          next.delete('page')
          next.delete('homeOnly')
          if (next.get('type') === 'homes') {
            next.delete('type')
            next.set('homeOnly', '1')
          }
          apply(next)
        }}
      >
        <label>
          Property type
          <select
            name="type"
            defaultValue={params.get('homeOnly') === '1' ? 'homes' : params.get('type') || ''}
          >
            <option value="">All properties</option>
            <option value="homes">Homes only</option>
            {propertyTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <div className="idxFields">
          {(
            [
              ['min', 'Min price ($)'],
              ['max', 'Max price ($)'],
              ['beds', 'Bedrooms'],
              ['baths', 'Bathrooms'],
              ['land', 'Min acres'],
              ['garage', 'Garage spaces'],
              ['year', 'Built since'],
            ] as const
          ).map(([name, label]) => (
            <label key={name}>
              {label}
              {['beds', 'baths', 'garage'].includes(name) ? (
                <select name={name} defaultValue={params.get(name) || ''}>
                  <option value="">Any</option>
                  {(name === 'baths' ? [1, 1.5, 2, 2.5, 3, 3.5, 4, 5] : [1, 2, 3, 4, 5, 6]).map((n) => (
                    <option value={n} key={n}>
                      {n}+
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  inputMode={name === 'land' ? 'decimal' : 'numeric'}
                  min="0"
                  max={name === 'year' ? new Date().getFullYear() + 5 : 9999999999}
                  step={name === 'land' ? '0.01' : '1'}
                  placeholder="Any"
                  name={name}
                  defaultValue={params.get(name) || ''}
                />
              )}
            </label>
          ))}
        </div>
        {error && <p role="alert">Minimum price must be below the maximum.</p>}
        <div className="idxApply">
          <button
            type="button"
            className="lineLink"
            onClick={() => {
              const next = new URLSearchParams(params)
              for (const key of fields) next.delete(key)
              next.delete('page')
              next.delete('plan')
              next.delete('homeOnly')
              apply(next)
            }}
          >
            Clear filters
          </button>
          <button className="btn ink">
            Show results <ArrowRight size={17} />
          </button>
        </div>
      </form>
    </Modal>
  )
}
function shortLabel(k: string, v: string) {
  return (
    (
      {
        homeOnly: 'Homes only',
        min: 'From ' + money(+v),
        max: 'Up to ' + money(+v),
        land: v === '1' ? '1+ acre' : v + '+ acres',
        beds: v + '+ beds',
        baths: v + '+ baths',
        garage: v + '+ garage spaces',
        year: 'Since ' + v,
      } as Record<string, string>
    )[k] || v
  )
}
function Compare({ items, icon }: { items: Listing[]; icon: string }) {
  return (
    <section aria-label="Compare saved homes" className="idxCompare">
      {items.map((h) => (
        <div key={h.id}>
          <Link to={detailLink(h.id)} state={{ back: '/saved' }}>
            <Cover item={h} />
            <strong>{displayedLocation(h)}</strong>
          </Link>
          <dl>
            {[
              ['Price', money(h.price)],
              ['Beds', h.beds],
              [
                'Baths',
                [h.fullBaths != null ? h.fullBaths + ' full' : '', h.halfBaths ? h.halfBaths + ' half' : '']
                  .filter(Boolean)
                  .join(', ') || undefined,
              ],
              ['Acres', h.acres],
            ].map(([field, value]) => (
              <div key={field}>
                <dt>{field}</dt>
                <dd>{value ?? '—'}</dd>
              </div>
            ))}
          </dl>
          <IdxListingSource attribution={h} officialIcon={icon} />
        </div>
      ))}
    </section>
  )
}

export function LicensedBrowse({ saved = false, invest = false }: { saved?: boolean; invest?: boolean }) {
  const [params] = useSearchParams()
  const id = params.get('listing')
  return id && publicId.test(id) ? <Detail id={id} key={id} /> : <Collection saved={saved} invest={invest} />
}

function Collection({ saved, invest }: { saved: boolean; invest: boolean }) {
  const [params, update] = useSearchParams(),
    loc = useLocation()
  const { ids, forget } = useContext(savedContext)
  const { active } = useJourney()
  const [filter, open] = useState(false),
    [compare, change] = useState(false)
  const [small, compact] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width:820px)').matches,
  )
  const map = !saved && params.get('view') !== 'list'
  const container = useRef<HTMLDivElement>(null)
  const view = parseBox(params.get('box'))
  const [picked, select] = useState('')
  const [pointed, point] = useState('')
  const [card, hoverCard] = useState('')
  const slot = useRef<HTMLDivElement>(null)
  const [initialBox, setInitialBox] = useState<Box | null>(null)
  const plan = active && params.get('plan') === '1' ? active : null
  const showAll = params.get('fit') === 'all'
  const outline = useMemo(() => (!saved ? parseArea(params.get('area')) : null), [params, saved])
  const local = map && !plan && !invest && !params.get('q') && !view && !showAll && !outline
  useEffect(() => {
    if (!local || !slot.current) return
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width, height },
        },
      ]) => {
        if (width && height) setInitialBox(openingArea(width, height))
      },
    )
    observer.observe(slot.current)
    return () => observer.disconnect()
  }, [local])
  const viewport = view || (local ? initialBox : null)
  const effective = useMemo(() => {
    const p = plan ? planSearch(plan) : new URLSearchParams()
    if (invest && !plan && !params.has('type') && !params.has('all') && !params.has('homeOnly'))
      p.set('type', 'Multifamily')
    if (saved) p.set('saved', ids.join(','))
    else
      for (const key of ['q', 'sort', 'box', 'homeOnly', 'fit', ...fields])
        if (params.get(key)) p.set(key, params.get(key)!)
    if (!saved && params.has('area')) {
      p.set('area', params.get('area')!)
      p.delete('city')
      p.delete('q')
    }
    if (local && initialBox) p.set('box', initialBox.join(','))
    if (params.get('page')) p.set('page', params.get('page')!)
    if (small) p.set('compact', '1')
    return p
  }, [params, plan, invest, saved, ids, small, local, initialBox])
  const path = local && !initialBox ? '' : 'search?' + effective.toString()
  const { data, error, retry } = useIdx<Results>(path)
  const matches = data?.items || []
  const [above, raise] = useState(false)
  const { data: preview, error: previewError } = useIdx<ListingResult>(picked ? 'listing/' + picked : '')
  const chosen = preview?.item
  const colocated = useMemo(() => {
    if (!picked || !data) return
    const homes = mapHomes(data.pins)
    const selected = homes.find((h) => h.id === picked)
    if (!selected) return
    const [x, y] = selected.point
    if (
      !homes.some(
        (h) => h.id !== picked && Math.abs(h.point[0] - x) < 0.000002 && Math.abs(h.point[1] - y) < 0.000002,
      )
    )
      return
    return [x - 0.000002, y - 0.000002, x + 0.000002, y + 0.000002].map((n) => n.toFixed(7)).join(',')
  }, [picked, data])
  const scroll = useRef(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 820px)')
    const onSize = () => compact(mq.matches)
    onSize()
    mq.addEventListener('change', onSize)
    return () => mq.removeEventListener('change', onSize)
  }, [])
  useEffect(() => {
    if (data && !scroll.current && lastPosition?.key === loc.key) {
      window.scrollTo({ top: lastPosition.top, behavior: 'instant' })
      container.current?.scrollTo({ top: lastPosition.list, behavior: 'instant' })
      scroll.current = true
    }
  }, [data, loc.key])
  useEffect(() => {
    if (!picked) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') select('')
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [picked])
  const go = (next: URLSearchParams, replace = true) => {
    select('')
    point('')
    hoverCard('')
    if (invest && !next.has('type')) next.set('all', '1')
    update(next, { replace })
  }
  const set = (key: string, value: string, reset = false) => {
    const next = new URLSearchParams(params)
    if (key !== 'page') next.delete('page')
    if (reset || key === 'box') next.delete('fit')
    if (key === 'view' && value === 'list' && local && initialBox) next.set('box', initialBox.join(','))
    if (reset) {
      next.delete('area')
      next.delete('box')
      next.delete('plan')
    }
    if (value) next.set(key, value)
    else next.delete(key)
    go(next)
    if (key === 'page') {
      container.current?.scrollTo(0, 0)
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }
  const setView = (box: Box) => {
    const v = box.map((n) => n.toFixed(6)).join(',')
    if (v !== params.get('box')) set('box', v)
  }
  const setOutline = (area: string) => {
    const next = new URLSearchParams(params)
    for (const key of ['page', 'q', 'fit', 'box', 'area']) next.delete(key)
    if (area) next.set('area', area)
    else if (outline && !plan) next.set('box', view?.join(',') || areaBox(outline).join(','))
    go(next, false)
    container.current?.scrollTo(0, 0)
  }
  const allAreas = () => {
    const next = new URLSearchParams(params)
    next.delete('box')
    next.delete('page')
    next.set('fit', 'all')
    go(next)
  }
  const showMap = map && !error
  const total = data?.count ?? 0
  const pages = Math.ceil((data?.available || 0) / perPage)
  const filterCount = fields.filter((k) => effective.has(k)).length + Number(effective.has('homeOnly'))
  const title = saved ? 'Saved homes' : invest ? 'Investment properties' : 'Homes for sale'
  const reset = (
    <button className="lineLink" onClick={() => go(new URLSearchParams())}>
      Clear search
    </button>
  )
  const heading = data
    ? number(total) + ' ' + (total === 1 ? 'property' : 'properties') + (viewport && !map ? ' in view' : '')
    : 'Searching…'
  const onMap = data ? data.withLocation - (showAll ? 0 : data.distant || 0) : 0
  const missingSaved = saved && data && ids.length !== total
  const hasPlanLimits = plan && Number.isFinite(budget(plan).cap)
  return (
    <div className={'idxPage idxSearch' + (showMap ? ' idxWithMap' : '') + (saved ? ' idxSaved' : '')}>
      <div className="idxFrame">
        <div className="idxTool">
          <h1 className={saved ? '' : 'sr-only'}>{title}</h1>
          {!saved && (
            <form
              className="idxQuery"
              role="search"
              key={params.get('q') || ''}
              onSubmit={(e) => {
                e.preventDefault()
                const q = String(new FormData(e.currentTarget).get('q') || '').trim()
                set('q', q, true)
              }}
            >
              <MapPin size={19} />
              <LocationInput
                placeholder={small ? 'City, ZIP or address' : 'City, ZIP, address or MLS #'}
                initial={params.get('q') || ''}
              />
              <button aria-label="Search homes">
                <Search size={18} />
              </button>
            </form>
          )}
          {!saved && (
            <div className="idxTools">
              <button
                aria-label={'Filters' + (filterCount ? ', ' + filterCount + ' applied' : '')}
                onClick={() => open(true)}
              >
                <SlidersHorizontal size={17} />
                <span>Filters</span>
                {filterCount > 0 && <b>{filterCount}</b>}
              </button>
              <button
                aria-label={map ? 'List view' : 'Map view'}
                onClick={() => set('view', map ? 'list' : '')}
              >
                {map ? <List size={18} /> : <MapIcon size={18} />}
                <span>{map ? 'List' : 'Map'}</span>
              </button>
            </div>
          )}
          {saved && (
            <Link className="lineLink" to="/buy">
              Find homes
            </Link>
          )}
          <div className="idxBroker">
            <b>The Agency Real Estate</b>
            <a href="tel:+14175072877">417-507-2877</a>
          </div>
        </div>
        {(plan ||
          filterCount > 0 ||
          (outline && !map) ||
          (view && (!map || params.get('q'))) ||
          (active && !saved)) && (
          <div className="idxChips">
            {active && !saved && (
              <button
                className="idxPlanChip"
                aria-pressed={!!plan}
                onClick={() => go(new URLSearchParams(plan ? '' : 'plan=1'))}
              >
                {plan ? 'My plan ×' : 'Use my plan'}
              </button>
            )}
            {effective.has('city') && <span>{effective.get('city')}</span>}
            {[...fields, 'homeOnly'].map(
              (k) =>
                effective.has(k) && (
                  <button
                    key={k}
                    onClick={() => {
                      const next = new URLSearchParams(params)
                      if (plan) {
                        effective.forEach((v, key) => {
                          if (key !== 'compact' && key !== 'city') next.set(key, v)
                        })
                        if (effective.get('city')) next.set('q', effective.get('city')!)
                        next.delete('plan')
                      }
                      next.delete(k)
                      next.delete('page')
                      go(next)
                    }}
                  >
                    {shortLabel(k, effective.get(k)!)} <X size={13} />
                  </button>
                ),
            )}
            {outline && !map && (
              <button onClick={() => setOutline('')}>
                Drawn area <X size={13} />
              </button>
            )}
            {view && (!map || params.get('q') || plan) && (
              <button onClick={() => set('box', '')}>
                Reset map <X size={13} />
              </button>
            )}
            {view && params.get('q') && !plan && (
              <button onClick={() => set('q', '')}>Search this area</button>
            )}
            {(filterCount > 0 || plan) && reset}
          </div>
        )}
        {plan && (
          <div className="idxPlanLine">
            {hasPlanLimits ? 'Price limit based on your plan. Actual taxes, insurance and dues vary. ' : ''}
            {plan.kind === kinds[2] ? 'Newer homes appear first. Confirm new construction with Russ. ' : ''}
            {plan.kind === kinds[4] ? 'Showing multifamily properties. ' : ''}
            <Link to="/plan" className="lineLink">
              Review plan
            </Link>
          </div>
        )}
        {filter && (
          <Filters
            params={effective}
            close={() => open(false)}
            apply={(next) => {
              if (next.get('city')) next.set('q', next.get('city')!)
              next.delete('city')
              next.delete('compact')
              if (local) next.delete('box')
              if (!map) next.set('view', 'list')
              open(false)
              go(next)
            }}
          />
        )}
        <div className="idxWorkspace">
          {showMap && (
            <div className="idxMapSlot" ref={slot} aria-busy={!data}>
              <Suspense fallback={<div className="idxMapWait">Opening map…</div>}>
                <SearchMap
                  viewport={viewport}
                  emphasis={picked || card}
                  hover={point}
                  bounds={outline ? areaBox(outline) : data?.box}
                  outline={outline}
                  onOutline={setOutline}
                  pins={data?.pins ?? []}
                  onSelect={(id, upper = false) => {
                    select(id)
                    raise(upper)
                  }}
                  onBounds={setView}
                  onList={() => set('view', 'list')}
                />
              </Suspense>
              <div className="idxMapCount" role="status">
                {data
                  ? number(onMap) + (viewport ? ' in view' : outline ? ' in area' : ' on map')
                  : 'Searching…'}
                {outline && <button onClick={() => setOutline('')}>Clear area</button>}
                {!outline && !plan && !params.get('q') && viewport && (
                  <button onClick={allAreas}>All areas</button>
                )}
                {showAll && !outline && !plan && !params.get('q') && !invest && (
                  <button onClick={() => set('fit', '')}>Springfield area</button>
                )}
                {data && data.distant > 0 && (
                  <button
                    onClick={() => set('fit', showAll ? '' : 'all')}
                    aria-label={
                      showAll
                        ? 'Zoom to town'
                        : 'Show all ' + number(data.withLocation) + ' mapped properties'
                    }
                  >
                    {showAll ? 'Zoom closer' : 'Show all ' + number(data.withLocation)}
                  </button>
                )}
              </div>
              {data && !data.withLocation && (
                <div className="idxNoMap">
                  {total ? 'These listings have no map location.' : 'No properties here.'}{' '}
                  {outline ? (
                    view ? (
                      <button onClick={() => set('box', '')}>Zoom to outline</button>
                    ) : (
                      <>Try a wider outline.</>
                    )
                  ) : (
                    <>
                      <button onClick={() => set('view', 'list')}>View list</button> {reset}
                    </>
                  )}
                </div>
              )}
              {picked && data && (
                <div className={'idxSelected' + (above ? ' idxUpper' : '')}>
                  {chosen ? (
                    <Link
                      to={detailLink(chosen.id)}
                      onClick={() => rememberPosition(loc.key)}
                      state={{ back: loc.pathname + loc.search, originKey: loc.key }}
                    >
                      <Cover item={chosen} />
                      <span>
                        <b>{money(chosen.price)}</b>
                        {facts(chosen).length > 0 && <span>{facts(chosen).slice(0, 2).join(' · ')}</span>}
                        <span>{displayedLocation(chosen)}</span>
                        <u>View property</u>
                      </span>
                    </Link>
                  ) : (
                    <span>{previewError ? 'Property unavailable' : 'Opening property…'}</span>
                  )}
                  <div className="idxPreviewActions">
                    <button aria-label="Close property preview" onClick={() => select('')}>
                      <X size={18} />
                    </button>
                    {chosen && <Save h={{ id: chosen.id, name: displayAddress(chosen) }} />}
                  </div>
                  {colocated && chosen && (
                    <button
                      className="idxMoreHere"
                      onClick={() => {
                        const next = new URLSearchParams(params)
                        next.set('view', 'list')
                        next.set('box', colocated)
                        next.delete('fit')
                        next.delete('page')
                        go(next)
                      }}
                    >
                      More properties at this spot <ArrowRight size={15} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="idxResults" ref={container}>
            {data ? (
              <>
                <div className="idxResultsTitle">
                  <h2>{heading}</h2>
                  {!saved && (
                    <select
                      aria-label="Sort homes"
                      value={effective.get('sort') || sorts[0]}
                      onChange={(e) => set('sort', e.target.value)}
                    >
                      {sorts.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  )}
                </div>
                <Credit data={data} />
                <div className="idxImportant">
                  Some IDX listings have been excluded from this website. For personal use by prospective
                  buyers only. Automated collection is prohibited.
                </div>
                {total > data.available && (
                  <p className="idxLimit">
                    Showing the first {data.available} results. Zoom in or add a filter to narrow your search.
                  </p>
                )}
                {!saved && !view && total > data.withLocation && (
                  <p className="idxLimit">
                    {number(total - data.withLocation)} without a map location appear only in the list.
                  </p>
                )}
                {saved && (
                  <div className="idxSavedTools">
                    <span>
                      Saved on this device. {ids.length >= saveLimit ? 'Remove a home to save another.' : ''}
                    </span>
                    {total >= 2 && (
                      <button className="lineLink" onClick={() => change(!compare)}>
                        {compare ? 'Show cards' : 'Compare homes'}
                      </button>
                    )}
                  </div>
                )}
                {missingSaved && (
                  <p>
                    {ids.length - total} saved {ids.length - total === 1 ? 'property is' : 'properties are'}{' '}
                    no longer available.
                    {ids.length <= perPage && (
                      <button
                        className="lineLink"
                        onClick={() => forget(ids.filter((id) => !matches.some((item) => item.id === id)))}
                      >
                        Remove unavailable
                      </button>
                    )}
                  </p>
                )}
                {matches.length ? (
                  compare && saved && total >= 2 ? (
                    <Compare items={matches} icon={data.config.officialIcon} />
                  ) : (
                    <div className="idxCards">
                      {matches.map((item, i) => (
                        <Card
                          key={item.id}
                          item={item}
                          eager={i < 2}
                          icon={data.config.officialIcon}
                          lit={pointed === item.id || picked === item.id}
                          hover={showMap ? hoverCard : undefined}
                        />
                      ))}
                    </div>
                  )
                ) : (
                  <div className="idxStatus">
                    <h2>{saved ? 'Save a home with the heart.' : 'No properties match.'}</h2>
                    {saved ? (
                      <Link className="btn ink" to="/buy">
                        Browse homes
                      </Link>
                    ) : (
                      <>
                        <p>Try a wider area or fewer filters.</p>
                        {reset}
                      </>
                    )}
                  </div>
                )}
                {pages > 1 && (
                  <nav className="idxPaging" aria-label="Results pages">
                    <button disabled={data.page === 1} onClick={() => set('page', String(data.page - 1))}>
                      <ChevronLeft size={17} /> Previous
                    </button>
                    {data.page} of {pages}
                    <button disabled={data.page === pages} onClick={() => set('page', String(data.page + 1))}>
                      Next <ChevronRight size={17} />
                    </button>
                  </nav>
                )}
              </>
            ) : (
              <Status code={error} retry={retry} />
            )}
          </div>
        </div>
      </div>
      {data && <Disclosure data={data} />}
    </div>
  )
}
