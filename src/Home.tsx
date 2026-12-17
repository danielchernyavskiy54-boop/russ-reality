import { Link, useNavigate } from 'react-router-dom'
import { Calculator, HandCoins, MapPin, Search } from 'lucide-react'
import { Cards, Split } from './ui'
import { cities } from './data'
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
        <Split img="interior.jpg" tag="Buying a home" title="Start with your budget." dark>
          <p>
            Tell us where you’d like to live and what you want to spend. See homes that fit and compare two
            monthly payments. No email required.
          </p>
          <Link className="btn gold" to="/plan">
            Build my buying plan
          </Link>
        </Split>
      </section>
    </>
  )
}
