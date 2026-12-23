import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Building2,
  Check,
  ChevronDown,
  Compass,
  CreditCard,
  ExternalLink,
  House,
  KeyRound,
  Search,
  Trees,
  X,
} from 'lucide-react'
import { Assistance, HelpContacts, PhoneLink, TextButton } from './Assistance'
import { mhdc, type LoanType } from './assistance'
import { calculatorKey, useJourney } from './Journey'
import { budget, kinds, termsFor } from './buyer'
import { money } from './data'
import {
  goalIds,
  goals,
  groups,
  groupsInOrder,
  optionIds,
  pathFor,
  searchOptions,
  type Goal,
  type OptionId,
  type Path,
} from './funding'
import { planAnswers, questions, startingPoints, type Answers } from './finder'
import { withRate } from './rates'
import { Modal } from './ui'

const goalIcons = [Banknote, House, KeyRound, CreditCard, Trees, Building2]
const usdaMap = 'https://eligibility.sc.egov.usda.gov/eligibility/welcomeAction.do?pageAction=sfp'

function Finder({
  initial,
  close,
  finish,
}: {
  initial: Answers
  close: () => void
  finish: (next: Answers) => void
}) {
  const { active } = useJourney()
  const [answers, save] = useState(initial)
  const plan = planAnswers(active)
  const [step, go] = useState(0)
  const current = questions[step]
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.closest('dialog')?.scrollTo(0, 0)
  }, [step])
  function choose(value?: string) {
    const next = { ...answers }
    if (value === undefined) delete next[current.key]
    else Object.assign(next, { [current.key]: value })
    save(next)
    if (step === questions.length - 1) finish(next)
    else go(step + 1)
  }
  return (
    <Modal className="helpModal" title="Find my options" close={close}>
      <div className="pathFinder">
        <progress value={step + 1} max={questions.length} aria-label="Question progress" />
        <span>
          Question {step + 1} of {questions.length}
        </span>
        <h3 ref={heading} tabIndex={-1}>
          {current.title}
        </h3>
        {plan[current.key] && plan[current.key] === answers[current.key] && (
          <p>We filled this in from your buying plan. Choose it again to confirm or pick another answer.</p>
        )}
        <div className="finderChoices" key={current.key}>
          {current.choices.map(([id, label]) => (
            <button key={id} onClick={() => choose(id)} aria-pressed={answers[current.key] === id}>
              {label}
              {answers[current.key] === id ? <Check size={18} /> : <ArrowRight size={17} />}
            </button>
          ))}
        </div>
        <div className="finderSteps">
          <button onClick={() => (step ? go(step - 1) : close())}>
            <ArrowLeft size={15} /> Back
          </button>
          <button className="lineLink" onClick={() => choose()}>
            {step === questions.length - 1 ? 'Skip and see options' : 'Skip this question'}
          </button>
        </div>
        <small>No sign-up or credit check. Your answers stay in this tab.</small>
      </div>
    </Modal>
  )
}

type CompareAction = (initialType?: LoanType) => ReactNode
function Example({ path, compare }: { path: Path; compare: CompareAction }) {
  switch (path.example) {
    case 'help':
      return compare()
    case 'FHA':
    case 'VA':
    case 'USDA Guaranteed':
      return compare(path.example)
    case 'payment':
      return (
        <Link className="lineLink" to="/financing">
          Try the mortgage calculator
        </Link>
      )
    case 'three':
      return (
        <Link className="lineLink" to="/financing?down=3">
          Try 3% down
        </Link>
      )
    case 'cash':
      return (
        <Link className="lineLink" to="/financing?down=100">
          Estimate a cash purchase
        </Link>
      )
    case 'investment':
      return (
        <Link className="lineLink" to="/financing?down=20&from=investment">
          Estimate costs with 20% down
        </Link>
      )
    default:
      return null
  }
}

