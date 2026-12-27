import { useContext, useState, useRef } from 'react'
import { licensed, staging } from './staging'
import { Link, useNavigate } from 'react-router-dom'
import { MapPin, Search, ArrowUpRight, ArrowRight, ArrowLeft } from 'lucide-react'
import { Cards, savedContext } from './ui'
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
import { FeaturedListings } from './LicensedBrowse'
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
  const { step, update, buyer, saleStep, seller } = useJourney()
  const city = useRef<HTMLInputElement>(null)
  const selling = saleStep || seller.city
  return (
    <section className="wrap homeIntro">
      <h1>
        Find a home in <em>Southwest Missouri</em>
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
        <MapPin size={21} aria-hidden="true" />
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
          <Search size={18} aria-hidden="true" />
          <span>
            Search<span> homes</span>
          </span>
        </button>
      </form>
      <nav className="buyerTools" aria-label="Home buying tools">
        <Link to="/funding?goal=down-payment">Down payment help</Link>
        <Link
          to="/plan"
          onClick={() => {
            const t = cities.find((c) => c.toLowerCase() === city.current?.value.trim().toLowerCase())
            if (t && !step && !buyer.city) update({ ...buyer, city: t })
          }}
        >
          {step === 8 ? 'View my plan' : step ? 'Resume my plan' : 'Buying plan'}
        </Link>
        <Link to="/financing">Mortgage calculator</Link>
      </nav>
      <Link to={selling ? '/valuation' : '/sell'} className="homeSellerLink">
        {saleStep === 3
          ? 'View my selling plan'
          : selling
            ? 'Continue my selling plan'
            : 'Selling your home?'}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
      {!licensed && (
        <small className="demoLabel">{staging ? 'Private review' : 'Website preview'} · Sample homes</small>
      )}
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
    <section className="homePlan night">
      <h2>{active ? 'Your buying plan' : step ? 'Continue your buying plan' : 'What can I afford?'}</h2>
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
            : 'Finish your plan to see upfront costs and matching homes.'}
        </p>
      ) : (
        <>
          <p>Enter a monthly budget, including taxes and insurance, to estimate a home price.</p>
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
    </section>
  )
}

export function HomePage() {
  const { saleStep, seller } = useJourney()
  const { data, error } = useIdx<FeaturedResult>(licensed ? 'featured' : '')
  return (
    <>
      <Hero />
      {licensed && !data && !error && (
        <div className="wrap idxFeatured featuredPending" role="status">
          <div className="row">
            <h2>Featured listings</h2>
          </div>
          <div className="idxFeaturedRail">
            <span>Loading listings…</span>
          </div>
        </div>
      )}
      {data?.items.length ? <FeaturedListings data={data} /> : null}
      {licensed ? <SearchShortcuts /> : <Featured />}
      <div className="wrap homeAdvice">
        <HomeBudget />
        <div className="homeNotes">
          <section>
            <h2>What will you walk away with?</h2>
            <p>Compare two offers after repairs, closing costs and your mortgage payoff.</p>
            <div className="actions">
              <Link className="lineLink" to="/sell#proceeds">
                Estimate what I’d keep
              </Link>
              <Link className="lineLink" to={saleStep || seller.city ? '/valuation' : '/sell'}>
                {saleStep === 3
                  ? 'View my selling plan'
                  : saleStep || seller.city
                    ? 'Continue my selling plan'
                    : 'Sell with Russ'}
              </Link>
            </div>
          </section>
          <section>
            <h2>Send me the address.</h2>
            <p>
              A listing link works, too. I’ll check nearby sales and tell you what I’d look for on a tour.
            </p>
            <div className="actions">
              <Link className="btn ink" to="/contact?topic=Property">
                Ask Russ <ArrowRight size={16} />
              </Link>
              <a className="lineLink" href="tel:+14175015311">
                417-501-5311
              </a>
              <Link className="lineLink" to="/about">
                About Russ
              </Link>
            </div>
          </section>
        </div>
      </div>
      <ClientVoices />
      <section className="wrap cityLinks">
        <div className="row">
          <h2>Buying in the Ozarks</h2>
          <Link className="lineLink" to="/insights">
            All guides
          </Link>
        </div>
        <div className="townGrid">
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
    </>
  )
}
