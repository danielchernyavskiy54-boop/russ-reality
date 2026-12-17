import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { money } from './data'
import { useJourney } from './Journey'
import { budget, kinds } from './buyer'
import snapshot from './market.json'

const date = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
function useSnapshot() {
  const [data, set] = useState(snapshot)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/market.json', { signal: controller.signal, cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : null))
      .then((v) => {
        if (v?.fhfa?.points?.length === 5 && v?.hud?.offices?.length && v.census && v.cfpb && v.fed) set(v)
      })
      .catch(() => {
        /* The initial dated snapshot remains usable offline. */
      })
    return () => controller.abort()
  }, [])
  return data
}
export function Market() {
  const { fhfa: f, census: c, cfpb, fed } = useSnapshot()
  const period = 'Q' + f.quarter + ' ' + f.year
  const max = Math.max(...f.points),
    min = Math.min(...f.points)
  const points = f.points
    .map((n, i) => [10 + 110 * i, 110 - (90 * (n - min)) / (max - min || 1)].join(','))
    .join(' ')
  return (
    <section className="localData">
      <div className="trend">
        <div>
          <div className="eyebrow">Springfield metro · {period}</div>
          <h2>
            Home prices{' '}
            {f.annual === 0
              ? 'held steady'
              : f.annual > 0
                ? 'rose ' + f.annual + '%'
                : 'fell ' + Math.abs(f.annual) + '%'}
          </h2>
          <p>
            Compared with the same quarter last year. The index combines sales and appraisals across the
            metro area.
          </p>
          <Link to="/financing" className="lineLink">
            Estimate a monthly payment
          </Link>
        </div>
        <figure>
          <figcaption>FHFA House Price Index</figcaption>
          <svg
            viewBox="0 0 460 132"
            role="img"
            aria-label={'Quarterly index values, oldest to newest: ' + f.points.join(', ')}
          >
            <path d="M10 20H450M10 65H450M10 110H450" fill="none" stroke="#d7d8cc" />
            <polyline
              points={points}
              fill="none"
              stroke="#866232"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            {points.split(' ').map((xy, i) => (
              <circle key={i} cx={xy.split(',')[0]} cy={xy.split(',')[1]} r="4.6" fill="#866232" />
            ))}
          </svg>
          <div>
            <small>
              Q{f.quarter} {f.year - 1} · {f.points[0]}
            </small>
            <small>
              {period} · {f.points.at(-1)}
            </small>
          </div>
          <small>
            <a href="https://www.fhfa.gov/data/house-price-index" target="_blank" rel="noreferrer">
              FHFA, all transactions
            </a>{' '}
            · Checked {date(f.checked)}
          </small>
        </figure>
      </div>
      <details>
        <summary>
          What’s the median home value in Springfield?
          <ChevronDown />
        </summary>
        <p>
          The Census Bureau estimates a median value of <strong>{money(c.median)}</strong> for
          owner-occupied homes within Springfield city limits in {c.period} (±{money(c.margin)}). This
          historical estimate includes homes that never went on the market. For a specific home, compare
          recent nearby sales.
        </p>
        <small>
          <a
            href="https://data.census.gov/table/ACSDT5Y2024.B25077?g=160XX00US2970000"
            target="_blank"
            rel="noreferrer"
          >
            U.S. Census Bureau · ACS B25077
          </a>{' '}
          · Checked {date(c.checked)}
        </small>
      </details>
      <details>
        <summary>
          Mortgage and policy news
          <ChevronDown />
        </summary>
        <p>
          Federal Reserve decisions can influence borrowing costs. Your lender sets the rate on a mortgage
          offer.
        </p>
        {[cfpb, fed]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((item) => (
            <a key={item.url} className="newsItem" href={item.url} target="_blank" rel="noreferrer">
              <small>
                {item === fed ? 'Federal Reserve' : 'Consumer Financial Protection Bureau'} ·{' '}
                {date(item.date)}
              </small>
              {item.title}
            </a>
          ))}
      </details>
    </section>
  )
}

