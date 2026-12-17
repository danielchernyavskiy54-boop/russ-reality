import { useContext, useState, useRef } from 'react'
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
import { Dollars, loanLine } from './CostTools'
import { citiesForGuides } from './guides'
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
            <button className="btn ink" aria-label="Search homes">
              <Search size={18} />
              <span>Search homes</span>
            </button>
          </form>
          <nav className="buyerTools" aria-label="Home buying tools">
            <Link to="/funding?goal=down-payment">
              <HandCoins size={23} aria-hidden="true" />
              <span>Down Payment Help</span>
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
              <span>{step === 8 ? 'View My Plan' : step ? 'Resume My Plan' : 'My Buying Plan'}</span>
            </Link>
            <Link to="/financing">
              <Calculator size={23} aria-hidden="true" />
              <span>Mortgage Calculator</span>
            </Link>
          </nav>
          <Link to="/sell" className="heroSell">
            {saleStep ? 'My selling plan' : 'Selling a home?'}{' '}
            <span>
              {saleStep ? 'Continue' : 'Start here'} <ArrowRight size={16} />
            </span>
          </Link>
        </div>
        <small className="demoLabel">Website preview · Illustrative homes</small>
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
        <h2>{plan ? 'Homes that fit' : 'Featured homes'}</h2>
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
          <small>Save two homes to compare costs.</small>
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
  const { step, buyer, update, go, active } = useJourney()
  const navigate = useNavigate()
  const [limit, set] = useState('')
  const trial = { ...newBuyer(), mode: 'Monthly payment' as const, limit, unknownFunds: true }
  const numbers = budget(active ?? trial)
  const viable = !!numbers.cap && Number.isFinite(numbers.cap)
  function start() {
    if (!step && +limit > 0 && viable) {
      update({ ...buyer, mode: 'Monthly payment', limit })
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
                ? 'Your plan points to ' +
                  money(numbers.cap) +
                  ' at about ' +
                  money(numbers.cost.monthly) +
                  ' per month. Review your costs and the homes that fit.'
                : 'Review your numbers and decide what to check with Russ.'
              : 'Your answers are still here. Finish your plan to compare upfront costs and see which homes fit.'}
          </p>
        ) : (
          <>
            <p>Start with a monthly payment. See a price before you factor in savings.</p>
            <Dollars label="Monthly budget" value={limit} onChange={set} placeholder="Enter a payment" />
            <div className="trialResult" role="status">
              {limit &&
                (+limit > 20000 ? (
                  'That’s a large monthly amount. Check that you entered a payment.'
                ) : viable ? (
                  <>
                    <strong>{money(numbers.cap)}</strong> estimated price{' '}
                    <small>About {money(numbers.cost.cash)} upfront</small>
                  </>
                ) : (
                  'The monthly cost estimate starts at ' + money(numbers.fixed) + ' before the loan.'
                ))}
            </div>
            <small>
              {loanLine(trial.terms)}. Includes {money(numbers.fixed)}/mo in example tax and insurance.
            </small>
          </>
        )}
        <button className="btn gold" onClick={start}>
          {active
            ? 'Review my plan'
            : step
              ? 'Continue my plan'
              : limit && viable
                ? 'Use this payment in my plan'
                : 'Build my buying plan'}{' '}
          <ArrowRight size={17} />
        </button>
      </Split>
    </section>
  )
}

export function HomePage() {
  const { saleStep } = useJourney()
  return (
    <>
      <Hero />
      <Featured />
      <HomeBudget />
      <section className="wrap section sellerInvite">
        <Split reverse img="kitchen.jpg" tag="Selling a home" title="What would you keep after the sale?">
          <p>
            Compare two offers after selling costs, then ask Russ how recent sales in your area could shape
            your asking price.
          </p>
          <div className="actions">
            <Link className="btn ink" to="/sell">
              Sell with Russ
            </Link>
            <Link className="lineLink" to={saleStep ? '/valuation' : '/sell#proceeds'}>
              {saleStep ? 'My selling plan' : 'Estimate my proceeds'}
            </Link>
          </div>
        </Split>
      </section>
      <section className="wrap duo meetRuss">
        <div>
          <div className="eyebrow">Meet Russ</div>
          <h2>Found a home somewhere else?</h2>
          <p>
            Send Russ the address or listing link. Ask what to check on a tour, how to compare the price or
            which costs to look into first.
          </p>
          <Link className="btn ink" to="/contact?topic=Property">
            Ask Russ about a home
          </Link>
        </div>
        <div>
          <h3>Russ Realty Group</h3>
          <p>
            Russ brings his sales experience from Select Motor Company to real estate in Southwest Missouri.
            He works with The Agency Real Estate.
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
    </>
  )
}
