import { Link, useNavigate } from 'react-router-dom'
import { Calculator, HandCoins, MapPin, Search, Compass, ArrowUpRight } from 'lucide-react'
import { Cards, Split } from './ui'
import { cities } from './data'
import { citiesForGuides } from './guides'
import { articles } from './editorial'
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
              Down Payment Help
            </Link>
            <Link className="planTool" to="/plan">
              <Compass size={23} aria-hidden="true" />
              My Buying Plan
            </Link>
            <Link to="/financing">
              <Calculator size={23} aria-hidden="true" />
              Mortgage Calculator
            </Link>
          </nav>
        </div>
        <small className="demoLabel">Website preview · Illustrative homes</small>
      </div>
    </section>
  )
}
export function InsightsGrid({ items = articles }) {
  return (
    <div className="cards">
      {items.map((a) => (
        <Link key={a.id} className="article" to={'/insights/' + a.id}>
          <div className="pic">
            <img loading="lazy" src={a.image} alt="" />
          </div>
          <small>
            {a.category} · {a.readTime}
          </small>
          <h3>{a.title}</h3>
        </Link>
      ))}
    </div>
  )
}

export function HomePage() {
  return (
    <>
      <Hero />
      <section className="wrap section featured">
        <div className="row">
          <h2>Featured homes</h2>
          <Link className="lineLink" to="/buy">
            See all homes
          </Link>
        </div>
        <Cards />
      </section>
      <section className="wrap homePlan">
        <Split img="interior.jpg" tag="Buying a home" title="What fits your budget?" dark>
          <p>
            Start with a monthly payment or a price. See what you’d need upfront and which sample homes fit.
            No email required.
          </p>
          <Link className="btn gold" to="/plan">
            Build my buying plan
          </Link>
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
      <section className="wrap section">
        <Split reverse img="kitchen.jpg" tag="Selling a home" title="Planning your next move?">
          <p>See how nearby sales, improvements and your timing can shape a pricing conversation.</p>
          <Link className="btn ink" to="/sell">
            Sell with Russ
          </Link>
        </Split>
      </section>
    </>
  )
}