export const needs = [
  ['down-payment', 'I need help with the down payment'],
  ['monthly', 'I want a lower monthly payment'],
  ['first-home', 'I’m buying my first home'],
]
export function Funding() {
  const [params, set] = useSearchParams()
  const selected = needs.find(([id]) => id === params.get('goal'))?.[0]
  const { hud } = useSnapshot()
  const { active } = useJourney()
  const model =
    active && active.mode !== 'Cash purchase' && active.kind !== kinds[4] ? budget(active) : null
  const change = (id: string) => {
    const next = new URLSearchParams(params)
    if (selected === id) next.delete('goal')
    else next.set('goal', id)
    set(next, { replace: true })
  }
  return (
    <div className="wrap page funding">
      <div className="goalIntro">
        <div className="eyebrow">Missouri home financing</div>
        <h1>What would help you buy?</h1>
      </div>
      <div className="needList">
        {needs.map(([id, label]) => (
          <section key={id}>
            <button aria-expanded={selected === id} aria-controls={'goal-' + id} onClick={() => change(id)}>
              {label}
              <ChevronDown size={20} />
            </button>
            <div hidden={selected !== id} id={'goal-' + id}>
              {id === 'down-payment' ? (
                <>
                  {model && model.goal && model.shortfall >= 1 && (
                    <div className="fundGoal">
                      <b>From your buying plan</b>
                      <p>
                        At {money(model.target)}, you’re about {money(model.shortfall)} short{' '}
                        {model.downOnly
                          ? 'on the down payment, with closing costs still to cover'
                          : 'of estimated upfront costs'}
                        . Your plan hasn’t counted any assistance.
                      </p>
                      <Link className="lineLink" to="/plan">
                        Adjust my estimate
                      </Link>
                    </div>
                  )}
                  <p>
                    First Place and Next Step may help with your down payment and closing costs. A
                    participating lender can check eligibility.
                  </p>
                  <p>
                    <a
                      href="https://mhdc.com/services/homebuyer-programs/first-place/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      First Place
                    </a>{' '}
                    is a starting point for first-time buyers and qualifying veterans.
                  </p>
                  <p>
                    <a
                      href="https://mhdc.com/services/homebuyer-programs/next-step/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Next Step
                    </a>{' '}
                    also serves repeat buyers and may be an option if your income exceeds First Place
                    limits.
                  </p>
                  <p>
                    Ask what you’d owe if you sold or refinanced early. The calculator example is separate
                    from both programs.
                  </p>
                  <Link className="btn ink" to="/financing?down=3">
                    Try a 3% down example
                  </Link>
                </>
              ) : id === 'monthly' ? (
                <>
                  <p>
                    Try the same price with two down payments. Compare the full monthly cost, including
                    taxes and insurance, with the cash you’d have left after closing.
                  </p>
                  <Link className="btn ink" to="/financing">
                    Compare payments
                  </Link>
                </>
              ) : (
                <>
                  <p>
                    Budget for more than the down payment. Ask a lender about closing costs and leave room
                    for moving, repairs and a cash reserve.
                  </p>
                  <Link className="btn ink" to="/insights/first-home-cash-costs">
                    See which costs to plan for
                  </Link>
                </>
              )}
            </div>
          </section>
        ))}
      </div>
      <div className="actions">
        <Link to="/plan" className="btn ink">
          My buying plan
        </Link>
        <Link to="/insights/missouri-down-payment" className="lineLink">
          How Missouri assistance works
        </Link>
      </div>
      <details className="counselor">
        <summary>
          Find a housing counselor in Springfield
          <ChevronDown size={18} />
        </summary>
        <p>
          A housing counselor can walk you through a budget and help you prepare questions for a lender.
        </p>
        {hud.offices.map((o) => (
          <p key={o.phone}>
            {o.name}
            <br />
            <a href={'tel:+1' + o.phone.replaceAll('-', '')}>{o.phone}</a>
          </p>
        ))}
        <small>
          <a href="https://www.hud.gov/housing-counseling" target="_blank" rel="noreferrer">
            HUD housing counseling directory
          </a>{' '}
          · Checked {date(hud.checked)}
        </small>
      </details>
      <Link className="lineLink" to={'/contact?topic=Financing' + (selected ? '&need=' + selected : '')}>
        Ask Russ about financing
      </Link>
    </div>
  )
}
