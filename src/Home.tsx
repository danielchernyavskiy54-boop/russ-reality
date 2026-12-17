import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MapPin, Search, ChevronLeft, ChevronRight, KeyRound, House, ChevronDown } from 'lucide-react'
import { Cards, Split } from './ui'
import { ranges, types, cities } from './data'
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
const scenes = ['ozarks.webp', 'home-2.jpg', 'home-3.jpg']
function Hero() {
  const navigate = useNavigate()
  const [page, setPage] = useState(0)
  return (
    <section className="hero">
      <div className="backdrop" key={page}>
        <img src={'/assets/' + scenes[page]} alt="Illustrative home in the Ozarks" fetchPriority="high" />
      </div>
      <div className="wrap heroInner">
        <div className="heroCopy">
          <div className="eyebrow">Southwest Missouri</div>
          <h1>
            Find the place
            <br />
            you call <em>home.</em>
          </h1>
          <p>Real Estate. Real Results.</p>
          <div className="actions">
            <Link to="/buy" className="btn gold">
              <Search size={18} />
              Explore Homes
            </Link>
            <Link to="/plan" className="btn glass">
              <KeyRound size={18} />
              Find My Buying Options
            </Link>
          </div>
          <Link to="/sell" className="sellLink">
            <House size={16} />
            Sell Your Home
          </Link>
        </div>
        <span className="demoLabel">Website preview</span>
        <div className="slider">
          <div className="slideCount" aria-live="polite">
            0{page + 1}
            <span>
              <i style={{ left: (page * 100) / 3 + '%' }} />
            </span>
            03
          </div>
          <button className="icon" aria-label="Previous home image" onClick={() => setPage((page + 2) % 3)}>
            <ChevronLeft />
          </button>
          <button className="icon" aria-label="Next home image" onClick={() => setPage((page + 1) % 3)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <form
        className="searchbar wrap"
        onSubmit={(e) => {
          e.preventDefault()
          const params = new URLSearchParams()
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v) params.set(k, String(v))
          })
          navigate('/buy?' + params)
        }}
      >
        <label>
          <span>Location</span>
          <div>
            <MapPin size={18} />
            <input
              name="q"
              aria-label="City or ZIP code"
              placeholder="City or ZIP code"
              list="cities"
              autoComplete="off"
            />
          </div>
        </label>
        <LocationList />
        {[
          ['Price range', 'range', ranges, 'Any price'],
          ['Bedrooms', 'beds', ['1', '2', '3', '4', '5'], 'Any beds'],
          ['Property type', 'type', types, 'All types'],
        ].map(([name, key, values, defaultValue]) => (
          <label key={String(key)}>
            <span>{name}</span>
            <div>
              <select aria-label={String(name)} name={String(key)}>
                <option value="">{defaultValue}</option>
                {(values as string[]).map((val) => (
                  <option key={val} value={val}>
                    {val}
                    {key === 'beds' ? '+ beds' : ''}
                  </option>
                ))}
              </select>
              <ChevronDown size={17} />
            </div>
          </label>
        ))}
        <button className="btn ink">
          <Search size={18} />
          Search
        </button>
      </form>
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
          <p>{a.excerpt}</p>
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
          <div>
            <div className="eyebrow">Sample listings</div>
            <h2>Featured homes</h2>
          </div>
          <Link className="lineLink" to="/buy">
            View all homes
          </Link>
        </div>
        <Cards />
      </section>
      <div className="wrap">
        <Split tag="Your buying plan" title="Where should you start?" img="interior.jpg" dark>
          <p>
            Pick a location, a budget and a few things you’d love to have. See which homes fit and what a
            monthly payment might look like.
          </p>
          <Link className="btn gold" to="/plan">
            Find my buying options
          </Link>
        </Split>
      </div>
      <section className="wrap duo">
        <div>
          <div className="eyebrow">Financing</div>
          <h2>What fits your budget?</h2>
          <p>Compare down payments and loan terms side by side.</p>
          <Link to="/financing" className="lineLink">
            Estimate a payment
          </Link>
        </div>
        <div>
          <div className="eyebrow">Sold portfolio</div>
          <h2>A look inside</h2>
          <p>Preview how a completed sale could be presented.</p>
          <Link to="/sold" className="lineLink">
            Explore the sample portfolio
          </Link>
        </div>
      </section>
      <Split img="kitchen.jpg" tag="Selling a home" title="Ready for your next chapter?" reverse>
        <p>Tell Russ about your home, the changes you’ve made and when you’d like to move.</p>
        <Link className="btn ink" to="/sell">
          Explore selling
        </Link>
      </Split>
      <section className="section wrap">
        <div className="row">
          <h2>Market insights</h2>
          <Link to="/insights" className="lineLink">
            All articles
          </Link>
        </div>
        <InsightsGrid items={articles.slice(0, 3)} />
      </section>
      <section className="aboutStrip">
        <div className="wrap">
          <div className="eyebrow">Meet Russ</div>
          <h2>From automotive sales to real estate.</h2>
          <p>Get to know Russ and his work with The Agency Real Estate in Southwest Missouri.</p>
          <Link className="btn outline" to="/about">
            About Russ
          </Link>
        </div>
      </section>
    </>
  )
}
