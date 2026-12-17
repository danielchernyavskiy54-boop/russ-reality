import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Market } from './Resources'
import { Intro, Split, Brand } from './ui'
import { InsightsGrid } from './Home'
import { Missing } from './Browse'
import { citiesForGuides } from './guides'
import { articles, researchedAt } from './editorial'
import { sold } from './data'
import credits from './credits.json'
export function Sell() {
  return (
    <div className="wrap page">
      <Split primary tag="Sell with Russ" img="kitchen.jpg" title="What could your home sell for?" dark>
        <p>
          Tell Russ about the property and any recent work. He can help you compare it with nearby sales.
        </p>
        <Link className="btn gold" to="/valuation">
          Start a pricing review
        </Link>
      </Split>
      <section className="section">
        <h2>How a sale works</h2>
        <div className="saleSteps">
          {[
            [
              'Set a price',
              'Start with recent sales nearby. Compare finished space, lot size and condition. Then check competing listings and discuss how quickly you need to move. Ask Russ for the sales behind the suggested range.',
            ],
            [
              'Prepare the rooms',
              'Walk through the home and prioritize repairs, lighting and presentation before photography.',
            ],
            [
              'Plan the launch',
              'Choose the photographs, listing description and marketing channels that best explain the property.',
            ],
            [
              'Organize showings',
              'Agree on viewing windows, coordinate access and review feedback together.',
            ],
            [
              'Compare offers',
              'Weigh price alongside financing, contingencies, timing and the estimated proceeds from each offer.',
            ],
            ['Get to closing', 'Track inspections, repair agreements, documents and key handoff dates.'],
          ].map(([title, text]) => (
            <details key={title}>
              <summary>
                {title}
                <ChevronDown size={18} />
              </summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
        <details>
          <summary>
            Buying your next home too? <ChevronDown size={18} />
          </summary>
          <p>Plan around your net proceeds and the date you’ll need your next set of keys.</p>
          <Link className="lineLink" to="/insights/buy-and-sell">
            Coordinate both moves
          </Link>
        </details>
        <div className="actions">
          <Link to="/contact?topic=Valuation" className="btn ink">
            Request a pricing review
          </Link>
          <Link className="lineLink" to="/sold">
            Sample sold portfolio
          </Link>
        </div>
      </section>
    </div>
  )
}
export function Sold() {
  const [filter, set] = useState('')
  return (
    <div className="wrap page">
      <Intro tag="Illustrative portfolio" title="Sold homes">
        <p>Sample properties only. Verified sales will appear here.</p>
      </Intro>
      <div className="actions">
        {['', ...sold.map((h) => h.city)].map((c) => (
          <button className="choice" key={c} aria-pressed={c === filter} onClick={() => set(c)}>
            {c || 'All areas'}
          </button>
        ))}
      </div>
      {sold
        .filter((h) => !filter || h.city === filter)
        .map((h, i) => (
          <Split
            key={h.id}
            img={h.image.slice(8)}
            title={h.name}
            tag={'Sold example · ' + h.city + ', MO · ' + h.type}
            reverse={i % 2 === 1}
          >
            <p>{h.description}</p>
            <Link className="lineLink" to="/valuation">
              Plan a sale
            </Link>
          </Split>
        ))}
    </div>
  )
}
export function About() {
  return (
    <div className="wrap page">
      <div className="contact">
        <div className="identity night">
          <Brand />
          <p>Real Estate. Real Results.</p>
        </div>
        <div>
          <Intro tag="The Agency Real Estate" title="Meet Russ" />
          <p>
            Before real estate, Russ worked in automotive sales at Select Motor Company. Today, he brings
            that sales background to Russ Realty Group in Southwest Missouri.
          </p>
          <p>
            Have a home in mind? Send Russ the listing link and one question. Ask what similar homes sold
            for or what to look for during a visit.
          </p>
          <div className="stack">
            <a href="tel:+14175015311">417-501-5311</a>
            <a href="mailto:russ@yourpropertyagency.com">russ@yourpropertyagency.com</a>
          </div>
          <div className="actions">
            <Link className="btn ink" to="/contact">
              Talk to Russ
            </Link>
            <a className="lineLink" href="https://yourpropertyagency.com">
              Visit the brokerage
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
export function Insights() {
  const [category, select] = useState('All')
  const [term, search] = useState('')
  const found = articles.filter(
    (a) =>
      (category === 'All' || a.category === category) &&
      term
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .every((word) =>
          [a.title, a.category, a.excerpt, ...a.sections.map((s) => s.text)]
            .join(' ')
            .toLowerCase()
            .includes(word),
        ),
  )
  return (
    <div className="wrap page">
      <Intro tag="Southwest Missouri" title="Buyer and seller guides">
        <p>
          Explore a local market, plan a purchase or prepare to sell.{' '}
          <a href="#local-market" className="lineLink">
            See market trends
          </a>
        </p>
      </Intro>
      <label className="guideSearch">
        Search guides
        <input
          type="search"
          value={term}
          onChange={(e) => search(e.target.value)}
          placeholder="Try Nixa, down payment or preapproval"
        />
      </label>
      <div className="actions">
        {['All', ...new Set(articles.map((a) => a.category))].map((c) => (
          <button key={c} className="choice" aria-pressed={c === category} onClick={() => select(c)}>
            {c}
          </button>
        ))}
      </div>
      <div role="status" className="guideCount">
        {found.length
          ? found.length + ' ' + (found.length === 1 ? 'guide' : 'guides')
          : 'No matching guides. Try a different search or category.'}{' '}
        {(term || category !== 'All') && (
          <button
            className="lineLink"
            onClick={() => {
              search('')
              select('All')
            }}
          >
            Clear filters
          </button>
        )}
      </div>
      <InsightsGrid items={found} />
      <div id="local-market">
        <Market />
      </div>
    </div>
  )
}
export function Article() {
  const { id } = useParams(),
    a = articles.find((v) => v.id === id)
  if (!a) return <Missing />
  const town = citiesForGuides.find((city) => a.id === city.toLowerCase() + '-buyer-guide')
  const next = town
    ? ['/buy?q=' + town, 'Explore ' + town + ' examples']
    : a.category === 'Selling'
      ? ['/valuation', 'Prepare a pricing review']
      : a.id === '250k-monthly-payment'
        ? ['/financing?example=250k&down=5', 'Adjust this example']
        : a.id === 'missouri-down-payment' || a.id === 'low-down-payment'
          ? ['/funding?goal=down-payment', 'Explore Missouri assistance']
          : a.category === 'Financing'
            ? ['/financing', 'Estimate a payment']
            : ['/plan', 'Build my buying plan']
  return (
    <article className="wrap page reading">
      <Link className="lineLink" to="/insights">
        All guides
      </Link>
      <Intro tag={a.category + ' · ' + a.readTime} title={a.title}>
        <p>{a.excerpt}</p>
        <small>
          Reviewed{' '}
          {new Date(researchedAt + 'T12:00:00Z').toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'UTC',
          })}
        </small>
      </Intro>
      <img src={a.image} alt="" />
      {a.sections.map((s) => (
        <section key={s.heading}>
          <h2>{s.heading}</h2>
          <p>{s.text}</p>
        </section>
      ))}
      <div className="stack">
        <b>Sources</b>
        {a.sources.map((s) => (
          <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
            {s.label}
          </a>
        ))}
      </div>
      <div className="actions">
        <Link className="btn ink" to={next[0]}>
          {next[1]}
        </Link>
        <Link className="lineLink" to={'/contact?article=' + a.id}>
          Discuss with Russ
        </Link>
      </div>
    </article>
  )
}
export function Credits() {
  return (
    <div className="wrap page reading">
      <h1>Image credits</h1>
      <p>
        The dusk image of the timber and stone house is an AI illustration. All photography is for
        illustration only.
      </p>
      <h3>Photography from Unsplash</h3>
      <div className="stack">
        {credits.images.map((i) => (
          <a key={i.file} href={i.sourceUrl}>
            {i.photographer} · {i.file}
          </a>
        ))}
        <a href="https://unsplash.com/license">Unsplash license</a>
      </div>
    </div>
  )
}