function ProgramRow({
  id,
  why,
  linked,
  compare,
}: {
  id: OptionId
  why?: string
  linked?: boolean
  compare: CompareAction
}) {
  const p = pathFor(id)
  return (
    <details id={id} className="fundRow" open={linked || undefined}>
      <summary>
        <span>
          <b>{p.name}</b>
          {p.status && <em>{p.status}</em>}
          <small>{why || p.summary}</small>
        </span>
        <ChevronDown size={18} />
      </summary>
      <div className="fundDetails">
        <dl>
          <div>
            <dt>Upfront costs</dt>
            <dd>{p.upfront}</dd>
          </div>
          <div>
            <dt>Who it’s for</dt>
            <dd>{p.qualify}</dd>
          </div>
          <div>
            <dt>Property requirements</dt>
            <dd>{p.property}</dd>
          </div>
          <div>
            <dt>What to watch for</dt>
            <dd>{p.risk}</dd>
          </div>
        </dl>
        <p>
          {p.ask} {p.phone && <PhoneLink phone={p.phone} />}
        </p>
        <div className="helpSources">
          <a href={p.source[1]} target="_blank" rel="noreferrer">
            {p.source[0]} <ExternalLink size={14} />
          </a>
          {p.group === 'state' && (
            <>
              <a href={mhdc.limits} target="_blank" rel="noreferrer">
                Income & price limits
              </a>
              <a href={mhdc.lenders} target="_blank" rel="noreferrer">
                Certified lenders
              </a>
              <a href={mhdc.manuals} target="_blank" rel="noreferrer">
                Program rules
              </a>
            </>
          )}
          {(id === 'usda' || id === 'usda-direct') && (
            <a href={usdaMap} target="_blank" rel="noreferrer">
              Check the address with USDA
            </a>
          )}
          {id === 'renovation' && (
            <a
              href="https://www.hud.gov/program_offices/housing/sfh/203k/203k--df"
              target="_blank"
              rel="noreferrer"
            >
              HUD on FHA 203(k)
            </a>
          )}
        </div>
        <Example path={p} compare={compare} />
      </div>
    </details>
  )
}

// A comparison from a plan with a savings shortfall uses the buyer’s
// target price, not the smaller amount used to filter matching homes.
function useGuideLoan() {
  const {
    standard,
    active,
    drafts,
    calculation,
    market: { pmms },
  } = useJourney()
  const [params] = useSearchParams()
  const handed = params.get('from') === 'calculator' && calculation?.scope ? calculation : null
  const model = active && budget(active)
  const target = model?.goalTerms && model.shortfall >= 1
  const scope = handed?.scope ?? calculatorKey(target ? 'target' : 'calculator', !!active)
  const draft = drafts[scope]
  const origin = target ? model.goalTerms : model?.terms
  const fallback = active ? termsFor(active, active.terms.price) : standard.terms
  const loan = withRate(draft?.terms ?? handed?.loan ?? (origin?.price ? origin : fallback), pmms)
  const invalid = (draft?.terms.fixedDown ?? 0) > loan.price
  const example = !handed && !draft && (!origin?.price || (model?.cap === Infinity && !target))
  const canCompare =
    active?.kind !== kinds[4] &&
    active?.mode !== 'Cash purchase' &&
    loan.percent < 100 &&
    loan.price > 0 &&
    !invalid
  const editPath = handed?.backTo ?? (target ? '/financing?from=target' : '/financing')
  return { model, loan, scope, canCompare, editPath, example, target: !handed && !draft && target }
}

export function Funding() {
  const loc = useLocation()
  return <Guide key={loc.key} />
}

