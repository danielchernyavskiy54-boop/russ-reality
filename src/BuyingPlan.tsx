import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Compass, Pencil, Check } from 'lucide-react'
import { CheckLabel, Cards } from './ui'
import { useJourney } from './Journey'
import { useInventory } from './Inventory'
import { cities, money } from './data'
import { estimate, type Loan } from './math'
import {
  newBuyer,
  budget,
  matchingHomes,
  termsFor,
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
    'Where should we start your budget?',
    'Use the amount that leaves room for your everyday expenses.',
    'The monthly estimate includes principal, interest, taxes, insurance and any HOA dues. Leave room for utilities and repairs. You can change the assumptions in your results.',
  ],
  [
    'Savings',
    'How much can you put toward the purchase?',
    'Keep moving costs and emergency savings separate.',
    'Include the down payment and closing costs. If you have $15,000 available and closing costs are $6,000, that leaves $9,000 for the down payment.',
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
        <button className="btn ink" onClick={() => go(1)}>
          Build my plan <ArrowRight size={19} />
        </button>
        <small>Up to 7 questions · No email required</small>
        <small>Answers stay in this tab until you refresh or leave the site.</small>
      </section>
    )
  if (step === 8) return <Results />
  const [label, title, tip, extra] = questions[step - 1]
  const amount = (name: string, key: 'limit' | 'funds') => (
    <label className="amount">
      {name}
      <span>
        <span aria-hidden="true">$</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={a[key] ? Number(a[key]).toLocaleString('en-US') : ''}
          placeholder="Enter amount"
          onChange={(e) => {
            const v = e.target.value.replace(/[,$\s]/g, '')
            if (/^\d{0,8}$/.test(v)) set(key === 'limit' ? { limit: v } : { funds: v, unknownFunds: false })
          }}
        />
      </span>
    </label>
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
              terms: kind === a.kind ? a.terms : { ...a.terms, percent: kind === kinds[4] ? 20 : 5 },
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
                  ...(cash !== (v === 'Cash purchase') ? { funds: '', unknownFunds: false } : {}),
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
          {amount(
            cash ? 'Total cash including closing costs' : 'Savings for down payment and closing costs',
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
      <div className="question" key={step}>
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
      {step < 7 && canUpdate && ready && (
        <button className="lineLink updatePlan" onClick={() => go(8)}>
          Update my plan
        </button>
      )}
      <div className="row">
        <button className="prev" onClick={() => go(step === 6 && cash ? 4 : step - 1)}>
          <ArrowLeft size={17} /> Back
        </button>
        <button className="btn ink" disabled={!ready} onClick={() => go(step === 4 && cash ? 6 : step + 1)}>
          {step === 7 ? 'See my plan' : 'Continue'}
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  )
}

function Assumptions({ cash }: { cash: boolean }) {
  const { buyer: a, update } = useJourney()
  const field = (key: keyof Loan, name: string, min = 0, max = 1000000) => (
    <label>
      {name}
      <input
        type="number"
        min={min}
        max={max}
        step="any"
        inputMode="decimal"
        value={a.terms[key] || ''}
        placeholder="0"
        onChange={(e) =>
          update({
            ...a,
            terms: { ...a.terms, [key]: Math.min(max, Math.max(min, Number(e.target.value))) },
          })
        }
      />
    </label>
  )
  return (
    <details>
      <summary>
        Adjust these estimates <ChevronDown size={18} />
      </summary>
      <div className="fields">
        {!cash && (
          <>
            {field('percent', 'Down payment (%)', 0, 99)}
            {field('rate', 'Interest rate (%)', 0, 100)}
            <label>
              Fixed term
              <select
                value={a.terms.years}
                onChange={(e) => update({ ...a, terms: { ...a.terms, years: Number(e.target.value) } })}
              >
                {[10, 15, 20, 25, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} years
                  </option>
                ))}
              </select>
            </label>
            {a.terms.percent < 20 && field('mi', 'Mortgage insurance ($/mo)')}
          </>
        )}
        {field('closing', 'Closing costs (%)', 0, 100)}
        {field('tax', 'Taxes ($/year)')}
        {field('insurance', 'Home insurance ($/year)')}
        {field('hoa', 'Example HOA ($/mo)')}
      </div>
      <small>
        Sample homes use their own HOA dues.{' '}
        {!cash &&
          'The mortgage insurance example drops to zero at 20% down. Check your actual terms with a lender.'}
      </small>
    </details>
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
  const { terms: t, cost: m, cap, reason } = budget(a)
  const sample = !Number.isFinite(cap)
  const items = matchingHomes(a, homes).slice(0, 3)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  const rows = [
    a.city,
    a.kind,
    a.limit ? money(+a.limit) + (a.mode === 'Monthly payment' ? ' / month' : ' maximum') : a.mode,
    a.funds ? money(+a.funds) : 'Unsure',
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
      <div className="outcomeNav">
        <a className="lineLink" href="#matches">
          {items.length
            ? 'See ' + items.length + ' matching ' + (items.length === 1 ? 'home' : 'homes')
            : 'Review search'}
        </a>
        <a className="lineLink" href="#steps">
          My next steps
        </a>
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
      <div className="budgetPanel">
        {cap > 0 ? (
          <div className="figures">
            <div>
              <small>{sample ? 'Illustrative price' : 'Estimated price limit'}</small>
              <strong>{money(t.price)}</strong>
              {(sample || reason !== 'Your price limit') && (
                <span>{sample ? 'No budget set' : reason}</span>
              )}
            </div>
            <div>
              <small>{cash ? 'Monthly ownership costs' : 'Monthly estimate'}</small>
              <strong>{money(m.monthly)}</strong>
              <span>{cash ? 'Taxes, insurance and HOA' : 'Includes taxes, insurance and HOA'}</span>
            </div>
            <div>
              <small>Estimated upfront cash</small>
              <strong>{money(m.cash)}</strong>
              <span>
                {money(m.down)} {cash ? 'price' : 'down'} + {money(m.closing)} closing
              </span>
            </div>
          </div>
        ) : (
          <div>
            <h2>These costs exceed your limits</h2>
            <p>
              Try different assumptions or review your budget. You can still explore your next steps below.
            </p>
          </div>
        )}
        <p>
          {cash ? 'Cash purchase' : t.percent + '% down at ' + t.rate + '% for ' + t.years + ' years'} ·{' '}
          {t.closing}% closing costs. Illustrative figures only.{' '}
          {cash ? '' : 'A lender must confirm loan terms and eligibility.'}
        </p>
        <Assumptions cash={cash} />
        {!cash && cap > 0 && (
          <Link to="/financing?from=plan" className="lineLink">
            Compare payment options
          </Link>
        )}
      </div>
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
      <section id="matches">
        <h2>{items.length ? 'Homes that fit' : 'No matching sample homes'}</h2>
        {items.length ? (
          <>
            <p>Illustrative properties sorted by your priorities. Each uses its own HOA dues.</p>
            <Cards
              items={items}
              explain={(h) => {
                const cost = estimate(termsFor(a, h.price, h.hoa))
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
                : 'The preview has no homes that meet all your selections. This says nothing about real availability.'}{' '}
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
    </div>
  )
}
