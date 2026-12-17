import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Calculator as Calc, ChevronDown } from 'lucide-react'
import { homes, money, type Home } from './data'
import { estimate, defaults, type Loan } from './math'
import { programs } from './editorial'
import { Intro } from './ui'
const rows = [
  ['Annual property tax ($)', 'tax'],
  ['Annual home insurance ($)', 'insurance'],
  ['Monthly mortgage insurance ($)', 'mi'],
  ['Monthly HOA ($)', 'hoa'],
  ['Closing costs (% of price)', 'closing'],
] as const
export function Calculator({
  home,
  initial = defaults.price,
  pct = 10,
}: {
  home?: Home
  initial?: number
  pct?: number
}) {
  const starting = {
    ...defaults,
    price: home?.price ?? initial,
    percent: pct,
    hoa: home?.hoa ?? 0,
    mi: pct >= 20 ? 0 : defaults.mi,
  }
  const [s, set] = useState<Loan>(starting),
    [compare, show] = useState(false)
  const m = estimate(s)
  const update = (key: keyof Loan, value: number) => {
    const next = {
      ...s,
      [key]: Math.max(0, Math.min(value, ['rate', 'percent', 'closing'].includes(key) ? 100 : 100000000)),
    }
    if (key === 'percent' && next.percent >= 20 !== s.percent >= 20)
      next.mi = next.percent >= 20 ? 0 : defaults.mi
    set(next)
  }
  const field = (label: string, key: keyof Loan | 'down') => (
    <label key={key}>
      {label}
      <input
        type="number"
        min="0"
        inputMode="decimal"
        step="any"
        value={
          key === 'down' ? Math.round(m.down) : key === 'percent' ? +s.percent.toFixed(4) : s[key] || ''
        }
        placeholder="0"
        onChange={(e) => {
          const value = Number(e.target.value)
          if (key === 'down') update('percent', s.price ? (100 * value) / s.price : 0)
          else update(key, value)
        }}
      />
    </label>
  )
  const pieces = [
    ['Principal & interest', m.pi, '#dec189'],
    ['Property tax', s.tax / 12, '#9fbbb6'],
    ['Home insurance', s.insurance / 12, '#e4e0d4'],
    ['Mortgage insurance', m.mi, '#be8b68'],
    ['HOA', s.hoa, '#8f9cb6'],
  ] as const
  let pos = 0
  const pie = pieces
    .map(([, amount, color]) => {
      const start = pos
      pos += (100 * amount) / (m.monthly || 1)
      return color + ' ' + start + '% ' + pos + '%'
    })
    .join(',')
  const scenarios = [
    [3, 30],
    [10, 30],
    [20, 30],
    [20, 15],
  ].map(([percent, years]) => ({
    percent,
    years,
    ...estimate({ ...s, percent, years, mi: percent >= 20 ? 0 : s.percent >= 20 ? defaults.mi : s.mi }),
  }))
  const summary = { ...s, monthly: Math.round(m.monthly), cash: Math.round(m.cash) }
  return (
    <section id="payment" className="calc">
      <div className="eyebrow">
        <Calc size={17} /> Payment planner{home ? ' · ' + home.name : ''}
      </div>
      <h2>Estimate your mortgage</h2>
      <div className="calcGrid">
        <div>
          <div className="fields">
            {field('Home price ($)', 'price')}
            {field('Interest rate (%)', 'rate')}
            {field('Down payment ($)', 'down')}
            {field('Down payment (%)', 'percent')}
            <label>
              Fixed loan term
              <select value={s.years} onChange={(e) => update('years', Number(e.target.value))}>
                {[10, 15, 20, 25, 30].map((y) => (
                  <option key={y} value={y}>
                    {y} years
                  </option>
                ))}
              </select>
            </label>
            {field('Monthly HOA ($)', 'hoa')}
          </div>
          <details>
            <summary>
              Taxes, insurance & closing costs
              <ChevronDown />
            </summary>
            <div className="fields">
              {rows.filter(([, key]) => key !== 'hoa').map(([name, key]) => field(name, key))}
            </div>
          </details>
          <p className="muted">
            Illustration only. The rate and costs are editable examples. At 20% down, the model removes
            mortgage insurance. Below 20%, it starts at $110 a month. Confirm costs and eligibility with a
            lender.
          </p>
          <button className="lineLink" onClick={() => set(starting)}>
            Reset estimates
          </button>
        </div>
        <div className="breakdown night">
          <div className="payment">
            <div>
              <small>Estimated monthly cost</small>
              <h2 key={m.monthly}>{money(m.monthly)}</h2>
            </div>
            <div
              className="pie"
              aria-hidden="true"
              style={{ background: m.monthly ? 'conic-gradient(' + pie + ')' : '#444' }}
            />
          </div>
          <dl>
            {pieces.map(([name, val, color]) => (
              <div key={name}>
                <dt>
                  <i style={{ background: color }} />
                  {name}
                </dt>
                <dd>{money(val)}</dd>
              </div>
            ))}
          </dl>
          <details open>
            <summary>
              Loan & upfront costs
              <ChevronDown />
            </summary>
            <dl>
              {Object.entries({
                'Loan amount': m.loan,
                'Down payment': m.down,
                'Estimated closing costs': m.closing,
                'Estimated upfront cash': m.cash,
                'Interest over term': m.interest,
              }).map(([n, v]) => (
                <div key={n}>
                  <dt>{n}</dt>
                  <dd>{money(v)}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      </div>
      <div className="actions">
        <button className="btn outline" aria-expanded={compare} onClick={() => show(!compare)}>
          {compare ? 'Hide comparison' : 'Compare scenarios'}
        </button>
        <Link
          className="btn ink"
          to={'/contact?topic=Financing' + (home ? '&home=' + home.id : '')}
          state={{
            summary: {
              Price: money(s.price),
              'Down payment': money(m.down),
              Term: summary.years + ' years at ' + s.rate + '%',
              'Monthly estimate': money(summary.monthly),
              'Upfront cash': money(summary.cash),
            },
          }}
        >
          Explore financing with Russ
        </Link>
      </div>
      {compare && (
        <div className="comparison">
          <p>
            Fixed rate of {s.rate}%. Each example includes your tax, home insurance, HOA and closing costs.
            Monthly mortgage insurance below 20% is {money(s.percent >= 20 ? defaults.mi : s.mi)}.
          </p>
          <div tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Down / term</th>
                  <th>Monthly</th>
                  <th>Upfront</th>
                  <th>Loan</th>
                  <th>Interest</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.map((v) => (
                  <tr key={v.percent + '-' + v.years}>
                    <th>
                      <button
                        className="lineLink"
                        onClick={() => {
                          set({ ...s, years: v.years, percent: v.percent, mi: v.mi })
                          document.getElementById('payment')?.scrollIntoView()
                        }}
                      >
                        {v.percent}% / {v.years} yrs
                      </button>
                    </th>
                    <td>{money(v.monthly)}</td>
                    <td>{money(v.cash)}</td>
                    <td>{money(v.loan)}</td>
                    <td>{money(v.interest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>Choose a down payment and term to load that scenario.</small>
        </div>
      )}
    </section>
  )
}
export function Programs({ home }: { home?: Home }) {
  return (
    <section className="programs">
      <div className="eyebrow">Buyer resources</div>
      <h2>Explore loan programs</h2>
      <p>
        Open two or more options to compare them. Russ can help you bring your questions to a qualified
        lender.
      </p>
      {programs.map((p) => (
        <details key={p.id} id={p.id} open={location.hash === '#' + p.id || undefined}>
          <summary>
            {p.title}
            <ChevronDown />
          </summary>
          <p>
            {p.summary} {p.goodToKnow}
          </p>
          <a className="lineLink" href={p.source} target="_blank" rel="noreferrer">
            {p.sourceLabel}
          </a>
        </details>
      ))}
      <div className="actions">
        <Link className="btn ink" to="/plan">
          Find my buying options
        </Link>
        <Link className="lineLink" to={'/contact?topic=Financing' + (home ? '&home=' + home.id : '')}>
          Talk to Russ
        </Link>
      </div>
    </section>
  )
}
export function Finance() {
  const [q] = useSearchParams()
  const h = homes.find((v) => v.id === q.get('home'))
  return (
    <div className="wrap page">
      <Intro tag="Financing" title="Plan your purchase">
        <p>
          Start with a monthly payment, then compare the cash you’d need at closing. All figures are
          examples.
        </p>
      </Intro>
      <Calculator
        home={h}
        pct={[3, 5, 10, 15, 20].includes(Number(q.get('down'))) ? Number(q.get('down')) : 10}
      />
      <Programs home={h} />
      <div className="programs">
        <h2>First home questions</h2>
        {[
          [
            'What should I budget for beyond the down payment?',
            'Include lender fees, prepaid insurance, taxes and other closing expenses. Keep room for moving and immediate repairs.',
            'first-home-cash-costs',
          ],
          [
            'How do I compare lenders?',
            'Ask for Loan Estimates on the same day using the same loan amount and term. Compare cash to close, rates, points and fees.',
            'compare-financing',
          ],
          [
            'Will my payment change?',
            'A fixed rate keeps scheduled principal and interest steady. Taxes and insurance can still change.',
            'payment-beyond-the-rate',
          ],
        ].map(([title, copy, id]) => (
          <details key={id}>
            <summary>
              {title}
              <ChevronDown />
            </summary>
            <p>{copy}</p>
            <Link className="lineLink" to={'/insights/' + id}>
              Read the guide
            </Link>
          </details>
        ))}
        <p>
          <a className="lineLink" href="https://www.freddiemac.com/pmms" target="_blank" rel="noreferrer">
            See weekly mortgage rate trends from Freddie Mac
          </a>
        </p>
      </div>
    </div>
  )
}
