import { useInventory } from './Inventory'
import { useState, useContext, useEffect, useRef } from 'react'
import { CompareHomes } from './CompareHomes'
import { calculatorKey, useJourney } from './Journey'
import { budget, matchingHomes, paymentForHome, fitsLimits } from './buyer'
import { loanLine } from './CostTools'
import { Link, useSearchParams, useParams, useLocation } from 'react-router-dom'
import {
  ChevronDown,
  SlidersHorizontal,
  Map,
  List,
  Search,
  Share2,
  Expand,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  MapPin,
} from 'lucide-react'
import { homes as sampleOrder, photo, money, number, matches, types, flags, ranges, type Home } from './data'
import { Cards, Intro, Modal, Save, Stats, savedContext } from './ui'
import { ListingSource } from './ListingSource'
import { LocationList } from './Home'
import { Calculator } from './Finance'

function DemoMap({ items }: { items: Home[] }) {
  const loc = useLocation()
  const [zoom, setZoom] = useState(1),
    [shift, setShift] = useState([0, 0]),
    [pick, select] = useState('')
  const start = useRef<number[]>([])
  const px = (v: number, axis: number) => 50 + (v - 50) * zoom + shift[axis]
  const shown = items.filter((h) => px(h.x, 0) > 0 && px(h.x, 0) < 100 && px(h.y, 1) > 0 && px(h.y, 1) < 100)
  const selected = shown.find((h) => h.id === pick)
  return (
    <>
      <p className="muted">
        Sample map · Locations are approximate. Drag or zoom to see only the homes in view.
      </p>
      <div
        className="map"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button,a')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          start.current = [e.clientX, e.clientY, ...shift]
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const [x, y, left, top] = start.current
          setShift(
            [
              left + (100 * (e.clientX - x)) / e.currentTarget.clientWidth,
              top + (100 * (e.clientY - y)) / e.currentTarget.clientHeight,
            ].map((n) => Math.max(-50 * zoom, Math.min(n, 50 * zoom))),
          )
        }}
      >
        <div
          className="terrain"
          style={{
            left: px(0, 0) + '%',
            top: px(0, 1) + '%',
            width: zoom * 100 + '%',
            height: zoom * 100 + '%',
          }}
        >
          <svg viewBox="0 0 800 400" preserveAspectRatio="none" aria-hidden="true">
            <path
              fill="#ccd7bf"
              d="M0 0H190L60 130 0 190ZM480 400L800 180V400ZM260 260L310 300 240 400H0V350Z"
            />
            <g fill="none">
              <path stroke="#a7c7c9" strokeWidth="9" d="M-50 310 Q90 200 230 240T460 200T870 155" />
              <path
                stroke="#fffdf4"
                strokeWidth="8"
                d="M-2 112L220 145 330 143 520 141 810 60M260 -2L340 110 355 173 170 204 -2 280M320 410L305 201 350 140 421 151 510 270 420 417M452 333L580 340 802 213"
              />
            </g>
          </svg>
        </div>
        {shown.map((h) => (
          <button
            key={h.id}
            className="pin"
            aria-pressed={h.id === pick}
            style={{ left: px(h.x, 0) + '%', top: px(h.y, 1) + '%' }}
            onClick={() => select(h.id === pick ? '' : h.id)}
          >
            {money(h.price / 1000)}k
          </button>
        ))}
        <div className="zoom">
          <button className="icon" aria-label="Zoom in" onClick={() => setZoom(Math.min(4, zoom + 0.5))}>
            <Plus />
          </button>
          <button className="icon" aria-label="Zoom out" onClick={() => setZoom(Math.max(1, zoom - 0.5))}>
            <Minus />
          </button>
          <button
            onClick={() => {
              setZoom(1)
              setShift([0, 0])
            }}
          >
            Reset
          </button>
        </div>
        {selected && (
          <Link
            className="maplink"
            state={{ backTo: loc.pathname + loc.search }}
            to={'/homes/' + selected.id}
          >
            {selected.name}, {selected.city} · View home
          </Link>
        )}
      </div>
      <p>
        {shown.length} {shown.length === 1 ? 'home' : 'homes'} in view
      </p>
      <Cards items={shown} />
    </>
  )
}