function Guide() {
  const { active } = useJourney()
  const { model, loan, scope, canCompare, editPath, example, target } = useGuideLoan()
  const [params, setParams] = useSearchParams()
  const { hash } = useLocation()
  const anchor = optionIds.find((id) => '#' + id === hash)
  const goal = !anchor ? goalIds.find((id) => id === params.get('goal')) : undefined
  const [search, type] = useState('')
  const [answers, save] = useState(() => planAnswers(active))
  const [finder, start] = useState(false)
  const [matched, show] = useState(false)
  const results = useRef<HTMLHeadingElement>(null)
  const matches = matched ? startingPoints(answers, goal, active) : []
  const canShowHelp =
    canCompare && (matched ? answers.use === 'primary' && answers.area !== 'outside' : goal !== 'investment')
  const compare: CompareAction = (initialType) =>
    canShowHelp ? (
      <Assistance loan={loan} scope={scope} editPath={editPath} initialType={initialType}>
        {initialType ? 'Compare lender quotes' : 'Compare with and without help'}
      </Assistance>
    ) : null
  const phrase = search.trim()
  const ids = searchOptions(phrase)
  function filter(id?: Goal) {
    type('')
    show(false)
    const next = new URLSearchParams(params)
    if (id && goal !== id) next.set('goal', id)
    else next.delete('goal')
    setParams(next, { replace: true })
  }
  function finish(submitted: Answers) {
    save(submitted)
    start(false)
    show(true)
    type('')
    requestAnimationFrame(() => {
      results.current?.focus({ preventScroll: true })
      results.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }
  const viewAll = (
    <button className="lineLink" onClick={() => filter()}>
      See every option
    </button>
  )
  const selected = !matched && goal
  const aid = selected === 'down-payment'
  const list = !phrase && !matched && !goal
  return (
    <div className="wrap page funding">
      <div className="guideHead">
        <div>
          <div className="eyebrow">Southwest Missouri</div>
          <h1>Ways to buy a home</h1>
          {list && <p>Compare home loans and Missouri down payment assistance.</p>}
        </div>
        {!matched && (
          <div className="finderAction">
            <button className="btn ink" onClick={() => start(true)} aria-haspopup="dialog">
              <Compass size={19} /> Find my options <ArrowRight size={17} />
            </button>
            <small>5 questions · Skip any · No sign-up</small>
          </div>
        )}
      </div>
      {finder && <Finder initial={answers} close={() => start(false)} finish={finish} />}
      {!matched && (
        <div className="fundGoals" role="group" aria-label="Browse by goal">
          {goalIds.map((id, index) => {
            const Icon = goalIcons[index]
            return (
              <button key={id} onClick={() => filter(id)} aria-pressed={goal === id}>
                <Icon size={18} aria-hidden />
                {goals[id].label}
              </button>
            )
          })}
        </div>
      )}
      {aid && canShowHelp && (
        <section className="guideSpot">
          <div>
            <div>
              {money(loan.price)} {example ? 'example' : 'home'} · {+loan.percent.toFixed(3)}% down
            </div>
            <h2>How much cash would I need?</h2>
            {target && model && (
              <p>
                At this price, you’d need about <b>{money(model.shortfall)} more</b>{' '}
                {model.downOnly ? 'for the down payment alone, plus closing costs' : 'upfront'}. This estimate
                excludes assistance.
              </p>
            )}
          </div>
          <div>
            {compare()}
            <Link className="lineLink" to={editPath}>
              Edit price and payment
            </Link>
          </div>
        </section>
      )}
      {aid && !canShowHelp && (
        <p className="guideNote">
          This example is for a mortgage on a home you’ll live in.{' '}
          <Link to={editPath} className="lineLink">
            Review the calculator
          </Link>
        </p>
      )}
      {selected === 'monthly' && (
        <p className="guideNote">
          Include taxes, insurance and any homeowners association (HOA) dues when you compare payments.{' '}
          <Link to={editPath} className="lineLink">
            Compare payments
          </Link>
        </p>
      )}
      {selected === 'first-home' && (
        <p className="guideNote">
          Set aside money for closing costs, moving and repairs before deciding how much to put down.{' '}
          <Link to="/insights/first-home-cash-costs" className="lineLink">
            Plan your first purchase
          </Link>
        </p>
      )}
      {selected === 'credit' && (
        <p className="guideNote">
          A HUD housing counselor can help you review your credit and decide where to start.{' '}
          <PhoneLink phone="800-569-4287" />
        </p>
      )}
      {selected === 'rural' && (
        <p className="guideNote">
          Two homes on the same street can qualify differently.{' '}
          <a className="lineLink" target="_blank" rel="noreferrer" href={usdaMap}>
            Check the address with USDA
          </a>
        </p>
      )}
      <section className="fundLibrary" aria-labelledby="pathTitle">
        <div className="fundTools">
          <h2 id="pathTitle" ref={results} tabIndex={-1}>
            {matched
              ? 'Options to consider'
              : goal
                ? 'Options for your goal'
                : phrase
                  ? 'Search results'
                  : 'All options'}
          </h2>
          {matched || goal ? (
            viewAll
          ) : (
            <div className="guideSearch">
              <Search size={17} />
              <input
                type="search"
                aria-label="Search buying options"
                placeholder="Search by name or keyword"
                value={search}
                onChange={(e) => type(e.target.value)}
                autoComplete="off"
                maxLength={80}
              />
              {search && (
                <button onClick={() => type('')} aria-label="Clear search">
                  <X size={17} />
                </button>
              )}
            </div>
          )}
        </div>
        {matched && (
          <div className="finderResultNote">
            <p>
              {Object.keys(answers).length
                ? 'Open an option to see what it costs and who qualifies. A lender or program must confirm your eligibility.'
                : 'You skipped the questions, so these suggestions are general.'}
            </p>
            <button className="lineLink" onClick={() => start(true)}>
              Change answers
            </button>
          </div>
        )}
        {list
          ? groupsInOrder.map((group) => {
              const entries = optionIds.filter((id) => pathFor(id).group === group)
              return (
                <details
                  className="fundGroup"
                  key={group}
                  open={(anchor && entries.includes(anchor)) || undefined}
                >
                  <summary>
                    <span>{groups[group]}</span>
                    <span>
                      {entries.length} options <ChevronDown size={18} />
                    </span>
                  </summary>
                  {entries.map((id) => (
                    <ProgramRow key={id} id={id} linked={anchor === id} compare={compare} />
                  ))}
                </details>
              )
            })
          : matched
            ? matches.map((m) => <ProgramRow id={m.id} key={m.id} why={m.why} compare={compare} />)
            : (goal ? goals[goal].options : ids).map((id) => (
                <ProgramRow key={id} id={id} compare={compare} />
              ))}
        {phrase && !ids.length && <p role="status">No matches. Try “FHA”, “gift” or “Springfield”.</p>}
      </section>
      <section className="guideContact">
        <div>
          <h2>Who can help?</h2>
          <p>
            Russ can help you find a home in your price range. A lender can check which programs fit and tell
            you what you’d pay.
          </p>
          {aid && canShowHelp ? (
            <TextButton />
          ) : (
            <Link
              className="btn ink"
              to={
                selected === 'investment'
                  ? '/contact?topic=Investment'
                  : '/contact?topic=Financing' + (selected ? '&need=' + selected : '')
              }
            >
              Ask Russ a question <ArrowRight size={16} />
            </Link>
          )}
        </div>
        <HelpContacts local />
      </section>
      <div className="helpBottom">
        <Link to="/plan" className="lineLink">
          My buying plan
        </Link>
        <Link to={editPath} className="lineLink">
          Mortgage calculator
        </Link>
        <Link to="/insights/missouri-down-payment" className="lineLink">
          Missouri assistance guide
        </Link>
      </div>
      <small className="guideFine">
        These examples are for planning. Program rules and available funds can change. Before you make an
        offer, confirm costs and which benefits you can use together.
      </small>
    </div>
  )
}
