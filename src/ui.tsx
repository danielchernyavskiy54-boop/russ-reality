import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Heart, Menu, X, Phone, BedDouble, Bath, Maximize, Check, MapPin } from 'lucide-react'
import { useJourney } from './Journey'
import { paymentForHome, fitsLimits } from './buyer'
import { useInventory } from './Inventory'
import { ListingSource } from './ListingSource'
import { licensed } from './staging'
import { saveLimit } from './idxSearch'
import { type Home, photo, number, money } from './data'

export const savedContext = createContext<{
  ids: string[]
  toggle: (id: string) => void
  forget: (ids: string[]) => void
}>({
  ids: [],
  toggle: () => {},
  forget: () => {},
})
function Logo() {
  return (
    <Link className="brand" aria-label="Russ Realty Group home" to="/">
      <svg viewBox="0 0 108 88" aria-hidden="true">
        <defs>
          <linearGradient id="gold" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#b77e27" />
            <stop offset=".3" stopColor="#d9a84d" />
            <stop offset=".52" stopColor="#ffdf95" />
            <stop offset=".75" stopColor="#c4994c" />
            <stop offset="1" stopColor="#fbe2a5" />
          </linearGradient>
        </defs>
        <path
          fill="url(#gold)"
          d="M1 1H32C62 1 73 37 40 53L71 87H1ZM47 1H70C99 1 111 36 77 52L107 87H79L49 54C71 41 73 13 47 1Z"
        />
      </svg>
      <span>
        Russ Realty <small>Group</small>
      </span>
    </Link>
  )
}

export function Brand() {
  return (
    <div className="brandBlock">
      <Logo />
      <span className="brokerCredit">
        Powered by <strong>The Agency Real Estate</strong>
      </span>
    </div>
  )
}
const mainLinks = [
  ['Homes', '/buy'],
  ['Sell', '/sell'],
  ['Calculator', '/financing'],
  ['Guides', '/insights'],
  ['About Russ', '/about'],
]
const moreLinks = [
  ['Buying plan', '/plan'],
  ['Ways to buy', '/funding'],
  ['Invest', '/invest'],
  ['Sold homes', '/sold'],
]
function links(items: string[][]) {
  return items.map(([label, to]) => (
    <NavLink key={to} to={to}>
      {label}
    </NavLink>
  ))
}
export function Header() {
  const { ids } = useContext(savedContext)
  const menuButton = useRef<HTMLButtonElement>(null)
  const [panel, set] = useState(''),
    ref = useRef<HTMLElement>(null),
    loc = useLocation()
  useEffect(() => {
    set('')
  }, [loc])
  useEffect(() => {
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) set('')
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panel) {
        set('')
        menuButton.current?.focus()
      }
    }
    document.addEventListener('focusin', close)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('focusin', close)
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', key)
    }
  }, [panel])
  return (
    <header ref={ref} className={loc.pathname === '/' ? 'over' : ''}>
      <div className="bar wrap">
        <Brand />
        <nav className="desk">{links(mainLinks)}</nav>
        <div className="barActions">
          <NavLink to="/saved" className="icon saves" aria-label={'Saved homes, ' + ids.length}>
            <Heart size={22} fill={ids.length ? 'currentColor' : 'none'} />
            {!!ids.length && <b>{ids.length}</b>}
          </NavLink>
          <Link className="btn gold talk" aria-label="Talk to Russ" to="/contact">
            <Phone size={16} />
            Talk to Russ
          </Link>
          <button
            className="burger icon"
            ref={menuButton}
            aria-controls={panel ? 'primary-menu' : undefined}
            aria-expanded={panel === 'nav'}
            aria-label="Menu"
            onClick={() => set(panel ? '' : 'nav')}
          >
            {panel === 'nav' ? <X /> : <Menu />}
          </button>
        </div>
        {panel === 'nav' && (
          <nav id="primary-menu" className="mobileNav" aria-label="Main navigation">
            <div className="wrap">
              <div>
                <small>Buying</small>
                {links([
                  ['Homes', '/buy'],
                  ['Buying plan', '/plan'],
                  ['Calculator', '/financing'],
                  ['Ways to buy', '/funding'],
                  ['Invest', '/invest'],
                ])}
              </div>
              <div>
                <small>Selling</small>
                {links([
                  ['Sell with Russ', '/sell'],
                  ['Selling plan', '/valuation'],
                ])}
                <Link to="/sell#proceeds">What I’d keep</Link>
                {links([['Sold homes', '/sold']])}
              </div>
              <div className="menuMore">
                {links([
                  ['Home', '/'],
                  ['Guides', '/insights'],
                  ['About Russ', '/about'],
                  ['Saved homes' + (ids.length ? ' (' + ids.length + ')' : ''), '/saved'],
                ])}
              </div>
              <Link className="btn gold" to="/contact">
                <Phone size={17} /> Talk to Russ
              </Link>
            </div>
          </nav>
        )}
      </div>
    </header>
  )
}
export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <div className="footrow">
          <div>
            <Brand />
            <p>Real Estate. Real Results.</p>
          </div>
          <nav>{links(mainLinks)}</nav>
          <nav>
            {links(moreLinks)}
            <Link to="/saved">Saved homes</Link>
          </nav>
          <div className="stack">
            <b>Russ Realty Group</b>
            <a href="tel:+14175015311">417-501-5311</a>
            <a href="mailto:russ@yourpropertyagency.com">russ@yourpropertyagency.com</a>
            <a href="https://yourpropertyagency.com">The Agency Real Estate</a>
            <a href="tel:+14175072877">417-507-2877</a>
          </div>
        </div>
        <div className="legal">
          {licensed ? (
            <span>Ruslan Prisyazhnyuk · The Agency Real Estate</span>
          ) : (
            <span data-nosnippet="">Website preview · Search results show sample homes.</span>
          )}
          <nav aria-label="Website information">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms &amp; copyright</Link>
            <Link to="/credits">Image credits</Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}
