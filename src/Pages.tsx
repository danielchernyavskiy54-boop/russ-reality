import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { ArrowUpRight, ArrowRight } from 'lucide-react'
import { Market } from './Resources'
import { Intro, Split, Brand } from './ui'
import { Missing } from './Browse'
import { citiesForGuides } from './guides'
import { articles, researchedAt } from './editorial'
import { sold } from './data'
import credits from './credits.json'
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
      <div className="contact aboutRuss">
        <div className="identity night">
          <Brand />
          <p>Real Estate. Real Results.</p>
        </div>
        <div>
          <Intro tag="The Agency Real Estate" title="Meet Russ" />
          <p>
            Russ helps people buy and sell homes in Southwest Missouri through The Agency Real Estate.
            Before real estate, he worked in sales at Select Motor Company.
          </p>
          <p>
            Send him a listing link or the address of a home you’re thinking of selling. Ask which nearby
            sales he’d compare it with and why.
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
      <div className="discovery">
        <h3>Before you talk</h3>
        <Link className="lineLink" to="/plan">
          Plan a purchase <ArrowRight size={15} />
        </Link>
        <Link className="lineLink" to="/valuation">
          Prepare to sell <ArrowRight size={15} />
        </Link>
      </div>
    </div>
  )
}
const categories = ['All', ...new Set(articles.map((a) => a.category))]
const spotlight = ['250k-monthly-payment', 'buy-and-sell', 'springfield-buyer-guide']
function GuideList({ items }: { items: typeof articles }) {
  return (
    <div className="guideList">
      {items.map((a) => (
        <Link key={a.id} to={'/insights/' + a.id}>
          <div>
            <small>
              {a.category} · {a.readTime}
            </small>
            <h3>{a.title}</h3>
          </div>
          <ArrowUpRight size={19} aria-hidden />
        </Link>
      ))}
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
  const featured = (!term && category === 'All' ? spotlight : []).flatMap((slug) =>
    found.filter((a) => a.id === slug),
  )
  const rest = found.filter((a) => !featured.includes(a))
  return (
    <div className="wrap page guides">
      <Intro tag="Southwest Missouri" title="Buyer and seller guides">
        <p>
          Look up a question or explore the Springfield area.{' '}
          <a href="#local-market" className="lineLink">
            See market trends
          </a>
        </p>
      </Intro>
      <div className="guideFilters">
        <label className="guideSearch">
          Search guides
          <input
            type="search"
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder="Try Nixa or down payment"
          />
        </label>
        <label className="guideCategory">
          Topic
          <select value={category} onChange={(e) => select(e.target.value)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'All' ? 'All topics' : c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions">
        {categories.map((c) => (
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
      {featured.length > 0 && (
        <div className="cards guideFeatures">
          {featured.map((a) => (
            <Link key={a.id} className="article" to={'/insights/' + a.id}>
              <div className="pic">
                <img src={a.image} alt="" loading="lazy" />
              </div>
              <div>
                <small>
                  {a.category} · {a.readTime}
                </small>
                <h3>{a.title}</h3>
              </div>
            </Link>
          ))}
        </div>
      )}
      {!!rest.length && <GuideList items={rest} />}
      {found.length > 0 && (
        <div className="discovery">
          <h3>
            {category === 'Selling'
              ? 'Considering a sale?'
              : category === 'Financing'
                ? 'What would you pay?'
                : 'Ready to plan your move?'}
          </h3>
          <Link
            className="lineLink"
            to={category === 'Selling' ? '/sell' : category === 'Financing' ? '/financing' : '/plan'}
          >
            {category === 'Selling'
              ? 'Sell with Russ'
              : category === 'Financing'
                ? 'Compare payments'
                : 'My buying plan'}{' '}
            <ArrowRight size={16} />
          </Link>
        </div>
      )}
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
      ? a.id === 'buy-and-sell'
        ? ['/sell#proceeds', 'Estimate my proceeds']
        : ['/valuation', 'Prepare a pricing review']
      : a.id === '250k-monthly-payment'
        ? ['/financing?example=250k&down=5', 'Adjust this example']
        : a.id === 'missouri-down-payment' || a.id === 'low-down-payment'
          ? ['/funding?goal=down-payment', 'Explore Missouri assistance']
          : a.category === 'Financing'
            ? ['/financing', 'Estimate a payment']
            : ['/plan', 'Build my buying plan']
  const related = articles.filter((s) => s.category === a.category && s !== a).slice(0, 2)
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
        <Link
          className="lineLink"
          to={
            '/contact?article=' +
            a.id +
            '&topic=' +
            (a.category === 'Selling' ? 'Valuation' : a.category === 'Financing' ? 'Financing' : 'Buying')
          }
        >
          Discuss with Russ
        </Link>
      </div>
      {related.length > 0 && (
        <section className="relatedGuides">
          <h2>Read next</h2>
          <GuideList items={related} />
        </section>
      )}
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
