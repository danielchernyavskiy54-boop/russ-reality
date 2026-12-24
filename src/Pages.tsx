import { licensed } from './staging'
import { Link, useParams } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { ArrowUpRight, ArrowRight } from 'lucide-react'
import { Market } from './Resources'
import { Intro, Split, Brand } from './ui'
import { Missing } from './Browse'
import { citiesForGuides, paymentGuide } from './guides'
import { useJourney } from './Journey'
import { articles, publishedGuides } from './editorial'
import type { PublicStory } from './desk/model'
import credits from './credits.json'
import { staging } from './staging'
import { ClientVoices } from './ClientVoices'
export function Sold() {
  const [filter, set] = useState('')
  const [items, load] = useState<PublicStory[] | null>(staging ? [] : null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (staging) return
    let live = true
    const refresh = async () => {
      try {
        const response = await fetch('/api/portfolio', { credentials: 'omit', cache: 'no-store' })
        if (!response.ok) throw Error()
        const list = await response.json()
        if (!Array.isArray(list)) throw Error()
        if (live) {
          load(list)
          fail(false)
          set((old) => (list.some((item) => item.city === old) ? old : ''))
        }
      } catch {
        if (live) {
          load([])
          fail(true)
        }
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const cities = [...new Set(items?.map((item) => item.city))]
  return (
    <div className="wrap page">
      <Intro tag="Southwest Missouri" title="Sold homes" />
      {items === null ? (
        <p role="status">Loading recent sales…</p>
      ) : !items.length ? (
        <Split img="interior.jpg" tag="Selling your home" title="What sold near you?">
          {failed && <p>We couldn’t load recent sales.</p>}
          <p>
            Ask Russ what nearby homes like yours sold for and how size, condition and location affected the
            price.
          </p>
          <Link className="lineLink" to="/contact?topic=Valuation">
            Ask about recent sales
          </Link>
        </Split>
      ) : (
        <>
          {cities.length > 1 && (
            <div className="actions">
              {['', ...cities].map((c) => (
                <button className="choice" key={c} aria-pressed={c === filter} onClick={() => set(c)}>
                  {c || 'All areas'}
                </button>
              ))}
            </div>
          )}
          {items
            .filter((h) => !filter || h.city === filter)
            .map((h, i) => (
              <section className={'split ' + (i % 2 ? 'reverse' : '')} key={h.photo + i}>
                <img loading="lazy" src={'/api/portfolio/photo/' + h.photo} alt={h.title} />
                <div>
                  <div className="eyebrow">
                    {h.city} · {h.kind} · Represented the {h.side.toLowerCase()}
                  </div>
                  <h2>{h.title}</h2>
                  <p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{h.description}</p>
                  <Link className="lineLink" to={h.side === 'Buyer' ? '/plan' : '/valuation'}>
                    {h.side === 'Buyer' ? 'Plan a purchase' : 'Plan a sale'}
                  </Link>
                </div>
              </section>
            ))}
        </>
      )}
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
          <Intro tag="The Agency Real Estate" title="Meet Russ">
            <p>Ruslan Prisyazhnyuk · Southwest Missouri real estate agent</p>
          </Intro>
          <p>
            I started my first business at just 19 years old. In the years that followed, I grew a company
            that generated millions of dollars in revenue and developed a passion for real estate investing.
          </p>
          <p>
            I began purchasing residential and commercial properties, turning them into rentals and building a
            portfolio of my own. That experience taught me how to recognize opportunities, evaluate risk and
            understand what makes a property worth owning.
          </p>
          <p>
            Today, I help people across Southwest Missouri buy, sell and invest in real estate through The
            Agency Real Estate.
          </p>
          <p>
            When we walk through a property together, I’ll tell you what I like about it, what concerns me and
            what I’d want to know before putting my own money into it.
          </p>
          <p>
            <strong>And if I think you’re better off walking away, I’ll tell you that, too.</strong>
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
      <ClientVoices />
      <div className="discovery">
        <h3>Start with a plan</h3>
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
          Find answers about loans, offers and selling in Springfield, Nixa and Ozark.{' '}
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
            placeholder="Try “Nixa” or “down payment”"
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
          : 'No guides found. Try fewer words or choose another topic.'}{' '}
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
          {featured.map((a, i) => (
            <Link key={a.id} className="article" to={'/insights/' + a.id}>
              <div className="pic">
                <img src={a.image} alt="" loading={i === 0 ? 'eager' : 'lazy'} />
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
              ? 'Thinking of selling?'
              : category === 'Financing'
                ? 'What might you pay each month?'
                : 'Ready to plan your move?'}
          </h3>
          <Link
            className="lineLink"
            to={category === 'Selling' ? '/sell' : category === 'Financing' ? '/financing' : '/plan'}
          >
            {category === 'Selling'
              ? 'Sell with Russ'
              : category === 'Financing'
                ? 'Try the mortgage calculator'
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
  const {
    market: { pmms },
  } = useJourney()
  const { id } = useParams()
  const a = id === '250k-monthly-payment' ? paymentGuide(pmms) : articles.find((v) => v.id === id)
  if (!a) return <Missing />
  const town = citiesForGuides.find((city) => a.id === city.toLowerCase() + '-buyer-guide')
  const next = town
    ? ['/financing', 'Estimate a monthly payment']
    : a.category === 'Selling'
      ? a.id === 'buy-and-sell'
        ? ['/sell#proceeds', 'See what I’d keep']
        : ['/valuation', 'Plan my sale']
      : a.id === '250k-monthly-payment'
        ? ['/financing?example=250k&down=5', 'Try this in the calculator']
        : a.id === 'missouri-down-payment' || a.id === 'low-down-payment'
          ? ['/funding?goal=down-payment', 'Find down payment help']
          : a.category === 'Financing'
            ? ['/financing', 'Estimate a payment']
            : ['/plan', 'Build my buying plan']
  const related = (publishedGuides[a.id] ?? []).flatMap((slug) => articles.filter((item) => item.id === slug))
  return (
    <article className="wrap page reading">
      <nav aria-label="Breadcrumb">
        <Link className="lineLink" to="/insights">
          Buyer and seller guides
        </Link>
      </nav>
      <Intro tag={a.category + ' · ' + a.readTime} title={a.title}>
        <p>{a.excerpt}</p>
        <small>
          By{' '}
          <Link className="lineLink" to="/about">
            Russ Realty Group
          </Link>
        </small>
      </Intro>
      <img src={a.image} alt="" fetchPriority="high" />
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
          {town ? 'Ask Russ about ' + town : 'Ask Russ a question'}
        </Link>
        {town && (
          <Link className="lineLink" to="/insights#local-market">
            See local price trends
          </Link>
        )}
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
        The stone and timber house at dusk is an AI illustration.{' '}
        {licensed
          ? 'Listing photos come from the listing offices. The other images on this site are illustrative.'
          : 'The photos are examples and may show different homes.'}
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