const sorters: Record<string, (a: Home, b: Home) => number> = {
  Featured: () => 0,
  Newest: (a, b) =>
    Number(b.flags.includes(2)) - Number(a.flags.includes(2)) ||
    sampleOrder.findIndex((h) => h.id === b.id) - sampleOrder.findIndex((h) => h.id === a.id),
  'Lowest price': (a, b) => a.price - b.price,
  'Highest price': (a, b) => b.price - a.price,
  Largest: (a, b) => b.area - a.area,
}
export function Browse({ saved = false, invest = false }: { saved?: boolean; invest?: boolean }) {
  const [q, setQ] = useSearchParams(),
    [more, setMore] = useState(() =>
      ['min', 'max', 'area', 'baths', 'garage', 'land', ...flags.map((_, i) => 'f' + i)].some((k) =>
        q.has(k),
      ),
    ),
    { ids } = useContext(savedContext)
  const map = q.has('map')
  const sort = q.get('sort') || 'Featured'
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(q)
    if (v) next.set(k, v)
    else next.delete(k)
    if (k === 'range') {
      next.delete('min')
      next.delete('max')
    }
    if (['min', 'max'].includes(k)) next.delete('range')
    setQ(next, { replace: true })
  }
  const { homes } = useInventory()
  const { active, step } = useJourney()
  const withinPlan = !!active && q.get('plan') === '1'
  const filtered = withinPlan ? matchingHomes(active, homes) : homes
  const results = filtered
    .filter((h) => (!saved || ids.includes(h.id)) && (!invest || h.flags.includes(1)) && matches(h, q))
    .sort(Object.hasOwn(sorters, sort) ? sorters[sort] : sorters.Featured)
  const select = (k: string, label: string, options: string[], suffix = '') => (
    <select aria-label={label} value={q.get(k) || ''} onChange={(e) => set(k, e.target.value)}>
      <option value="">{label}</option>
      {options.map((o) => (
        <option value={o} key={o}>
          {o}
          {suffix}
        </option>
      ))}
    </select>
  )
  const input = (key: string, title: string) => (
    <label>
      {title}
      <input
        type="number"
        min="0"
        placeholder="Any"
        step={key === 'land' ? '0.1' : '1'}
        value={q.get(key) || ''}
        onChange={(e) => set(key, e.currentTarget.value)}
      />
    </label>
  )
  return (
    <div className="wrap page browse">
      <Intro
        tag="Southwest Missouri"
        title={saved ? 'Saved homes' : invest ? 'Investment properties' : 'Homes for sale'}
      >
        <small>{saved ? 'Saved in this browser. ' : ''}Sample homes. Ask Russ what’s for sale today.</small>
      </Intro>
      {saved && results.length > 1 && <CompareHomes items={results} />}
      {saved && results.length === 1 && (
        <p>
          Save another home to compare prices, monthly costs and cash needed upfront.{' '}
          <Link to="/buy" className="lineLink">
            Find another home
          </Link>
        </p>
      )}
      {saved && results.length > 1 && <h2>Your shortlist</h2>}
      {!saved && ids.length >= 2 && (
        <Link className="lineLink compareLink" to="/saved">
          Compare saved homes
        </Link>
      )}
      {active && !saved && (
        <div className="planFilter">
          <label className="tick">
            <input
              type="checkbox"
              checked={withinPlan}
              onChange={(e) => set('plan', e.target.checked ? '1' : '')}
            />
            Show only homes that fit my plan
          </label>
          <Link to="/plan" className="lineLink">
            Review plan
          </Link>
        </div>
      )}
      {!active && q.get('plan') === '1' && (
        <p>
          Finish a buying plan in this tab to see which homes fit your budget.{' '}
          <Link to="/plan" className="lineLink">
            Start my plan
          </Link>
        </p>
      )}
      {invest && (
        <div className="actions">
          <Link className="lineLink" to="/funding?goal=investment">
            Investment financing
          </Link>
          <Link className="lineLink" to="/contact?topic=Investment">
            Ask Russ about a property
          </Link>
        </div>
      )}
      {(!saved || q.size > 0) && (
        <>
          <div className={'filters' + (more ? ' expanded' : '')}>
            <label className="loc">
              <Search size={18} />
              <input
                type="search"
                list="cities"
                value={q.get('q') || ''}
                placeholder="City or ZIP code"
                aria-label="City, ZIP or home name"
                onChange={(e) => set('q', e.target.value)}
              />
              <LocationList />
            </label>
            <div className="quickFilters">
              {select('range', 'Any price', ranges)}
              {select('beds', 'Bedrooms', ['1', '2', '3', '4', '5'], '+ beds')}
              {select('type', 'All types', types)}
            </div>
            <button className="btn outline" aria-expanded={more} onClick={() => setMore(!more)}>
              <SlidersHorizontal size={18} />
              {more ? 'Close filters' : 'Filters'}
            </button>
          </div>
          {more && (
            <div className="extras">
              <div className="fields">
                {input('min', 'Minimum price ($)')}
                {input('max', 'Maximum price ($)')}
                <label>
                  Bathrooms{select('baths', 'Any', ['1', '1.5', '2', '2.5', '3', '3.5', '4'], '+')}
                </label>
                {input('area', 'Living area (min. sq ft)')}
                {input('land', 'Lot size (min. acres)')}
                {input('garage', 'Minimum garage spaces')}
              </div>
              <div className="actions">
                {flags.map((flag, i) =>
                  invest && i === 1 ? null : (
                    <label className="tick" key={flag}>
                      <input
                        type="checkbox"
                        checked={q.has('f' + i)}
                        onChange={(e) => set('f' + i, e.target.checked ? 'yes' : '')}
                      />
                      {flag}
                    </label>
                  ),
                )}
              </div>
            </div>
          )}
          <div className="row results">
            <span>
              {results.length} {results.length === 1 ? 'home' : 'homes'}{' '}
              {[...q.keys()].some((k) =>
                [
                  'q',
                  'type',
                  'range',
                  'beds',
                  'min',
                  'max',
                  'garage',
                  'land',
                  'area',
                  'baths',
                  ...flags.map((_, i) => 'f' + i),
                ].includes(k),
              ) && (
                <button className="reset" onClick={() => setQ({})}>
                  Clear filters
                </button>
              )}
            </span>
            <div className="actions">
              <select value={sort} aria-label="Sort listings" onChange={(e) => set('sort', e.target.value)}>
                {Object.keys(sorters).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <button onClick={() => set('map', map ? '' : '1')}>
                {map ? (
                  <>
                    <List />
                    List
                  </>
                ) : (
                  <>
                    <Map />
                    Map
                  </>
                )}
              </button>
            </div>
          </div>
        </>
      )}
      {!results.length ? (
        <div className="empty">
          <h2>{saved && !ids.length ? 'Save homes to compare' : 'No matches yet.'}</h2>
          <p>
            {saved && !ids.length
              ? 'Tap the heart on a home to save it here. Save two to compare costs.'
              : 'Try a wider price range, a different area or fewer filters.'}
          </p>
          {saved ? (
            <Link className="btn ink" to="/buy">
              Explore homes
            </Link>
          ) : (
            <div className="actions emptyActions">
              <button className="btn ink" onClick={() => setQ({})}>
                Reset search
              </button>
              <Link className="lineLink" to="/plan">
                {step ? 'Review my plan' : 'Start a buying plan'}
              </Link>
            </div>
          )}
        </div>
      ) : map ? (
        <DemoMap items={results} />
      ) : (
        <Cards items={results} />
      )}
      {results.length > 0 && !saved && (
        <div className="actions">
          {ids.length === 1 ? (
            <Link to="/saved" className="btn outline">
              View saved home
            </Link>
          ) : ids.length === 0 ? (
            <small>Tap the heart on two homes to compare monthly costs.</small>
          ) : (
            <Link className="btn outline" to="/saved">
              View saved homes
            </Link>
          )}
          {!active && (
            <Link className="lineLink" to="/plan">
              {step ? 'Continue my plan' : 'Which homes fit my budget?'}
            </Link>
          )}
        </div>
      )}
      <div className="discovery">
        <h3>Have a different home in mind?</h3>
        <Link className="lineLink" to="/contact?topic=Property">
          Ask Russ about a listing
        </Link>
      </div>
    </div>
  )
}

