import { Link } from 'react-router-dom'
import { ChevronDown, Pencil, ArrowRight } from 'lucide-react'
import { useJourney } from './Journey'
import { money } from './data'
import { budget, kinds } from './buyer'
import { Costs, DownChoices, PaymentLines, loanLine } from './CostTools'

export function PlanNumbers() {
  const { buyer: a, go, update } = useJourney()
  const { cap, cost, terms, goalTerms, goal, target, available, fixed, downOnly, shortfall } = budget(a)
  const cash = a.mode === 'Cash purchase'
  const monthly = a.mode === 'Monthly payment'
  const known = Number.isFinite(available)
  const hasTarget = Number.isFinite(target)
  const blocked = cap === 0
  const sample = !Number.isFinite(cap)
  const gap = shortfall > 1e-7
  const downName = downOnly ? 'down payment' : 'cash'
  const m = blocked && goal ? goal : cost
  const t = blocked && goalTerms ? goalTerms : terms
  const goalLabel = monthly ? money(Number(a.limit)) + '/mo' : money(Number(a.limit))
  const showNumbers = !blocked || !!goal
  const heading = blocked
    ? 'Your target · more cash needed'
    : sample
      ? 'A sample price'
      : !hasTarget
        ? 'Based on your ' + downName
        : gap
          ? 'Price that fits both limits'
          : monthly
            ? 'Price at your payment target'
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
            <h2>{monthly && target === 0 ? 'Check your monthly target' : 'Start with upfront costs'}</h2>
          )}
          <span>
            {loanLine(t)}
            {t.hoa > 0 ? ' · ' + money(t.hoa) + '/mo HOA' : ''}
          </span>
        </div>
        {showNumbers && (
          <div className="costPair">
            <div>
              <small>{cash ? 'Monthly costs' : 'Est. monthly'}</small>
              <b>{money(m.monthly)}</b>
            </div>
            <div>
              <small>Cash needed</small>
              <b>{money(m.cash)}</b>
            </div>
          </div>
        )}
      </div>
      <div className="numberBody">
        {sample ? (
          <p>
            This is an example because you haven’t set a limit. Try a monthly payment or price to narrow the
            search.
          </p>
        ) : target === 0 ? (
          <p>
            Your {goalLabel} target leaves nothing for the loan after {money(fixed)} in example property
            taxes, insurance and dues. Update the costs or your target below.
          </p>
        ) : gap && goal ? (
          <div className="gapExplanation">
            <h3>
              {available === 0
                ? 'What you’d need upfront'
                : downOnly
                  ? 'Your down payment sets the limit'
                  : 'Your savings set the limit'}
            </h3>
            <p>
              {monthly ? (
                <>
                  With <b>{goalLabel}</b>, the payment alone supports about <b>{money(target)}</b>.
                </>
              ) : (
                <>
                  At a price of <b>{goalLabel}</b>, monthly costs would be about{' '}
                  <b>{money(goal.monthly)}</b>.
                </>
              )}
            </p>
            <dl className="gapLedger">
              <div>
                <dt>{downOnly ? 'Down payment needed' : 'Total upfront at that price'}</dt>
                <dd>{money(downOnly ? goal.down : goal.cash)}</dd>
              </div>
              <div>
                <dt>{downOnly ? 'Set aside for the down payment' : 'Cash set aside'}</dt>
                <dd>{money(available)}</dd>
              </div>
              <div>
                <dt>{downOnly ? 'More needed for the down payment' : 'More needed at that price'}</dt>
                <dd>{money(shortfall)}</dd>
              </div>
            </dl>
            {downOnly && (
              <p className="fine">That price also needs about {money(goal.closing)} for closing.</p>
            )}
            {!blocked && (
              <p className="fitSplit">
                At <b>{money(cap)}</b>, {cash ? 'the price' : 'the down payment'} is <b>{money(m.down)}</b>
                {downOnly ? ' with another ' : ' plus '}
                <b>{money(m.closing)}</b> for closing.
              </p>
            )}
            {!cash && a.kind !== kinds[4] && (
              <Link className="lineLink" to="/funding?goal=down-payment">
                Explore Missouri assistance
              </Link>
            )}
          </div>
        ) : blocked ? (
          <p>
            Your cash doesn’t cover this example. Review your savings and costs, or ask Russ how to prepare
            for a lender conversation.
          </p>
        ) : (
          <p>
            {!hasTarget ? 'No monthly or price limit set. ' : ''}
            {cash ? 'Price' : 'Down payment'} <b>{money(m.down)}</b> + closing costs{' '}
            <b>{money(m.closing)}</b>.{' '}
            {known
              ? downOnly
                ? 'Your ' + money(available) + ' down payment budget excludes closing costs.'
                : money(Math.max(0, available - m.cash)) +
                  ' left from your ' +
                  money(available) +
                  ' after these costs.'
              : 'You haven’t set a cash limit.'}
          </p>
        )}
        {blocked && !hasTarget && !cash && a.kind !== kinds[4] && (
          <Link to="/funding?goal=down-payment" className="lineLink">
            Explore Missouri assistance
          </Link>
        )}
        {showNumbers && (
          <div className="printCosts">
            <b>Monthly example</b>
            <span>
              {cash ? 'Cash purchase' : money(m.pi) + ' principal and interest'} · {money(t.tax / 12)} taxes
              · {money(t.insurance / 12)} home insurance · {money(m.mi)} mortgage insurance · {money(t.hoa)}{' '}
              HOA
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
        {showNumbers && (
          <details>
            <summary>
              What’s in the {money(m.monthly)} monthly estimate?
              <ChevronDown size={18} />
            </summary>
            <PaymentLines loan={t} />
          </details>
        )}
        <Costs plan cash={cash} loan={a.terms} change={(terms) => update({ ...a, terms })} />
        <p className="fine">
          For planning only. These are example rates, taxes and insurance.{' '}
          {cash
            ? 'Confirm costs with the closing company.'
            : 'Ask a lender to verify terms and eligibility.'}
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
