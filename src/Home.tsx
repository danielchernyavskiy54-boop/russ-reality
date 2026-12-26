import { useContext, useState, useRef } from 'react'
import { licensed, staging } from './staging'
import { Link, useNavigate } from 'react-router-dom'
import {
  Calculator,
  HandCoins,
  MapPin,
  Search,
  Compass,
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react'
import { Cards, Split, savedContext } from './ui'
import { cities, money } from './data'
import { useJourney } from './Journey'
import { budget, matchingHomes, newBuyer } from './buyer'
import { useInventory } from './Inventory'
import { Costs, Dollars, PaymentLines, loanLine } from './CostTools'
import { paymentBreakdown } from './math'
import { withRate } from './rates'
import { RateNote, PaymentSources } from './CostSources'
import { citiesForGuides } from './guides'
import { ClientVoices } from './ClientVoices'
import { LocationInput } from './LocationInput'
import { FeaturedListings, Disclosure } from './LicensedBrowse'
import { useIdx } from './useIdx'
import type { FeaturedResult } from './idxSearch'
export function LocationList() {
  return (
    <datalist id="cities">
      {cities.map((c) => (
        <option value={c} key={c} />
      ))}
    </datalist>
  )
}

function Hero() {
  const navigate = useNavigate()
  const { step, update, buyer, saleStep } = useJourney()
  const city = useRef<HTMLInputElement>(null)
  return (
    <section className="hero">
      <div className="backdrop">
        <img
          src="/assets/ozarks.webp"
          alt="Illustration of a stone and timber home at dusk"
          fetchPriority="high"
        />
      </div>
      <div className="wrap heroInner">
        <div className="heroCopy">
          <h1>
            Find a home in
            <br />
            <em>Southwest Missouri</em>
          </h1>
          <form
            className="homeSearch"
            role="search"
            action="/buy"
            onSubmit={(e) => {
              e.preventDefault()
              const term = String(new FormData(e.currentTarget).get('q') || '').trim()
              navigate(term ? '/buy?' + new URLSearchParams({ q: term }) : '/buy')
            }}
          >
            <MapPin size={21} />
            {licensed ? (
              <LocationInput inputRef={city} placeholder="City, ZIP or address" />
            ) : (
              <>
                <input
                  name="q"
                  ref={city}
                  type="search"
                  list="cities"
                  autoComplete="off"
                  placeholder="City or ZIP code"
                  aria-label="City or ZIP code"
                />
                <LocationList />
              </>
            )}
            <button className="btn ink" aria-label="Search homes">
              <Search size={18} />
              <span>Search homes</span>
            </button>
          </form>
          <nav className="buyerTools" aria-label="Home buying tools">
            <Link to="/funding?goal=down-payment">
              <HandCoins size={23} aria-hidden="true" />
              <span>Down payment help</span>
            </Link>
            <Link
              className="planTool"
              to="/plan"
              onClick={() => {
                const t = cities.find((c) => c.toLowerCase() === city.current?.value.trim().toLowerCase())
                if (t && !step && !buyer.city) update({ ...buyer, city: t })
              }}
            >
              <Compass size={23} aria-hidden="true" />
              <span>{step === 8 ? 'View my plan' : step ? 'Resume my plan' : 'My buying plan'}</span>
            </Link>
            <Link to="/financing">
              <Calculator size={23} aria-hidden="true" />
              <span>Mortgage calculator</span>
            </Link>
          </nav>
          <Link to="/sell" className="heroSell">
            {saleStep ? 'My selling plan' : 'Selling a home?'}{' '}
            <span>
              {saleStep ? 'Continue' : 'Start here'} <ArrowRight size={16} />
            </span>
          </Link>
        </div>
        {!licensed && (
          <small className="demoLabel">{staging ? 'Private review' : 'Website preview'} · Sample homes</small>
        )}
      </div>
    </section>
  )
}
function SearchShortcuts() {
  const { active } = useJourney()
  return (
    <section className="wrap idxShortcuts">
      <div className="row">
        <h2>Explore the map</h2>
        <Link to="/buy?fit=all" className="lineLink">
          See all properties
        </Link>
      </div>
      <div>
        {active ? (
          <Link to="/buy?plan=1">
            Homes in my plan <ArrowRight />
          </Link>
        ) : (
          <Link to="/buy?homeOnly=1&max=300000">
            Homes up to $300,000 <ArrowRight />
          </Link>
        )}
        <Link to="/buy?homeOnly=1&land=1">
          Homes on an acre or more <ArrowRight />
        </Link>
        <Link to="/buy?type=Land">
          Land for sale <ArrowRight />
        </Link>
      </div>
    </section>
  )
}
function Featured() {
  const { active } = useJourney()
  const { homes, featured } = useInventory()
  const { ids } = useContext(savedContext)
  const matching = active ? matchingHomes(active, homes) : []
  const plan = matching.length > 0
  const items = plan ? matching.slice(0, 3) : featured
  const rail = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const step = (by: number) => {
    const el = rail.current?.querySelector('.cards')
    if (!el) return
    const child = el.children[Math.max(0, Math.min(items.length - 1, index + by))] as HTMLElement
    el.scrollTo({
      left: child.offsetLeft,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  return (
    <section className="wrap section featured" id="featured">
      <div className="row">
        <h2>{plan ? 'Your matches' : 'Featured homes'}</h2>
        <Link className="lineLink" to={plan ? '/buy?plan=1' : '/buy'}>
          {plan ? 'See matches' : 'See all homes'}
        </Link>
      </div>
      <div
        ref={rail}
        className="featureRail"
        onScrollCapture={(e) => {
          const el = e.target as HTMLElement
          if (el.classList.contains('cards'))
            setIndex(
              Math.min(items.length - 1, Math.round(el.scrollLeft / Math.max(el.clientWidth * 0.9, 1))),
            )
        }}
      >
        <Cards items={items} />
      </div>
      <div className="railEnd">
        {ids.length > 0 ? (
          <Link className="lineLink" to="/saved">
            {ids.length > 1 ? 'Compare saved homes' : 'View saved home'} <ArrowRight size={16} />
          </Link>
        ) : (
          <small>Save two homes to compare costs side by side.</small>
        )}
        {items.length > 1 && (
          <div className="railControls">
            <button
              className="icon"
              aria-label="Previous home"
              disabled={index === 0}
              onClick={() => step(-1)}
            >
              <ArrowLeft size={18} />
            </button>
            <button
              className="icon"
              aria-label="Next home"
              disabled={index === items.length - 1}
              onClick={() => step(1)}
            >
              <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
function HomeBudget() {
  const {
    step,
    buyer,
    update,
    go,
    active,
    market: { pmms },
  } = useJourney()
  const navigate = useNavigate()
  const [limit, set] = useState('')
  const [draft, setTerms] = useState(buyer.terms)
  const terms = withRate(draft, pmms)
  const trial = { ...newBuyer(), terms, mode: 'Monthly payment' as const, limit, unknownFunds: true }
  const numbers = budget(active ?? trial)
  const parts = paymentBreakdown(numbers.cost)
  const checkAmount = +limit > 20000
  const viable = !!numbers.cap && Number.isFinite(numbers.cap)
  function start() {
    if (!step && +limit > 0) {
      update({ ...buyer, terms, mode: 'Monthly payment', limit })
      go(1)
    }
    navigate('/plan')
  }
  return (
    <section className="wrap homePlan">
      <Split
        img="interior.jpg"
        tag="Buying a home"
        title={active ? 'Your buying plan' : step ? 'Pick up where you left off' : 'What fits your budget?'}
        dark
      >
        {step ? (
          <p>
            {active
              ? viable
                ? 'Your estimated price limit is ' +
                  money(numbers.cap) +
                  ' at about ' +
                  money(numbers.cost.monthly) +
                  ' a month. See which homes fit.'
                : 'Review your budget and your next steps.'
              : 'Your answers are here. Finish your plan to see upfront costs and matching homes.'}
          </p>
        ) : (
          <>
            <p>How much would you like to spend each month, including taxes and insurance?</p>
            <Dollars label="Monthly budget" value={limit} onChange={set} placeholder="Enter an amount" />
            <div className="trialResult" role="status">
              {limit &&
                (checkAmount ? (
                  'Is that the home price? You can choose “Purchase price” in your plan.'
                ) : +limit === 0 ? (
                  'Enter a monthly budget above $0.'
                ) : viable ? (
                  <>
                    <strong>{money(numbers.cap)}</strong> estimated home price{' '}
                    <small>
                      About {money(numbers.cost.cash)} upfront for the down payment and closing costs
                    </small>
                    <dl className="trialSplit">
                      <div>
                        <dt>Loan payment</dt>
                        <dd>{money(parts.pi)}/mo</dd>
                      </div>
                      <div>
                        <dt>Taxes &amp; insurance{terms.hoa > 0 && ' + HOA'}</dt>
                        <dd>{money(parts.tax + parts.insurance + parts.mi + parts.hoa)}/mo</dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  'Allow at least ' +
                  money(numbers.minimumMonthly) +
                  '/mo for costs beyond the loan. Check the estimates below.'
                ))}
            </div>
            <small>Example · {loanLine(viable ? numbers.terms : terms, terms)}</small>
            <RateNote loan={terms} change={setTerms} />
            {+limit > 0 && !checkAmount && (
              <Costs plan loan={terms} price={numbers.terms.price} change={setTerms}>
                {viable && <PaymentLines loan={numbers.terms} />}
                <PaymentSources loan={numbers.terms} />
              </Costs>
            )}
          </>
        )}
        <button className="btn gold" onClick={start}>
          {active
            ? 'Review my plan'
            : step
              ? 'Continue my plan'
              : checkAmount || (+limit > 0 && !viable)
                ? 'Review my budget'
                : limit && viable
                  ? 'Use this budget in my plan'
                  : 'Build my buying plan'}{' '}
          <ArrowRight size={17} />
        </button>
      </Split>
    </section>
  )
}

export function HomePage() {
  const { saleStep } = useJourney()
  const { data } = useIdx<FeaturedResult>(licensed ? 'featured' : '')
  const featured = data?.items.length ? data : undefined
  return (
    <>
      <Hero />
      {featured && <FeaturedListings data={featured} />}
      {licensed ? <SearchShortcuts /> : <Featured />}
      <HomeBudget />
      <section className="wrap section sellerInvite">
        <Split reverse img="kitchen.jpg" tag="Selling a home" title="What would you keep after the sale?">
          <p>
            A higher offer can leave you with less after repairs and fees. Compare two offers, or ask Russ
            what homes like yours have sold for.
          </p>
          <div className="actions">
            <Link className="btn ink" to="/sell">
              Sell with Russ
            </Link>
            <Link className="lineLink" to={saleStep ? '/valuation' : '/sell#proceeds'}>
              {saleStep ? 'My selling plan' : 'See what I’d keep'}
            </Link>
          </div>
        </Split>
      </section>
      <section className="wrap duo meetRuss">
        <div>
          <div className="eyebrow">Meet Russ</div>
          <h2>Found a home somewhere else?</h2>
          <p>
            Send Russ the address or a link. He can help you compare the price with nearby sales and decide
            what to check on a tour.
          </p>
          <Link className="btn ink" to="/contact?topic=Property">
            Send Russ a listing
          </Link>
        </div>
        <div>
          <h3>Russ Realty Group</h3>
          <p>
            I started my first business at just 19 years old. Today, I help people across Southwest Missouri
            buy, sell and invest in real estate through The Agency Real Estate.
          </p>
          <div className="actions">
            <a className="lineLink" href="tel:+14175015311">
              417-501-5311
            </a>
            <Link className="lineLink" to="/about">
              More about Russ
            </Link>
          </div>
        </div>
      </section>
      <ClientVoices />
      <section className="wrap cityLinks">
        <div className="eyebrow">Area guides</div>
        <div className="row">
          <h2>Buying in the Ozarks</h2>
          <Link className="lineLink" to="/insights">
            All guides
          </Link>
        </div>
        <div className="townGrid">
          {' '}
          {citiesForGuides.map((city) => (
            <Link key={city} to={'/insights/' + city.toLowerCase() + '-buyer-guide'}>
              {city}
              <ArrowUpRight size={22} />
            </Link>
          ))}
        </div>
        <div className="actions">
          <Link className="lineLink" to="/insights#local-market">
            See Springfield market trends
          </Link>
        </div>
      </section>
      {featured && (
        <div className="idxPage">
          <Disclosure data={featured} />
        </div>
      )}
    </>
  )
}
