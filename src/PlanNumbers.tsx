import { Link } from 'react-router-dom'
import { Pencil, ArrowRight } from 'lucide-react'
import { RateNote, PaymentSources } from './CostSources'
import { useJourney } from './Journey'
import { money } from './data'
import { budget, kinds } from './buyer'
import { paymentBreakdown, upfrontBreakdown } from './math'
import { Costs, DownChoices, PaymentLines, loanLine } from './CostTools'

export function PlanNumbers() {
  const { buyer: a, go, update } = useJourney()
  const {
    cap,
    cost,
    terms,
    goalTerms,
    goal,
    target,
    available,
    minimumMonthly,
    downOnly,
    shortfall,
    fixedGap,
  } = budget(a)
  const cash = a.mode === 'Cash purchase'
  const monthly = a.mode === 'Monthly payment'
  const known = Number.isFinite(available)
  const hasTarget = Number.isFinite(target)
  const blocked = cap === 0
  const sample = !Number.isFinite(cap)
  const gap = shortfall > 1e-7
  const downName = downOnly ? 'down payment' : 'cash'
  const m = blocked && goal ? goal : cost
  const parts = paymentBreakdown(m)
  const upfront = upfrontBreakdown(m)
  const t = blocked && goalTerms ? goalTerms : terms
  const goalLabel = monthly ? money(Number(a.limit)) + '/mo' : money(Number(a.limit))
  const showNumbers = !blocked || !!goal
  const heading = blocked
    ? 'Your target · more cash needed'
    : sample
      ? 'Example home price'
      : !hasTarget
        ? 'Price based on your ' + downName
        : gap
          ? 'Price within your limits'
          : monthly
            ? 'Price based on your monthly budget'
            : 'Your target price'
  return (
    <section className="planNumbers" aria-label="Your budget">
      <div className="numberHeader night">
        <div aria-live="polite" className="numberLead">
          {showNumbers ? (
            <>
              <small>{heading}</small>
              <strong>{money(t.price)}</strong>
            </>
          ) : (
            <h2>{monthly && target === 0 ? 'Review your monthly budget' : 'Check your upfront costs'}</h2>
          )}
          <span>
            {loanLine(t, a.terms)}
            {t.hoa > 0 ? ' · ' + money(t.hoa) + '/mo in HOA dues' : ''}
          </span>
          {!cash && <RateNote loan={t} />}
        </div>
        {showNumbers && (
          <div className="costPair">
            <div>
              <small>{cash ? 'Monthly costs' : 'Est. per month'}</small>
              <b>{money(m.monthly)}</b>
            </div>
            <div>
              <small>Cash upfront</small>
              <b>{money(m.cash)}</b>
            </div>
          </div>
        )}
      </div>
      <div className="numberBody">
        {fixedGap && (
          <p role="status">
            {downOnly
              ? 'Your down payment is more than you’ve saved. Edit your savings or try a smaller down payment below.'
              : 'Your savings won’t cover these upfront costs. Review your savings or change the costs below.'}
          </p>
        )}
        {sample ? (
          <p>We’re using a sample price. Set a budget to see which homes fit.</p>
        ) : target === 0 ? (
          <p>
            In this example, taxes, insurance and dues start at {money(minimumMonthly)}/mo. Check those costs
            or adjust your {goalLabel} budget.
          </p>
        ) : gap && goal ? (
          <div className="gapExplanation">
            <h3>
              {available === 0
                ? 'What you’d need upfront'
                : downOnly
                  ? 'Your down payment'
                  : 'What your savings cover'}
            </h3>
            <p>
              {monthly ? (
                <>
                  Your budget of <b>{goalLabel}</b> could cover a home around <b>{money(target)}</b> if you
                  had enough cash upfront.
                </>
              ) : (
                <>
                  At your target of <b>{goalLabel}</b>, you’d pay about <b>{money(goal.monthly)}</b> a month
                  {cash ? ' for taxes, insurance and any association dues' : ''}.
                </>
              )}
            </p>
            <dl className="gapLedger">
              <div>
                <dt>{downOnly ? 'Down payment needed' : 'Cash needed upfront'}</dt>
                <dd>{money(downOnly ? goal.down : goal.cash)}</dd>
              </div>
              <div>
                <dt>{downOnly ? 'Amount saved' : 'Cash set aside'}</dt>
                <dd>{money(available)}</dd>
              </div>
              <div>
                <dt>{downOnly ? 'Still needed' : 'Still needed upfront'}</dt>
                <dd>{money(shortfall)}</dd>
              </div>
            </dl>
            {downOnly && (
              <p className="fine">
                You’d also need about {money(upfrontBreakdown(goal).closing)} for closing costs.
              </p>
            )}
            {!blocked && (
              <p className="fitSplit">
                At <b>{money(cap)}</b>, {cash ? 'your savings cover the full price of' : 'you’d put down'}{' '}
                <b>{money(upfront.down)}</b>
                {downOnly ? ' and set aside ' : ' plus '}
                <b>{money(upfront.closing)}</b> for closing costs.
              </p>
            )}
            {!cash && a.kind !== kinds[4] && (
              <Link className="lineLink" to="/funding?goal=down-payment">
                See Missouri down payment help
              </Link>
            )}
          </div>
        ) : blocked && fixedGap ? null : blocked ? (
          <p>
            The cash you’ve set aside won’t cover the upfront costs. Check your savings or try a different
            cost estimate.
          </p>
        ) : (
          <p>
            {!hasTarget ? 'You haven’t set a monthly budget or price limit. ' : ''}
            {cash ? 'Price' : 'Down payment'} <b>{money(upfront.down)}</b> + closing costs{' '}
            <b>{money(upfront.closing)}</b>.{' '}
            {known
              ? downOnly
                ? 'Your ' + money(available) + ' covers the down payment only.'
                : money(Math.max(0, available - m.cash)) +
                  ' left of the ' +
                  money(available) +
                  ' you set aside.'
              : 'We haven’t checked this against your savings.'}
          </p>
        )}
        {blocked && !hasTarget && !cash && a.kind !== kinds[4] && (
          <Link to="/funding?goal=down-payment" className="lineLink">
            See Missouri down payment help
          </Link>
        )}
        {showNumbers && (
          <div className="printCosts">
            <b>Monthly cost breakdown</b>
            <span>
              {cash ? 'Cash purchase' : money(parts.pi) + ' principal and interest'} · {money(parts.tax)}{' '}
              taxes · {money(parts.insurance)} home insurance · {money(parts.mi)} mortgage insurance ·{' '}
              {money(parts.hoa)} HOA
            </span>
          </div>
        )}
        <div className="editLimits">
          <button onClick={() => go(3)}>
            <Pencil size={14} />
            {hasTarget ? goalLabel : 'Set a budget'}
          </button>
          <button onClick={() => go(4)}>
            <Pencil size={14} />
            {known ? money(available) + (downOnly ? ' down' : ' available') : 'Add savings'}
          </button>
        </div>
        {!cash && (
          <div className="tryDown">
            <b>Try a different down payment</b>
            <DownChoices
              loan={a.terms}
              change={(terms) => update({ ...a, terms })}
              invest={a.kind === kinds[4]}
            />
          </div>
        )}
        <PaymentSources loan={t}>{showNumbers && <PaymentLines loan={t} />}</PaymentSources>
        <Costs plan cash={cash} loan={a.terms} price={t.price} change={(terms) => update({ ...a, terms })} />
        <p className="fine">
          This is an estimate.{' '}
          {cash
            ? 'Confirm costs with the closing company.'
            : 'A lender can confirm your costs and how much you can borrow.'}
        </p>
        {showNumbers && !cash && (
          <Link className="lineLink" to="/financing?from=plan">
            Compare payment options <ArrowRight size={14} />
          </Link>
        )}
      </div>
    </section>
  )
}