function Gallery({ home }: { home: Home }) {
  const photos = [photo(home), '/assets/interior.jpg', '/assets/kitchen.jpg']
  const [index, go] = useState(0),
    [open, setOpen] = useState(false)
  const move = (by: number) => go((i) => (i + by + photos.length) % photos.length)
  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  return (
    <>
      <div className="gallery">
        {photos.map((p, i) => (
          <button
            aria-label={i === 0 ? 'View all photos of ' + home.name : 'Open photo ' + (i + 1)}
            key={p}
            onClick={() => {
              go(i)
              setOpen(true)
            }}
          >
            <img src={p} alt={['Exterior', 'Living room', 'Kitchen'][i]} />
            {i === 0 && (
              <span>
                <Expand size={17} />
                View all photos
              </span>
            )}
          </button>
        ))}
      </div>
      {open && (
        <Modal
          close={() => setOpen(false)}
          title={home.name + ' · ' + (index + 1) + ' / ' + photos.length}
          large
        >
          <div className="lightbox">
            <img src={photos[index]} alt="Sample photo gallery" />
            <button className="icon" aria-label="Previous photo" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button className="icon" aria-label="Next photo" onClick={() => move(1)}>
              <ChevronRight />
            </button>
          </div>
          <small>These sample photos show different homes.</small>
        </Modal>
      )}
    </>
  )
}
export function Detail() {
  const { id } = useParams()
  const { homes } = useInventory()
  const h = homes.find((v) => v.id === id)
  const [copy, setCopy] = useState('Share')
  const { active, standard, remember } = useJourney()
  const { ids } = useContext(savedContext)
  const { state } = useLocation()
  const from = typeof state?.backTo === 'string' ? state.backTo : ''
  const back = /^\/(?:buy|saved|invest|plan)?(?:\?|$)/.test(from) ? from : '/buy'
  if (!h) return <Missing />
  const costs = paymentForHome(h, active ?? standard)
  const limited = active && Number.isFinite(budget(active, h.hoa).cap)
  const ask = '/contact?home=' + h.id + '&topic='
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: h.name, url: location.href })
      else {
        await navigator.clipboard.writeText(location.href)
        setCopy('Link copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setCopy(location.href)
    }
  }
  return (
    <div className="wrap page listing">
      <div className="row">
        <Link to={back} state={{ focusCard: h.id }} className="lineLink">
          {back.startsWith('/saved')
            ? 'Saved homes'
            : back.startsWith('/plan')
              ? 'My buying plan'
              : back === '/'
                ? 'Featured homes'
                : back === '/buy'
                  ? 'Browse homes'
                  : 'Back to results'}
        </Link>
        <div className="actions">
          <Save h={h} full />
          <button className="btn outline" onClick={share}>
            <Share2 size={18} />
            {copy}
          </button>
        </div>
      </div>
      <Gallery home={h} />
      <div className="info">
        <div>
          <div className="eyebrow">Sample listing</div>
          <h1>{h.name}</h1>
          <p className="local">
            <MapPin size={16} />
            {h.city}, MO {h.zip} · Southwest Missouri
          </p>
          <div className="listingCost">
            <strong>{money(h.price)}</strong>
            <a href="#payment">{money(costs.monthly)}/mo est.</a>
          </div>
          {limited && (
            <small>
              {fitsLimits(active, h) ? 'Within your budget' : 'Above your budget'} · {money(costs.cash)}{' '}
              upfront
            </small>
          )}
          <Stats h={h} />
          <p>{h.copy}</p>
          <ListingSource home={h} />
          <details>
            <summary>
              What to check on a tour <ChevronDown size={18} />
            </summary>
            <p>
              {h.land > 2
                ? 'Ask how you reach the property and request the well and septic records.'
                : h.hoa
                  ? 'Ask for the homeowners association budget. What do the dues cover? Are there extra charges coming up?'
                  : 'Ask how old the roof is and when the heating and cooling systems were last serviced.'}{' '}
              Look for signs of water damage and ask about past repairs.
            </p>
            <Link to="/insights/before-an-offer" className="lineLink">
              Before making an offer
            </Link>
          </details>
          <details>
            <summary>
              Home details <ChevronDown size={18} />
            </summary>
            <dl>
              {Object.entries({
                Property: types[h.type],
                'Year built': h.year,
                Lot: h.land ? h.land + ' acres' : 'Shared grounds',
                Parking: h.garage ? h.garage + ' in garage' : 'Off-street parking',
                Inside: h.inside,
                Outside: h.outside,
                'Heating & cooling': 'Electric heat pump, central air',
                Utilities: h.land > 2 ? 'Private well and septic' : 'Public water and sewer',
                'HOA dues': h.hoa ? money(h.hoa) + '/month' : 'None',
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </details>
          <Link to={'/buy?map=1&q=' + h.zip} className="lineLink">
            View sample map
          </Link>
        </div>
        <aside>
          <small>{active ? 'Estimate from your plan' : 'Estimated monthly cost'}</small>
          <h2>
            {money(costs.monthly)}
            <small> / mo</small>
          </h2>
          <small>
            {loanLine(costs.terms, active?.terms)} · {money(costs.cash)} upfront
          </small>
          <Link className="btn gold" to={ask + 'Showing'}>
            Ask to tour similar homes
          </Link>
          <Link className="btn outline" to={ask + 'Property'}>
            Ask about this example
          </Link>
          <a className="lineLink" href="#payment">
            See what’s included
          </a>
          <div className="officeContact">
            The Agency Real Estate · <a href="tel:+14175072877">417-507-2877</a>
          </div>
        </aside>
      </div>
      <Calculator key={h.price} home={h} />
      <div className="detailLinks">
        {ids.includes(h.id) && (
          <Link className="lineLink" to="/saved">
            {ids.length > 1 ? 'Compare saved homes' : 'View saved home'}
          </Link>
        )}
        <Link
          className="lineLink"
          to="/funding?goal=down-payment&from=calculator"
          onClick={() =>
            remember({
              scope: calculatorKey(h.id, !!active, h.price),
              loan: costs.terms,
              backTo: '/homes/' + h.id + '#payment',
            })
          }
        >
          Need help with the down payment?
        </Link>
      </div>
      {homes.length > 1 && (
        <section className="nextHomes">
          <h2>{active ? 'More homes that fit your plan' : 'Keep exploring'}</h2>
          {(() => {
            const choices = (active ? matchingHomes(active, homes) : homes)
              .filter((x) => x.id !== h.id)
              .sort((x, y) => Math.abs(h.price - x.price) - Math.abs(h.price - y.price))
              .slice(0, 3)
            return choices.length ? (
              <Cards items={choices} />
            ) : (
              <p>
                No other sample homes fit these choices.{' '}
                <Link className="lineLink" to="/plan">
                  Review your plan
                </Link>
              </p>
            )
          })()}
        </section>
      )}
    </div>
  )
}
export function Missing() {
  return (
    <div className="wrap page empty">
      <h1>We couldn’t find that page</h1>
      <Link className="btn ink" to="/">
        Return home
      </Link>
    </div>
  )
}
