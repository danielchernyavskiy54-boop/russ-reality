import { useJourney } from './Journey'
import { budget, termsFor, newBuyer } from './buyer'
import { useInventory } from './Inventory'
import { useState } from 'react'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ArrowRight, RotateCcw } from 'lucide-react'
import { money, type Home } from './data'
import { estimate, defaults, amountAt, asPercent, exampleLoan, type Loan } from './math'
import { programs } from './editorial'
import { Intro } from './ui'
import { Costs, PaymentLines, Term, Dollars, Numeric, DownChoices } from './CostTools'

export function Calculator({
  home,
  example,
  explicitDown,
}: {
  home?: Home
  example?: boolean
  explicitDown?: number
}) {
  const { active, step, buyer, update, go, remember, drafts, edit } = useJourney()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const fromPlan = new URLSearchParams(search).get('from') === 'plan'
  const model = active ? budget(active) : undefined
  const origin = example
    ? exampleLoan()
    : home
      ? termsFor(active ?? newBuyer(), home.price, home.hoa)
      : model
        ? model.cap > 0
          ? model.terms
          : (model.goalTerms ?? termsFor(buyer, buyer.terms.price))
        : exampleLoan()
  const start = explicitDown === undefined ? origin : amountAt(origin, origin.price, explicitDown)
  const scope = [
    home?.id ?? (example ? 'article' : fromPlan ? 'from-plan' : 'calculator'),
    home?.price,
    explicitDown,
    active ? 'plan' : 'standard',
  ].join('-')
  const draft = drafts[scope]
  const { terms: s, lockedDown } = draft ?? { terms: start, lockedDown: null }
  const [compare, show] = useState(false)
  const m = estimate(s)
  const change = (terms: Loan, locked: number | null = lockedDown) =>
    edit((old) => ({ ...old, [scope]: { terms, lockedDown: locked } }))
  function reset() {
    edit((old) => {
      const next = { ...old }
      delete next[scope]
      return next
    })
    show(false)
  }
  const valid = s.price > 0 && (lockedDown === null || lockedDown <= s.price)
  const priceChanged = !!active && (s.price !== origin.price || (!!home && s.price !== model?.terms.price))
  const pct = (percent: number) => change(amountAt(s, s.price, percent), null)
  const cash = s.percent === 100
  function apply(usePrice = false) {
    const modeChange = cash !== (buyer.mode === 'Cash purchase')
    const preserve = !!active && !modeChange
    update({
      ...buyer,
      terms: {
        ...s,
        hoa: home && preserve && !usePrice ? buyer.terms.hoa : s.hoa,
        percent: cash ? defaults.percent : s.percent,
        mi: s.mi,
      },
      city: buyer.city || home?.city || '',
      mode: preserve && !usePrice ? buyer.mode : cash ? 'Cash purchase' : 'Purchase price',
      limit: preserve && !usePrice ? buyer.limit : String(Math.floor(s.price)),
      ...(modeChange
        ? {
            ...(buyer.fundsUse === 'down' ? { funds: '', unknownFunds: false } : {}),
            fundsUse: 'total',
            help: false,
            stage: '',
          }
        : {}),
    })
    go(preserve ? 8 : modeChange && active ? 4 : 1)
    navigate('/plan')
  }
  const scenarios = [
    [3, 30],
    [5, 30],
    [10, 30],
    [20, 30],
    [20, 15],
  ].map(([percent, years]) => {
    const terms = { ...amountAt(s, s.price, percent), years }
    return { terms, ...estimate(terms) }
  })
  return (
    <section id="payment" className="calc">
      {home && <h2>What would {home.name} cost?</h2>}
      <div className="calcContext">
        <span>
          {draft
            ? home
              ? 'Exploring changes to this example'
              : 'Exploring changes'
            : example
              ? 'From the $250,000 guide'
              : active && explicitDown === undefined
                ? 'Using your buying plan'
                : explicitDown !== undefined
                  ? explicitDown + '% down example'
                  : 'Illustrative fixed-rate example'}
        </span>
        <button className="lineLink" onClick={reset}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className="calcGrid">
        {valid && (
          <a className="mobilePayment" href="#breakdown">
            <span>
              <small>Est. monthly</small>
              <b>{money(m.monthly)}</b>
            </span>
            <span>
              <small>Upfront</small>
              <b>{money(m.cash)}</b>
            </span>
            <ChevronDown size={19} />
          </a>
        )}
        <div className="loanFields">
          <div className="fields">
            <Dollars
              label="Home price ($)"
              value={s.price ? String(s.price) : ''}
              onChange={(v) =>
                change(amountAt(s, +v, lockedDown === null ? s.percent : asPercent(lockedDown, +v)))
              }
            />
            <Numeric label="Interest rate (%)" value={s.rate} onChange={(rate) => change({ ...s, rate })} />
            <Dollars
              label="Down payment ($)"
              value={String(lockedDown ?? Math.round(m.down))}
              onChange={(v) => change(amountAt(s, s.price, asPercent(+v, s.price)), +v)}
            />
            <Numeric label="Down payment (%)" value={s.percent} onChange={pct} />
          </div>
          <DownChoices loan={s} change={(v) => change(v, null)} />
          {s.price <= 0 ? (
            <p role="alert">Enter a home price to get an estimate.</p>
          ) : !valid ? (
            <p role="alert">
              The down payment is higher than the price. Enter a lower amount or change the price.
            </p>
          ) : (
            <p className="fine">
              {cash
                ? 'Cash purchase. No mortgage payment.'
                : lockedDown !== null
                  ? 'Your down payment stays at ' + money(lockedDown) + ' as you change the price.'
                  : 'Your down payment stays at ' + +s.percent.toFixed(3) + '% as you change the price.'}
            </p>
          )}
          {!cash && <Term loan={s} change={(v) => change(v)} />}
          <Costs loan={s} change={(v) => change(v)} cash={cash} />
        </div>
        <div className="breakdown night" id="breakdown">
          {valid ? (
            <>
              <div className="payment" aria-atomic="true" aria-live="polite">
                <div>
                  <small>{cash ? 'Monthly ownership costs' : 'Estimated monthly cost'}</small>
                  <h2>{money(m.monthly)}</h2>
                </div>
                <div>
                  <small>Upfront cash</small>
                  <strong>{money(m.cash)}</strong>
                </div>
              </div>
              <PaymentLines loan={s} />
              <details>
                <summary>
                  {cash ? 'Upfront costs' : 'Loan & upfront costs'}
                  <ChevronDown size={18} />
                </summary>
                <dl>
                  <div>
                    <dt>{cash ? 'Purchase price' : 'Down payment'}</dt>
                    <dd>{money(m.down)}</dd>
                  </div>
                  <div>
                    <dt>Closing costs ({s.closing}%)</dt>
                    <dd>{money(m.closing)}</dd>
                  </div>
                  <div>
                    <dt>Estimated upfront cash</dt>
                    <dd>{money(m.cash)}</dd>
                  </div>
                  {!cash && (
                    <>
                      <div>
                        <dt>Loan amount</dt>
                        <dd>{money(m.loan)}</dd>
                      </div>
                      <div>
                        <dt>Interest over {s.years} years</dt>
                        <dd>{money(m.interest)}</dd>
                      </div>
                    </>
                  )}
                </dl>
              </details>
              <p className="fine">
                Before deposits or credits. Rates and costs are examples. Confirm them with a lender.
              </p>
            </>
          ) : (
            <h3>Check your price and down payment.</h3>
          )}
        </div>
      </div>
      {valid && (
        <>
          <div className="actions">
            <button className="btn outline" aria-expanded={compare} onClick={() => show(!compare)}>
              {compare ? 'Hide comparison' : 'Compare payments'}
            </button>
            {!active || draft || example || explicitDown !== undefined ? (
              <button className="btn ink" onClick={() => apply()}>
                {active
                  ? 'Use these terms in my plan'
                  : step
                    ? 'Continue my plan with this price'
                    : 'Build a plan at this price'}
                <ArrowRight size={17} />
              </button>
            ) : (
              <Link to="/plan" className="btn ink">
                Return to my plan
              </Link>
            )}
            <Link
              className="lineLink"
              to={'/contact?topic=Financing&from=calculator' + (home ? '&home=' + home.id : '')}
              onClick={() => remember({ loan: s, backTo: pathname + search + '#payment' })}
            >
              Ask Russ about financing
            </Link>
          </div>
          {active && (draft || example || explicitDown !== undefined || priceChanged) && (
            <small>
              {cash !== (buyer.mode === 'Cash purchase') ? (
                'Switching payment methods means reviewing your cash and financing choices.'
              ) : (
                <>
                  {(draft || example || explicitDown !== undefined) &&
                    'Applying the terms keeps your original budget limits. '}
                  {home && 'Each home keeps its listed price and HOA dues in search results.'}
                </>
              )}
              {priceChanged && cash === (buyer.mode === 'Cash purchase') && (
                <>
                  {' '}
                  <button className="lineLink" onClick={() => apply(true)}>
                    Use {money(s.price)} as my price limit instead
                  </button>
                </>
              )}
            </small>
          )}
          {lockedDown !== null && valid && !cash && (
            <small>
              In the plan, this amount becomes {+s.percent.toFixed(3)}% down. That percentage applies to
              each home’s price.
            </small>
          )}
          {compare && (
            <div className="scenarioList">
              <h3>Same price, different down payments</h3>
              <p className="fine">
                {money(s.price)} price at {s.rate}% interest. Choose a row to try it.
              </p>
              <div className="scenarioHead">
                <span>Down / term</span>
                <span>Monthly</span>
                <span>Upfront</span>
              </div>
              {scenarios.map((v) => (
                <button
                  key={v.terms.percent + '-' + v.terms.years}
                  aria-pressed={s.percent === v.terms.percent && s.years === v.terms.years}
                  onClick={() => change(v.terms, null)}
                >
                  <span>
                    {v.terms.percent}% / {v.terms.years} yrs
                  </span>
                  <span>{money(v.monthly)}</span>
                  <span>{money(v.cash)}</span>
                </button>
              ))}
              <small>
                Each estimate includes the same taxes, home insurance and HOA dues. Closing costs use{' '}
                {s.closing}% of the price. Mortgage insurance in these examples is {money(s.mi)} per month
                below 20% down.
              </small>
            </div>
          )}
        </>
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

  const h = homes.find((v) => v.id === q.get('home'))
  const down = Number(q.get('down'))
  return (
    <div className="wrap page financePage">
      <Intro tag="Financing" title="Mortgage calculator">
        <p>Compare what you’ll pay each month with what you’ll need at closing.</p>
      </Intro>
      <Calculator
        key={q.toString() + '-' + (h?.price ?? '')}
        home={h}
        example={q.get('example') === '250k'}
        explicitDown={[3, 5, 10, 15, 20].includes(down) ? down : undefined}
      />
      <div className="fundingCall">
        <Link to="/funding?goal=down-payment" className="lineLink">
          Find help with a down payment
        </Link>
        <Link to="/insights/payment-beyond-the-rate" className="lineLink">
          How payments work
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
