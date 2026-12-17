import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Compass, Pencil, Check } from 'lucide-react'
import { CheckLabel, Cards } from './ui'
import { useJourney } from './Journey'
import { useInventory } from './Inventory'
import { cities, money } from './data'
import { DownChoices, Dollars } from './CostTools'
import { PlanNumbers } from './PlanNumbers'
import { PrintPlan, PrintFacts } from './PlanCopy'
import { paymentForHome } from './buyer'
import {
  newBuyer,
  budget,
  matchingHomes,
  priorities,
  kinds,
  modes,
  timeline,
  stages,
  type Buyer,
} from './buyer'

function Choices({
  list,
  selected,
  choose,
}: {
  list: readonly string[]
  selected: string | string[]
  choose: (s: string) => void
}) {
  return (
    <div className="options">
      {list.map((s) => (
        <CheckLabel
          key={s}
          label={s}
          value={typeof selected === 'string' ? selected === s : selected.includes(s)}
          on={() => choose(s)}
        />
      ))}
    </div>
  )
}
const questions = [
  [
    'Area',
    'Where would you like to live?',
    'Think about the drive you make most often.',
    'Try the route at the time you’d usually leave. A short distance can still mean a long commute.',
  ],
  [
    'Property',
    'What kind of home fits your plans?',
    'Pick the feature you’d be least willing to trade.',
    'Acreage here means at least one acre. For a condo, review the association dues and what they cover before comparing it with a house.',
  ],
  [
    'Budget',
    'Which limit do you have in mind?',
    'Use the amount that leaves room for your everyday expenses.',
    'The monthly estimate includes principal, interest, taxes, insurance and any HOA dues. Leave room for utilities and repairs. You can change the assumptions in your results.',
  ],
  [
    'Savings',
    'How much cash have you set aside?',
    'Leave out moving costs and emergency savings.',
    'Choose all upfront costs if this amount also has to cover closing. Pick down payment only if you’ve budgeted separately for closing.',
  ],
  [
    'Financing',
    'Have you talked to a lender?',
    'A preapproval gives you a starting point.',
    'Ask when the letter expires and what could change the terms. The lender still needs to review your loan and the property.',
  ],
  [
    'Timing',
    'When would you like to move?',
    'Think about when you need the keys.',
    'A lease end date or the sale of a current home can affect your search. Allow time for inspections, paperwork and the move itself.',
  ],
  [
    'Priorities',
    'What should we prioritize?',
    'Select everything that matters to you.',
    'These preferences put some homes higher on your list. Your location, property choice and budget still apply.',
  ],
]
export function BuyingPlan() {
  const { step, go, buyer: a, update } = useJourney()
  const heading = useRef<HTMLHeadingElement>(null)
  const cash = a.mode === 'Cash purchase'
  const canUpdate =
    a.wants.length > 0 &&
    (cash || a.stage) &&
    (a.funds || a.unknownFunds) &&
    (a.mode === 'Not sure yet' || Number(a.limit) > 0 || (cash && !a.limit))
  const set = (p: Partial<Buyer>) => update({ ...a, ...p })
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [step])
  if (step === 0)
    return (
      <section className="wrap planWelcome">
        <Compass size={46} aria-hidden="true" />
        <div className="eyebrow">My buying plan</div>
        <h1>
          Let’s figure out
          <br />
          <em>your next move.</em>
        </h1>
        <p>
          See what fits your monthly budget, how much cash to set aside and which sample homes match your
          plans.
        </p>
        {a.city && <p className="prefillCity">Starting in {a.city}. You can change the area.</p>}
        <button className="btn ink" onClick={() => go(1)}>
          Build my plan <ArrowRight size={19} />
        </button>
        <small>Up to 7 questions · No email required</small>
        <small>Answers stay in this tab until you refresh or leave the site.</small>
      </section>
    )
  if (step === 8) return <Results />
  const [label, title, tip, extra] = questions[step - 1]
  const amount = (label: string, key: 'limit' | 'funds') => (
    <div
      className="amount"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && ready && !(e.target as HTMLInputElement).matches('[aria-invalid=true]'))
          advance()
      }}
    >
      <Dollars
        label={label}
        value={a[key]}
        onChange={(v) => set(key === 'limit' ? { limit: v } : { funds: v, unknownFunds: false })}
      />
    </div>
  )
  let content: ReactNode
  let ready = false
  switch (step) {
    case 1:
      ready = !!a.city
      content = (
        <Choices
          list={[...cities, 'Another area', 'Still exploring']}
          selected={a.city}
          choose={(city) => set({ city })}
        />
      )
      break
    case 2:
      ready = !!a.kind
      content = (
        <Choices
          list={kinds}
          selected={a.kind}
          choose={(kind) =>
            set({
              kind,
              help: kind === kinds[4] ? false : a.help,
              terms:
                kind === a.kind
                  ? a.terms
                  : kind === kinds[4]
                    ? { ...a.terms, percent: 20 }
                    : a.kind === kinds[4]
                      ? { ...a.terms, percent: newBuyer().terms.percent }
                      : a.terms,
            })
          }
        />
      )
      break
    case 3:
      ready = a.mode === 'Not sure yet' || (!!a.mode && (Number(a.limit) > 0 || (cash && !a.limit)))
      content = (
        <>
          <Choices
            list={modes}
            selected={a.mode}
            choose={(v) => {
              if (v !== a.mode)
                set({
                  mode: modes.find((x) => x === v)!,
                  limit: '',
                  ...(v === 'Cash purchase' && a.fundsUse === 'down'
                    ? { funds: '', unknownFunds: false, fundsUse: 'total' }
                    : {}),
                  stage: v === 'Cash purchase' ? '' : a.stage,
                  help: v === 'Cash purchase' ? false : a.help,
                })
            }}
          />
          {a.mode &&
            a.mode !== 'Not sure yet' &&
            amount(
              cash
                ? 'Maximum price (optional)'
                : a.mode === 'Monthly payment'
                  ? 'Comfortable monthly payment'
                  : 'Maximum home price',
              'limit',
            )}
          {a.mode === 'Monthly payment' && Number(a.limit) > 20000 && (
            <button className="lineLink" onClick={() => set({ mode: 'Purchase price' })}>
              Use {money(+a.limit)} as a home price instead
            </button>
          )}
          {a.mode === 'Purchase price' && Number(a.limit) > 0 && Number(a.limit) < 20000 && (
            <button className="lineLink" onClick={() => set({ mode: 'Monthly payment' })}>
              Use {money(+a.limit)} as a monthly payment instead
            </button>
          )}
          {a.limit && Number(a.limit) === 0 && (
            <small role="alert">Choose a positive amount or select “Not sure yet”.</small>
          )}
        </>
      )
      break
    case 4:
      ready = !!a.funds || a.unknownFunds
      content = (
        <>
          {!cash && (
            <div className="fundUse" role="group" aria-label="What does your cash cover?">
              <button aria-pressed={a.fundsUse === 'total'} onClick={() => set({ fundsUse: 'total' })}>
                All upfront costs
              </button>
              <button aria-pressed={a.fundsUse === 'down'} onClick={() => set({ fundsUse: 'down' })}>
                Down payment only
              </button>
            </div>
          )}
          {amount(
            cash
              ? 'Total cash including closing costs'
              : a.fundsUse === 'down'
                ? 'Down payment budget'
                : 'Savings for down payment and closing costs',
            'funds',
          )}
          <label className="tick">
            <input
              type="checkbox"
              checked={a.unknownFunds}
              onChange={(e) => set({ unknownFunds: e.target.checked, funds: '' })}
            />{' '}
            I’m not sure yet
          </label>
          {!cash && (
            <div className="stepDown">
              <b>Example down payment</b>
              <DownChoices loan={a.terms} invest={a.kind === kinds[4]} change={(terms) => set({ terms })} />
              <small>
                {a.fundsUse === 'total'
                  ? 'We’ll split the total between ' +
                    +a.terms.percent.toFixed(3) +
                    '% down and ' +
                    a.terms.closing +
                    '% closing costs.'
                  : 'We’ll budget ' + a.terms.closing + '% closing costs separately.'}{' '}
                You can adjust both in your plan.
              </small>
            </div>
          )}
          {!cash && a.kind !== kinds[4] && (
            <label className="tick">
              <input type="checkbox" checked={a.help} onChange={(e) => set({ help: e.target.checked })} />{' '}
              Show me down payment help
            </label>
          )}
        </>
      )
      break
    case 5:
      ready = !!a.stage
      content = <Choices list={stages} selected={a.stage} choose={(stage) => set({ stage })} />
      break
    case 6:
      ready = !!a.timing
      content = <Choices list={timeline} selected={a.timing} choose={(timing) => set({ timing })} />
      break
    default:
      ready = !!a.wants.length
      content = (
        <Choices
          list={priorities}
          selected={a.wants}
          choose={(val) => {
            const wants = a.wants.filter((i) => i !== 'Flexible' && i !== val)
            set({ wants: val === 'Flexible' ? [val] : a.wants.includes(val) ? wants : [...wants, val] })
          }}
        />
      )
  }
  const editing = step < 7 && !!canUpdate
  const advance = () => go(editing ? 8 : step === 4 && cash ? 6 : step + 1)
  const position = cash && step > 5 ? step - 1 : step,
    total = cash ? 6 : 7
  return (
    <section className="wrap steps">
      <div className="row">
        <div className="eyebrow">{label}</div>
        <small>
          Step {position} of {total}
        </small>
      </div>
      <progress value={position} max={total} aria-label="Buying plan progress" />
      <div className="question stepBody" key={step}>
        <h1 tabIndex={-1} ref={heading}>
          {title}
        </h1>
        <p>{tip}</p>
        {content}
        <details>
          <summary>
            {step === 7 ? 'How are homes matched?' : 'Why it matters'} <ChevronDown size={17} />
          </summary>
          <p>
            {cash && step === 4
              ? 'Allow for closing costs even if you are paying cash. Ask the closing company for an estimate.'
              : extra}
          </p>
        </details>
      </div>
      <div className="row stepActions">
        <button className="prev" onClick={() => go(step === 6 && cash ? 4 : step - 1)}>
          <ArrowLeft size={17} /> Back
        </button>
        <button className="btn ink" disabled={!ready} onClick={advance}>
          {step === 7 ? 'See my plan' : editing ? 'Update my plan' : 'Continue'}
          <ArrowRight size={17} />
        </button>
      </div>
      {editing && (
        <button
          className="lineLink updatePlan"
          disabled={!ready}
          onClick={() => go(step === 4 && cash ? 6 : step + 1)}
        >
          Continue editing answers
        </button>
      )}
    </section>
  )
}

