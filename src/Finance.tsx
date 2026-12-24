import { calculatorKey, useJourney } from './Journey'
import { budget, kinds, termsFor } from './buyer'
import { Assistance } from './Assistance'
import { formatDay, withRate } from './rates'
import { RateNote, PaymentSources } from './CostSources'
import { licensed } from './staging'
import { useInventory } from './Inventory'
import { useState } from 'react'
import { Link, useSearchParams, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, ArrowRight, Pencil, RotateCcw } from 'lucide-react'
import { money, type Home } from './data'
import { estimate, defaults, assumptions, upfrontBreakdown } from './math'
import type { PlanLoan } from './planCosts'
import { PaymentEditor } from './PaymentEditor'
import { calculatorTerms, paymentNames, type PaymentField } from './paymentEdit'
import { pathFor } from './funding'
import { articles } from './editorial'
import { Costs, PaymentLines, Term, Dollars, Numeric, DownChoices } from './CostTools'

export function Calculator({
  home,
  example,
  explicitDown,
  office = false,
  standalone = false,
}: {
  standalone?: boolean
  office?: boolean
  home?: Pick<Home, 'price' | 'id' | 'name' | 'city' | 'hoa'>
  example?: boolean
  explicitDown?: number
}) {
  const {
    active,
    step,
    buyer,
    update,
    go,
    remember,
    saveAid,
    drafts,
    edit,
    standard,
    market: { pmms },
  } = useJourney()
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const source = new URLSearchParams(search).get('from')
  const fromPlan = source === 'plan'
  const model = active ? budget(active) : undefined
  const target = standalone && source === 'target' ? model?.goalTerms : null
  const origin = example
    ? standard.terms
    : home
      ? termsFor(active ?? standard, home.price, home.hoa)
      : model
        ? (target ?? (model.cap > 0 ? model.terms : (model.goalTerms ?? termsFor(buyer, buyer.terms.price))))
        : standard.terms
  const plan = !example && active ? active.terms : undefined
  const start = calculatorTerms({
    ...plan,
    ...origin,
    fixedDown: explicitDown === undefined && active?.mode !== 'Cash purchase' ? plan?.fixedDown : undefined,
    percent: explicitDown ?? origin.percent,
  })
  const scope = calculatorKey(
    home?.id ??
      (example
        ? 'article'
        : fromPlan
          ? 'from-plan'
          : target
            ? 'target'
            : source === 'investment'
              ? 'investment'
              : 'calculator'),
    !!active,
    home?.price,
    explicitDown,
  )
  const draft = drafts[scope]
  const s = withRate(draft?.terms ?? start, pmms)
  const lockedDown = s.fixedDown ?? null
  const [editing, setEditing] = useState<PaymentField | null>(null)
  const [compare, show] = useState(false)
  const m = estimate(s)
  const upfront = upfrontBreakdown(m)
  const change = (terms: PlanLoan) => edit((old) => ({ ...old, [scope]: { terms: calculatorTerms(terms) } }))
  function editAmount(field: PaymentField, value: number) {
    return (
      <button
        className="editAmount"
        type="button"
        aria-label={'Edit ' + paymentNames[field].toLowerCase() + ', ' + money(value)}
        onClick={() => setEditing(field)}
      >
        {money(value)} <Pencil size={14} aria-hidden="true" />
      </button>
    )
  }
  function reset() {
    saveAid((previous) => (previous?.scope === scope ? null : previous))
    remember((previous) => (previous?.scope === scope ? null : previous))
    edit((old) => {
      const next = { ...old }
      delete next[scope]
      return next
    })
    show(false)
  }
  const valid = s.price > 0 && (lockedDown === null || lockedDown <= s.price)
  const priceChanged = !!active && (s.price !== origin.price || (!!home && s.price !== model?.terms.price))
  const pct = (percent: number) => change({ ...s, percent, fixedDown: undefined })
  const cash = s.percent === 100
  const investment = active?.kind === kinds[4] || source === 'investment'
  function apply(usePrice = false) {
    const modeChange = cash !== (buyer.mode === 'Cash purchase')
    const preserve = !!active && !modeChange
    update({
      ...buyer,
      terms: {
        ...s,
        hoa: home && preserve && !usePrice ? buyer.terms.hoa : s.hoa,
        percent: cash ? defaults.percent : s.percent,
        fixedDown: cash ? undefined : s.fixedDown,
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
  const scenarios = (
    investment
      ? [
          [15, 30],
          [20, 30],
          [25, 30],
          [30, 30],
          [20, 15],
        ]
      : [
          [3, 30],
          [5, 30],
          [10, 30],
          [20, 30],
          [20, 15],
        ]
  ).map(([percent, years]) => {
    const terms = withRate(calculatorTerms({ ...s, percent, years, fixedDown: undefined }), pmms)
    return { terms, ...estimate(terms) }
  })
  return (
    <section id="payment" className="calc">
      {home && !standalone && <h2>What would {home.name} cost?</h2>}
      <div className="calcContext">
        {standalone ? (
          <h1>Mortgage calculator</h1>
        ) : (
          <span>
            {draft
              ? home
                ? 'Your changes to this home'
                : 'Your changes'
              : active
                ? 'Using your buying plan'
                : 'Fixed-rate example'}
          </span>
        )}
        <button className="lineLink" onClick={reset}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      {home && standalone && <h2>What would {home.name} cost?</h2>}
      <div className="calcGrid">
        {valid && (
          <div className="mobilePayment">
            <button
              type="button"
              onClick={() => setEditing('monthly')}
              aria-label={'Edit monthly budget, ' + money(m.monthly)}
            >
              <small>Est. per month</small>
              <b>{money(m.monthly)}</b>
            </button>
            <button
              type="button"
              onClick={() => setEditing('cash')}
              aria-label={'Edit upfront cash, ' + money(m.cash)}
            >
              <small>Cash upfront</small>
              <b>{money(m.cash)}</b>
            </button>
            <a href="#breakdown" aria-label="See what’s included">
              <ChevronDown size={19} />
            </a>
          </div>
        )}
        <div className="loanFields">
          <div className={cash ? 'fields cashFields' : 'fields'}>
            <Dollars
              label="Home price ($)"
              value={s.price ? String(s.price) : ''}
              onChange={(v) => change({ ...s, price: +v })}
            />
            {!cash && (
              <Numeric
                label="Interest rate (%)"
                value={s.rate}
                onChange={(rate) => change({ ...s, rate, customRate: true })}
              />
            )}
            <Dollars
              label="Down payment ($)"
              value={String(lockedDown ?? m.down)}
              decimal
              onChange={(v) => change({ ...s, fixedDown: +v })}
            />
            <Numeric label="Down payment (%)" value={s.percent} onChange={pct} />
          </div>
          <DownChoices loan={s} invest={investment} change={change} />
          {valid && !cash && !investment && active?.mode !== 'Cash purchase' && (
            <Assistance scope={scope} loan={s} office={office} />
          )}
          {s.price <= 0 ? (
            <p role="alert">Enter the home price to see your costs.</p>
          ) : !valid ? (
            <p role="alert">Your down payment is more than the home price. Lower it or check the price.</p>
          ) : (
            <p className="fine">
              {cash
                ? 'No mortgage payment. Monthly costs still include taxes, insurance and any HOA dues.'
                : lockedDown !== null
                  ? 'Your down payment stays at ' +
                    money(lockedDown) +
                    ' if the price changes. Enter a percentage to let it adjust.'
                  : 'At ' +
                    +s.percent.toFixed(3) +
                    '% down, the amount changes with the price. Enter dollars to keep it fixed.'}
            </p>
          )}
          {!cash && <Term loan={s} change={(v) => change(v)} />}
          {!cash && <RateNote loan={s} change={change} />}
          <Costs loan={s} change={(v) => change(v)} cash={cash} />
        </div>
        <div className="breakdown night" id="breakdown">
          {valid ? (
            <>
              <div className="payment" aria-atomic="true" aria-live="polite">
                <div>
                  <small>{cash ? 'Monthly costs' : 'Monthly estimate'}</small>
                  <h2>{editAmount('monthly', m.monthly)}</h2>
                </div>
                <div>
                  <small>Cash upfront</small>
                  <strong>{editAmount('cash', m.cash)}</strong>
                </div>
              </div>
              <PaymentLines loan={s} editAmount={editAmount} />
              <PaymentSources loan={s} />
              <details>
                <summary>
                  {cash ? 'What you pay upfront' : 'Loan & upfront costs'}
                  <ChevronDown size={18} />
                </summary>
                <dl>
                  <div>
                    <dt>{cash ? 'Purchase price' : 'Down payment'}</dt>
                    <dd>{editAmount(cash ? 'price' : 'down', upfront.down)}</dd>
                  </div>
                  <div>
                    <dt>
                      Closing costs {s.fixedClosing === undefined && '(' + +s.closing.toFixed(4) + '%)'}
                    </dt>
                    <dd>{editAmount('closing', upfront.closing)}</dd>
                  </div>
                  <div>
                    <dt>Total cash upfront</dt>
                    <dd>{editAmount('cash', m.cash)}</dd>
                  </div>
                  {!cash && (
                    <>
                      <div>
                        <dt>Amount you borrow</dt>
                        <dd>{editAmount('loan', upfront.loan)}</dd>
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
                Your upfront total includes closing costs. Deposits and credits can reduce what’s due.{' '}
                {cash
                  ? 'Check the balance with your closing company.'
                  : 'Your lender can confirm the final amount.'}
              </p>
            </>
          ) : (
            <h3>Check your price and down payment.</h3>
          )}
        </div>
      </div>
      {valid && editing && (
        <PaymentEditor
          loan={s}
          field={editing}
          close={() => setEditing(null)}
          apply={(terms) => {
            change(terms)
            setEditing(null)
          }}
        />
      )}
      {valid && (
        <>
          <div className="actions">
            <button className="btn outline" aria-expanded={compare} onClick={() => show(!compare)}>
              {compare ? 'Hide comparison' : 'Compare loans'}
            </button>
            {!office && (
              <>
                {!active || draft || example || explicitDown !== undefined ? (
                  <button className="btn ink" onClick={() => apply()}>
                    {active
                      ? 'Use these terms in my plan'
                      : step
                        ? 'Continue my plan with this price'
                        : 'Start my buying plan'}
                    <ArrowRight size={17} />
                  </button>
                ) : (
                  <Link to="/plan" className="btn ink">
                    Return to my plan
                  </Link>
                )}
                <Link
                  className="lineLink"
                  to={
                    '/contact?topic=Financing&from=calculator' + (home && !licensed ? '&home=' + home.id : '')
                  }
                  onClick={() => remember({ loan: s, backTo: pathname + search + '#payment' })}
                >
                  Ask Russ about financing
                </Link>
              </>
            )}
          </div>
          {!office && active && (draft || example || explicitDown !== undefined || priceChanged) && (
            <small>
              {cash !== (buyer.mode === 'Cash purchase') ? (
                'If you switch how you’ll pay, we’ll ask you to review your savings and loan choices.'
              ) : (
                <>
                  {(draft || example || explicitDown !== undefined) && 'Your budget limits stay the same. '}
                  {home &&
                    (licensed
                      ? 'Check the actual taxes, insurance and dues for this home.'
                      : 'Search results use each home’s own price and HOA dues.')}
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
          {!office && lockedDown !== null && valid && !cash && (
            <small>Your plan uses a {money(lockedDown)} down payment for each home.</small>
          )}
          {compare && (
            <div className="scenarioList">
              <h3>Compare loan options</h3>
              <p className="fine">
                Home price {money(s.price)}.{' '}
                {s.customRate
                  ? 'We used your rate for every option.'
                  : 'Freddie Mac U.S. averages from ' + formatDay(pmms.date) + '.'}{' '}
                Select a row to update the calculator.
              </p>
              <div className="scenarioHead">
                <span>Loan option</span>
                <span>Monthly</span>
                <span>Upfront</span>
              </div>
              {scenarios.map((v) => (
                <button
                  key={v.terms.percent + '-' + v.terms.years}
                  aria-pressed={s.percent === v.terms.percent && s.years === v.terms.years}
                  onClick={() => change(v.terms)}
                >
                  <span>
                    {v.terms.percent}% down
                    <span className="scenarioTerm">
                      {v.terms.years} yr · {v.terms.rate}%
                    </span>
                  </span>
                  <span>{money(v.monthly)}</span>
                  <span>{money(v.cash)}</span>
                </button>
              ))}
              <small>
                Taxes, home insurance and HOA dues stay the same. Closing costs are{' '}
                {s.fixedClosing === undefined
                  ? +s.closing.toFixed(4) + '% of the price'
                  : money(s.fixedClosing)}
                . Below 20% down, mortgage insurance uses{' '}
                {s.mi === null || s.miRate !== undefined
                  ? (s.miRate ?? assumptions.miPercent) + '% of the loan per year'
                  : money(s.mi) + ' per month'}
                .
              </small>
            </div>
          )}
        </>
      )}
      {standalone && (
        <div className="fundingCall">
          <Link
            to={investment ? '/funding?goal=investment' : '/funding?from=calculator'}
            className="lineLink"
            onClick={() => remember({ scope, loan: s, backTo: pathname + search + '#payment' })}
          >
            Explore ways to buy a home
          </Link>
          <Link to="/insights/payment-beyond-the-rate" className="lineLink">
            What’s in a mortgage payment?
          </Link>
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
      {(['conventional', 'fha', 'va', 'usda', 'jumbo', 'assistance', 'investment'] as const).map((id) => {
        const assistance = id === 'assistance'
        const p = pathFor(assistance ? 'first-place' : id)
        return (
          <details key={id} id={id} open={location.hash === '#' + id || undefined}>
            <summary>
              {assistance ? 'Missouri buyer assistance' : p.name}
              <ChevronDown />
            </summary>
            <p>
              {p.upfront} {p.risk}
            </p>
            <Link className="lineLink" to={assistance ? '/funding?goal=down-payment' : '/funding#' + id}>
              {assistance ? 'Compare First Place and Next Step' : 'See requirements and sources'}
            </Link>
          </details>
        )
      })}
    </section>
  )
}
export function Finance() {
  const [q] = useSearchParams()
  const { homes } = useInventory()

  const { state } = useLocation()
  const fromSearch = licensed && Number.isFinite(state?.propertyPrice) && state.propertyPrice > 0
  const h = fromSearch
    ? {
        price: state.propertyPrice,
        id: 'estimate-' + state.propertyPrice + '-' + (Number.isFinite(state.hoa) ? state.hoa : ''),
        name: 'this home',
        city: '',
        hoa: Number.isFinite(state.hoa) && state.hoa >= 0 ? state.hoa : 0,
      }
    : homes.find((v) => v.id === q.get('home'))
  const down = Number(q.get('down'))
  return (
    <div className="wrap page financePage">
      <Calculator
        standalone
        key={q.toString() + '-' + (h?.price ?? '')}
        home={h}
        example={q.get('example') === '250k'}
        explicitDown={[3, 5, 10, 15, 20, 100].includes(down) ? down : undefined}
      />
      {fromSearch && (
        <p>
          The price comes from your selection.{' '}
          {Number.isFinite(state?.hoa)
            ? 'We included the listed dues as a monthly amount.'
            : 'Dues weren’t confirmed. Enter them if they apply.'}{' '}
          Check the property tax and insurance estimates.
        </p>
      )}
      <Programs />
      <div className="programs">
        <h2>Missouri mortgage questions</h2>
        {[
          [
            'Where do I find the property tax amount?',
            'Find the annual real estate tax on the latest county bill. Tap the amount beside Property tax, choose Yearly and enter the full bill. The calculator divides it by 12. For a new build, check that the bill includes the house as well as the land.',
            '250k-monthly-payment',
          ],
          [
            'Which rate should I enter?',
            'Enter the interest rate on your loan quote. The annual percentage rate (APR) also includes some fees. Use it to compare similar loans.',
            'payment-beyond-the-rate',
          ],
          [
            'What should I budget for beyond the down payment?',
            'Closing costs can include lender fees, taxes and insurance you pay in advance. Set aside a separate amount for moving and repairs.',
            'first-home-cash-costs',
          ],
          [
            'How do I compare lenders?',
            'Ask each lender for a written Loan Estimate on the same day, for the same amount and loan length. Compare the monthly payment, interest rate, fees and cash due at closing.',
            'compare-financing',
          ],
          [
            'Will my payment change?',
            'With a fixed rate, the total for principal and interest stays the same. Taxes and insurance can still change your monthly cost.',
            'payment-beyond-the-rate',
          ],
        ].map(([title, copy, id]) => (
          <details key={title}>
            <summary>
              {title}
              <ChevronDown />
            </summary>
            <p>{copy}</p>
            <Link className="lineLink" to={'/insights/' + id}>
              {articles.find((a) => a.id === id)?.title}
            </Link>
          </details>
        ))}
      </div>
    </div>
  )
}
