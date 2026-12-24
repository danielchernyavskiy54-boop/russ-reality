import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Compass, Pencil, Check } from 'lucide-react'
import { CheckLabel, Cards } from './ui'
import { useJourney } from './Journey'
import { licensed } from './staging'
import { useInventory } from './Inventory'
import { cities, money } from './data'
import { UnitAmount } from './UnitAmount'
import { planAmounts } from './planCosts'
import { hasBase } from './amounts'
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
    'Choose an area, or select “Still exploring” to see all towns.',
    'Try your usual drive at the time you’d normally leave. A short distance can still mean a long commute.',
  ],
  [
    'Property',
    'What kind of home are you looking for?',
    'Choose the closest match. You can change it later.',
    '“Home with acreage” means at least one acre. For a condo, check the association dues and what they cover.',
  ],
  [
    'Budget',
    'How would you like to set your budget?',
    'Start with a monthly payment or a home price. Buying without a loan? Choose “Cash purchase.”',
    'A monthly budget includes the loan payment, property taxes, insurance and any homeowners association (HOA) dues. Leave room for utilities and repairs. You can edit the costs in your plan.',
  ],
  [
    'Savings',
    'How much have you saved for the purchase?',
    'Leave out what you want to keep for moving and emergencies.',
    'The down payment is your share of the price. Closing costs are the fees and expenses to complete the purchase. Choose “Down payment only” if you’ve set aside separate money for closing.',
  ],
  [
    'Financing',
    'Have you talked to a lender?',
    'A preapproval is a lender’s estimate of how much you could borrow.',
    'A preapproval can help you set a price range. Ask when the letter expires. The lender still has to approve the loan and the home.',
  ],
  [
    'Timing',
    'When would you like to move?',
    'Pick the closest time frame. A rough idea is fine.',
    'Work back from the end of your lease or the sale of your home. Leave time for inspections, paperwork and the move.',
  ],
  [
    'Priorities',
    'What matters most to you?',
    'Choose as many as you like.',
    'Your area, home type and budget decide which homes match. These preferences change the order you see them in.',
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
          What could
          <br />
          <em>you buy?</em>
        </h1>
        <p>
          See what you could spend on a home, what you’d need upfront and which {licensed ? '' : 'sample '}
          homes fit.
        </p>
        {a.city && <p className="prefillCity">We’ll start in {a.city}. You can change it.</p>}
        <button className="btn ink" onClick={() => go(1)}>
          Build my plan <ArrowRight size={19} />
        </button>
        <small>Up to 7 questions · No email required</small>
        <small>Your answers stay in this tab. Refreshing or leaving the site clears them.</small>
      </section>
    )
  if (step === 8) return <Results />
  const [label, title, tip, extra] = questions[step - 1]
  const price = step === 4 ? budget(a).target : 0
  const { down, closing } = planAmounts(a.terms)
  const amount = (label: string, key: 'limit' | 'funds') => (
    <div
      className="amount"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && ready && (e.target as HTMLElement).matches('input:not([aria-invalid=true])'))
          advance()
      }}
    >
      {key === 'funds' && !cash && hasBase(price) ? (
        <UnitAmount
          label={label}
          value={a.funds}
          base={price}
          of={money(price) + (a.mode === 'Monthly payment' ? ' estimated price' : ' price limit')}
          onChange={(funds) => set({ funds, unknownFunds: false })}
        />
      ) : (
        <Dollars
          label={label}
          value={a[key]}
          onChange={(v) => set(key === 'limit' ? { limit: v } : { funds: v, unknownFunds: false })}
        />
      )}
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
                    ? { ...a.terms, fixedDown: undefined, percent: 20 }
                    : a.kind === kinds[4]
                      ? { ...a.terms, fixedDown: undefined, percent: newBuyer().terms.percent }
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
                  ? 'Monthly budget including taxes and insurance'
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
            <small role="alert">Enter more than zero or choose “Not sure yet”.</small>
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
              ? 'Cash for the price and closing costs'
              : a.fundsUse === 'down'
                ? 'Down payment budget'
                : 'Cash for down payment and closing costs',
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
              <b>Down payment to try</b>
              <DownChoices loan={a.terms} invest={a.kind === kinds[4]} change={(terms) => set({ terms })} />
              <small>
                {a.fundsUse === 'total'
                  ? 'We’ll check whether your savings cover ' +
                    down +
                    ' down and ' +
                    closing +
                    ' closing costs.'
                  : 'We’ll use ' + down + ' down. Set aside another ' + closing + ' for closing costs.'}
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
              ? 'Even with cash, you’ll pay more than the home price. Ask the closing company for a cost estimate.'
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
        ? 'Check when your preapproval expires and what it covers.'
        : a.stage === stages[1]
          ? 'Ask for two loan options. Compare what you’d pay upfront and each month.'
          : 'Ask a lender which documents you’ll need for preapproval.',
    a.kind === kinds[3]
      ? 'Check road access, water and septic records for each property.'
      : a.kind === kinds[1]
        ? 'Ask what the dues cover and whether the association plans to charge extra for repairs.'
        : a.kind === kinds[4]
          ? 'Compare expected rent with insurance, repair costs and time without a tenant.'
          : a.help && !cash
            ? 'Ask a certified lender about assistance costs and repayment terms.'
            : 'List the three features you want to check on a tour.',
    soon
      ? 'Tell Russ when you’d like to buy and ask when to start touring.'
      : 'Save a few homes. Compare their costs before booking tours.',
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
    a.funds
      ? money(+a.funds) + (a.fundsUse === 'down' ? ' for the down payment' : ' for all upfront costs')
      : 'Not sure yet',
    a.stage,
    a.timing,
    a.wants.join(', '),
  ]
  return (
    <div className="wrap page outcome">
      <div className="eyebrow">My buying plan</div>
      <h1 tabIndex={-1} ref={heading}>
        {a.city === 'Another area' || a.city === 'Still exploring'
          ? 'Your buying plan'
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
        {licensed && cap > 0 ? (
          <Link className="lineLink" to="/buy?plan=1">
            See homes on the map
          </Link>
        ) : (
          <a className="lineLink" href="#matches">
            {items.length
              ? 'See ' + all.length + ' matching ' + (all.length === 1 ? 'home' : 'homes')
              : 'Adjust my search'}
          </a>
        )}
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
      {licensed ? (
        <section id="matches">
          {cap > 0 ? (
            <>
              <h2>Find homes on the map</h2>
              <p>
                Start with your area, property type
                {Number.isFinite(cap) ? ' and price limit of ' + money(Math.floor(cap)) : ''}. Check each
                home’s taxes, insurance and dues before you decide.
              </p>
              <Link className="btn ink" to="/buy?plan=1">
                Search with my plan <ArrowRight size={17} />
              </Link>
            </>
          ) : (
            <>
              <h2>Check your budget</h2>
              <p>
                There’s no room for a home purchase with these amounts. Check your budget and savings, or
                browse without a price limit.
              </p>
              <div className="actions">
                <button className="lineLink" onClick={() => go(3)}>
                  Adjust my budget
                </button>
                <Link className="lineLink" to="/buy">
                  See all properties
                </Link>
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section id="matches">
            <h2>{items.length ? 'Homes that fit' : 'No matching sample homes'}</h2>
            {items.length ? (
              <>
                <p>Your priorities set the order. We use each sample home’s own HOA dues.</p>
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
                    ? 'We only have sample homes in the towns listed.'
                    : 'Try changing one preference.'}{' '}
                  Russ can also check what’s available beyond these examples.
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
        </>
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
          <p>You’ll see the message before you send it. You decide whether to include your numbers.</p>
          <Link className="btn gold" to="/contact?topic=Buying&from=plan">
            Ask Russ about my plan
          </Link>
        </div>
      </section>
      <div className="planAdvice">
        <h2>
          {cash ? 'Before you buy with cash' : invest ? 'Financing an investment' : 'Which loan could fit?'}
        </h2>
        {cash ? (
          <p>
            Ask the closing company about fees and how to show proof of funds. Keep money aside for an
            inspection and repairs.
          </p>
        ) : invest ? (
          <>
            <p>
              Ask how much rental income a lender will count and how much cash you’ll need left after closing.
            </p>
            <Link className="lineLink" to="/funding?goal=investment">
              Investment financing
            </Link>
          </>
        ) : (
          <>
            <p>
              {a.help || cap === 0 || t.percent < 10
                ? 'Ask a certified lender about Missouri’s First Place and Next Step programs. Compare monthly payments and ask what you might owe if you sell or refinance.'
                : 'Ask for two Loan Estimates using the same price and loan length. Compare the cash due at closing and the full monthly cost.'}
            </p>
            <div className="actions">
              <Link className="lineLink" to="/funding?goal=down-payment">
                Missouri down payment help
              </Link>
              <Link
                className="lineLink"
                to={
                  a.kind === kinds[3]
                    ? '/funding#usda'
                    : t.percent < 10
                      ? '/funding#fha'
                      : '/funding#conventional'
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
