import { Link, useParams } from 'react-router-dom'
import { useState } from 'react'
import { Intro, Split, Brand } from './ui'
import { InsightsGrid } from './Home'
import { Missing } from './Browse'
import { articles } from './editorial'
import { sold } from './data'
import credits from './credits.json'
export function Sell() {
  return (
    <div className="wrap page">
      <Split tag="Sell with Russ" img="kitchen.jpg" title="What could your home sell for?" dark>
        <p>
          Start with the details a price estimate can miss, from the condition of the roof to a newly
          finished kitchen.
        </p>
        <Link className="btn gold" to="/valuation">
          Discover what your home could sell for
        </Link>
      </Split>
      <section className="section">
        <h2>From pricing to closing</h2>
        <div className="cards">
          {[
            [
              'Set a price',
              'Compare nearby sales, current competition, recent improvements and the timing of your move.',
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
            <div className="step" key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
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
        <p>
          These examples show how a sale could be presented. They do not represent Russ’s sales history.
        </p>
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
            Whether you’re comparing your first two homes, preparing to sell or looking at an investment, a
            conversation can start with what you want to change about where you live.
          </p>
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
  return (
    <div className="wrap page">
      <Intro tag="The journal" title="Market insights">
        <p>Practical reading for your next move in Southwest Missouri.</p>
      </Intro>
      <div className="actions">
        {['All', ...new Set(articles.map((a) => a.category))].map((c) => (
          <button key={c} className="choice" aria-pressed={c === category} onClick={() => select(c)}>
            {c}
          </button>
        ))}
      </div>
      <InsightsGrid items={articles.filter((a) => category === 'All' || a.category === category)} />
    </div>
  )
}
export function Article() {
  const { id } = useParams(),
    a = articles.find((v) => v.id === id)
  if (!a) return <Missing />
  return (
    <article className="wrap page reading">
      <Link className="lineLink" to="/insights">
        Market insights
      </Link>
      <Intro tag={a.category + ' · ' + a.readTime} title={a.title}>
        <p>{a.excerpt}</p>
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
        <Link className="btn ink" to={'/contact?article=' + a.id}>
          Discuss with Russ
        </Link>
        <Link className="lineLink" to={a.category === 'Selling' ? '/sell' : '/financing'}>
          {a.category === 'Selling' ? 'Plan your sale' : 'Explore financing'}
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
