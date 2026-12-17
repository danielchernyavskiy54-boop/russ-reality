import { useJourney } from './Journey'
import { budget } from './buyer'
import { useInventory } from './Inventory'
import { useState } from 'react'
import { Link, useSearchParams, useLocation } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { money, type Home } from './data'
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
  plan,
  pct = 10,
}: {
  home?: Home
  initial?: number
  plan?: Loan
  pct?: number
}) {
  const { remember } = useJourney()
  const starting = plan ?? {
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
  return (
    <section id="payment" className="calc">
      {home && <h2>Monthly payment for {home.name}</h2>}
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
          </div>
          <details>
            <summary>
              Taxes, insurance, HOA & closing costs
              <ChevronDown />
            </summary>
            <div className="fields">{rows.map(([name, key]) => field(name, key))}</div>
          </details>
          <p className="muted">
            Example costs only. Your monthly estimate includes {money(m.mi)} for mortgage insurance. Check
            actual costs with a lender.
          </p>
          <div className="rateTools">
            <button className="lineLink" onClick={() => set(starting)}>
              Reset
            </button>
            <a className="lineLink" href="https://www.freddiemac.com/pmms" target="_blank" rel="noreferrer">
              Freddie Mac weekly rates
            </a>
          </div>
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
          <details>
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
          {compare ? 'Hide comparison' : 'Compare payments'}
        </button>
        <Link
          className="btn ink"
          to={'/contact?topic=Financing&from=calculator' + (home ? '&home=' + home.id : '')}
          onClick={() => remember(s)}
        >
          Ask Russ about financing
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
export function Programs() {
  const location = useLocation()
  return (
    <section className="programs">
      <h2>Loan options</h2>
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
    </section>
  )
}
export function Finance() {
  const [q] = useSearchParams()
  const { homes } = useInventory()
  const { buyer, step } = useJourney()
  const model = budget(buyer)
  const plan =
    q.get('from') === 'plan' && step === 8 && model.cap > 0 && buyer.mode !== 'Cash purchase'
      ? model.terms
      : undefined
  const h = homes.find((v) => v.id === q.get('home'))
  return (
    <div className="wrap page financePage">
      <Intro tag="Financing" title="Mortgage calculator">
        <Link to="/funding?goal=down-payment" className="lineLink">
          Find help with a down payment
        </Link>
      </Intro>
      <Calculator
        plan={plan}
        initial={q.get('example') === '250k' ? 250000 : undefined}
        key={q.toString() + '-' + (h?.price ?? '')}
        home={h}
        pct={[3, 5, 10, 15, 20].includes(Number(q.get('down'))) ? Number(q.get('down')) : 10}
      />
      <div className="actions">
        <Link to="/plan" className="lineLink">
          {step ? 'Return to my buying plan' : 'Build my buying plan'}
        </Link>
      </div>
      <Programs />
      <div className="programs">
        <h2>Common questions</h2>
        {[
          [
            'What’s the difference between interest rate and APR?',
            'The interest rate is the cost of borrowing before fees. APR also includes certain loan charges. Enter the interest rate in the calculator. Use APR to compare similar loans.',
            'payment-beyond-the-rate',
          ],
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
      </div>
    </div>
  )
}
