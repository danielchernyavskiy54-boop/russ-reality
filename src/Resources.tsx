import { Link } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { money } from './data'
import { useJourney } from './Journey'
import { formatDay as date } from './rates'

export function Market() {
  const { fhfa: f, census: c, cfpb, fed } = useJourney().market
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
            We compare this quarter with the same quarter last year. The chart uses sales and appraisals
            across the Springfield area. A higher index means higher home prices.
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
            <polyline points={points} fill="none" stroke="#866232" strokeWidth="2.6" strokeLinejoin="round" />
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
          The Census Bureau estimated a median value of <strong>{money(c.median)}</strong> for owner-occupied
          homes inside Springfield city limits in {c.period}. That’s the midpoint. Half the values were higher
          and half were lower. The margin of error was ±{money(c.margin)}. The survey includes homes that
          never sold. For a price today, compare recent sales nearby.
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
          Mortgage news
          <ChevronDown />
        </summary>
        <p>Federal Reserve decisions can affect borrowing costs. Your lender sets the rate it offers you.</p>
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