export function Save({ h, full = false }: { h: Pick<Home, 'id' | 'name'>; full?: boolean }) {
  const { ids, toggle } = useContext(savedContext),
    on = ids.includes(h.id)
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={licensed && !on && ids.length >= saveLimit}
      title={licensed && !on && ids.length >= saveLimit ? 'Remove a saved home to save another.' : undefined}
      className={full ? 'btn outline' : 'fav icon'}
      aria-label={
        full
          ? on
            ? 'Saved — remove ' + h.name
            : 'Save home — ' + h.name
          : (on ? 'Unsave ' : 'Save ') + h.name
      }
      onClick={() => toggle(h.id)}
    >
      <Heart size={19} fill={on ? 'currentColor' : 'none'} />
      {full && (on ? 'Saved' : 'Save home')}
    </button>
  )
}
export function Stats({ h }: { h: Home }) {
  return (
    <div className="stats">
      <span>
        <BedDouble />
        {h.beds} {h.beds === 1 ? 'bed' : 'beds'}
      </span>
      <span>
        <Bath />
        {h.baths} {h.baths === 1 ? 'bath' : 'baths'}
      </span>
      <span>
        <Maximize />
        {number(h.area)} sq ft
      </span>
    </div>
  )
}
export function Cards({ items, explain }: { items?: Home[]; explain?: (home: Home) => ReactNode }) {
  const { featured } = useInventory()
  const rows = items ?? featured
  const { active, standard } = useJourney()
  const { pathname, search } = useLocation()
  const backTo = pathname + search
  return (
    <div className="cards">
      {rows.map((h) => (
        <article className="property" key={h.id} id={'card-' + h.id}>
          <Link to={'/homes/' + h.id} state={{ backTo }}>
            <div className="pic">
              <img loading="lazy" src={photo(h)} alt={h.name + ' sample exterior'} />
              <span className="status">
                {h.flags.includes(4)
                  ? 'Open house'
                  : h.flags.includes(3)
                    ? 'Price reduced'
                    : h.flags.includes(0)
                      ? 'New build'
                      : 'For sale'}{' '}
                · Sample
              </span>
            </div>
            <div className="price">
              {money(h.price)}
              {active && !explain && (
                <span className="monthlyTag">
                  {money(paymentForHome(h, active ?? standard).monthly)}/mo est.
                </span>
              )}
            </div>
            {active && !explain && !fitsLimits(active, h) && (
              <small className="exceeds">Above your budget</small>
            )}
            <div className="local">
              <MapPin size={16} />
              {h.name} · {h.city}, MO {h.zip}
            </div>
            <Stats h={h} />
            {explain?.(h)}
            <ListingSource compact />
          </Link>
          <Save h={h} />
        </article>
      ))}
    </div>
  )
}
export function Intro({ tag, title, children }: { tag: string; title: string; children?: ReactNode }) {
  return (
    <div className="intro">
      <div className="eyebrow">{tag}</div>
      <h1>{title}</h1>
      {children}
    </div>
  )
}
export function Split({
  img,
  tag,
  title,
  children,
  reverse = false,
  dark = false,
  primary = false,
}: {
  img: string
  tag: string
  title: string
  children: ReactNode
  reverse?: boolean
  dark?: boolean
  primary?: boolean
}) {
  return (
    <section className={'split ' + (reverse ? 'reverse ' : '') + (dark ? 'night' : '')}>
      <img loading="lazy" src={'/assets/' + img} alt="Sample home photo" />
      <div>
        <div className="eyebrow">{tag}</div>
        {primary ? <h1>{title}</h1> : <h2>{title}</h2>}
        {children}
      </div>
    </section>
  )
}
export function Modal({
  title,
  children,
  close,
  large = false,
  className = '',
}: {
  title: string
  children: ReactNode
  close: () => void
  large?: boolean
  className?: string
}) {
  const el = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = el.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  // Keep the dialog out of any styled callout or nested disclosure that
  // launched it. Native dialogs still inherit the launcher's text colors.
  if (typeof document === 'undefined') return null
  return createPortal(
    <dialog
      ref={el}
      className={large ? 'large' : className}
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation()
      }}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
    >
      <div className="modalBody">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}
export function CheckLabel({ value, on, label }: { value: boolean; on: () => void; label: string }) {
  return (
    <button type="button" className="choice" aria-pressed={value} onClick={on}>
      {label}
      {value && <Check size={18} />}
    </button>
  )
}