function nextSteps(a: Buyer) {
  const cash = a.mode === 'Cash purchase',
    soon = timeline.indexOf(a.timing) < 2
  return [
    cash
      ? 'Confirm how much to reserve for closing, moving and repairs.'
      : a.stage === stages[0]
        ? 'Check the expiration date and conditions on your preapproval.'
        : a.stage === stages[1]
          ? 'Ask your lender to compare cash at closing and two monthly payments.'
          : 'Ask a lender what documents you’ll need for a preapproval.',
    a.kind === kinds[3]
      ? 'Check road access, water and septic records for each property.'
      : a.kind === kinds[1]
        ? 'Ask what the association dues cover and whether assessments are planned.'
        : a.kind === kinds[4]
          ? 'Compare rent assumptions with vacancies, insurance and repair costs.'
          : a.help && !cash
            ? 'Ask a certified lender about assistance costs and repayment terms.'
            : 'List the three features you want to check on a tour.',
    soon
      ? 'Confirm your move date with Russ and discuss timing for tours.'
      : 'Save a few homes and compare your list again before scheduling tours.',
  ]
}
function Results() {
  const { buyer: a, go, update } = useJourney()
  const { homes } = useInventory()
  const cash = a.mode === 'Cash purchase',
    invest = a.kind === kinds[4]
  const { terms: t, cap } = budget(a)
  const all = matchingHomes(a, homes)
  const items = all.slice(0, 3)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  const rows = [
    a.city,
    a.kind,
    a.limit ? money(+a.limit) + (a.mode === 'Monthly payment' ? ' / month' : ' maximum') : a.mode,
    a.funds ? money(+a.funds) + (a.fundsUse === 'down' ? ' down' : ' total') : 'Unsure',
    a.stage,
    a.timing,
    a.wants.join(', '),
  ]
  return (
    <div className="wrap page outcome">
      <div className="eyebrow">My buying plan</div>
      <h1 tabIndex={-1} ref={heading}>
        {a.city === 'Another area' || a.city === 'Still exploring'
          ? 'Your starting point'
          : 'Your plan for ' + a.city}
      </h1>
      <PrintFacts>
        <b>
          {a.city} · {a.kind}
        </b>
        <br />
        {a.timing} · {a.wants.join(', ')}
      </PrintFacts>
      <div className="outcomeNav">
        <a className="lineLink" href="#matches">
          {items.length
            ? 'See ' + all.length + ' matching ' + (all.length === 1 ? 'home' : 'homes')
            : 'Adjust my search'}
        </a>
        <a className="lineLink" href="#steps">
          My next steps
        </a>
        <PrintPlan />
      </div>
      <details className="reviewPlan">
        <summary>
          Review or change answers <ChevronDown size={18} />
        </summary>
        <div className="summary">
          {rows.map(
            (v, i) =>
              v && (
                <button key={i} onClick={() => go(i + 1)}>
                  <small>
                    {questions[i][0]} <Pencil size={12} />
                  </small>
                  {v}
                </button>
              ),
          )}
        </div>
        <button
          className="lineLink"
          onClick={() => {
            update(newBuyer())
            go(0)
          }}
        >
          Start over
        </button>
      </details>
      <PlanNumbers />
      <section id="matches">
        <h2>{items.length ? 'Homes that fit' : 'No matching sample homes'}</h2>
        {items.length ? (
          <>
            <p>Sample homes sorted by your priorities. Each uses its own HOA dues.</p>
            <Cards
              items={items}
              explain={(h) => {
                const cost = paymentForHome(h, a)
                return (
                  <span className="matchNote">
                    <Check size={16} /> {cap === Infinity ? 'Example costs' : 'Within your limits'} ·{' '}
                    {money(cost.monthly)}/mo · {money(cost.cash)} upfront
                  </span>
                )
              }}
            />
          </>
        ) : (
          <>
            <p>
              {a.city === 'Another area'
                ? 'The sample collection covers only the listed towns.'
                : 'None of the sample homes meet every selection. Russ can help you check what’s available.'}{' '}
              Choose which preferences to change, or ask Russ about your search.
            </p>
            <div className="actions">
              <button className="lineLink" onClick={() => go(1)}>
                Change area
              </button>
              <button className="lineLink" onClick={() => go(2)}>
                Change property type
              </button>
              <button className="lineLink" onClick={() => go(3)}>
                Review budget
              </button>
            </div>
          </>
        )}
      </section>
      {all.length > items.length && (
        <Link id="moreMatches" to="/buy?plan=1" className="btn outline">
          See all {all.length} matches
        </Link>
      )}
      <section className="nextPlan" id="steps">
        <div>
          <h2>Your next 3 steps</h2>
          <ol>
            {nextSteps(a).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
        <div className="callout night">
          <h3>Talk through your plan with Russ</h3>
          <p>Review a draft first. Your financial details stay out unless you add them.</p>
          <Link className="btn gold" to="/contact?topic=Buying&from=plan">
            Ask Russ about my plan
          </Link>
        </div>
      </section>
      <div className="planAdvice">
        <h2>
          {cash ? 'Before you buy with cash' : invest ? 'Financing an investment' : 'Financing to explore'}
        </h2>
        {cash ? (
          <p>
            Ask the closing company about fees and how to document funds. Set money aside for an inspection
            and initial repairs.
          </p>
        ) : invest ? (
          <>
            <p>Ask a lender how rental income, reserves and property type affect your options.</p>
            <Link className="lineLink" to="/financing#investment">
              Investment financing
            </Link>
          </>
        ) : (
          <>
            <p>
              {a.help || cap === 0 || t.percent < 10
                ? 'Ask a certified lender about Missouri’s First Place and Next Step programs. Compare repayment terms and monthly costs before choosing assistance.'
                : 'Ask for two loan estimates with the same purchase price and term. Compare how much you’ll need now with how much you’ll pay each month.'}
            </p>
            <div className="actions">
              <Link className="lineLink" to="/funding?goal=down-payment">
                Missouri down payment help
              </Link>
              <Link
                className="lineLink"
                to={
                  a.kind === kinds[3]
                    ? '/financing#usda'
                    : t.percent < 10
                      ? '/financing#fha'
                      : '/financing#conventional'
                }
              >
                {a.kind === kinds[3] ? 'USDA basics' : t.percent < 10 ? 'FHA basics' : 'Conventional loans'}
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
