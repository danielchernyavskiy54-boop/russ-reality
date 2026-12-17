import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Pencil } from 'lucide-react'
import { CheckLabel } from './ui'
import { PrintPlan, PrintFacts } from './PlanCopy'
import { cities, types } from './data'
import { useJourney } from './Journey'
import { emptySale, sellerSummary, type SellingPlan } from './proceeds'

const priorities = [
  'Best net proceeds',
  'A quick sale',
  'A specific move date',
  'Fewer repairs',
  'Still deciding',
]
const timing = ['As soon as possible', 'In 1–3 months', 'In 3–6 months', 'Next year', 'Just exploring']
const sections = ['Your property', 'Condition & updates', 'Your move']
const titles = ['What are you selling?', 'What should buyers notice?', 'What matters most to you?']
const hints = [
  'Start with the area and property type. You can leave the size and rooms blank.',
  'Choose the closest description. Add any work you want Russ to know about.',
  'Start with your ideal timing. You can always adjust the plan.',
]

export function SellerPlan() {
  const { seller: s, setSeller: save, saleStep: i, goSale: go } = useJourney()
  const land = s.kind === 'Land'
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [i])
  const valid = [!!(s.city && s.kind), !!s.condition, !!(s.timing && s.priority && s.buying)]
  const completed = valid.every(Boolean)
  function set(key: Exclude<keyof SellingPlan, 'updates'>, value: string) {
    const reset = key === 'kind' && land !== (value === 'Land')
    save({
      ...s,
      ...(reset ? { size: '', beds: '', baths: '', condition: '', updates: [] } : {}),
      [key]: value,
    })
  }
  const select = (
    key: Exclude<keyof SellingPlan, 'updates'>,
    label: string,
    options: string[],
    optional = false,
  ) => (
    <label>
      {label}
      <select value={s[key]} onChange={(e) => set(key, e.target.value)}>
        <option value="">{optional ? 'Optional' : 'Select one'}</option>
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  )
  const updateOptions = land
    ? ['Driveway', 'Survey', 'Utilities', 'Clearing', 'Fencing', 'Other']
    : ['Kitchen', 'Bathrooms', 'Roof', 'Heating or cooling', 'Outdoor spaces', 'Other']
  const summary = Object.entries(sellerSummary(s)).filter(([, v]) => v)
  if (i === 3)
    return (
      <div className="wrap page outcome sellerOutcome">
        <div className="eyebrow">My selling plan</div>
        <h1 tabIndex={-1} ref={heading}>
          {s.city === 'Another area' ? 'Your selling plan' : 'Selling in ' + s.city}
        </h1>
        <div className="saleFacts">{[s.kind, s.size, s.timing].filter(Boolean).join(' · ')}</div>
        <PrintFacts>
          <b>
            {s.condition} · {s.priority}
          </b>
          <br />
          {s.updates.length ? 'Recent work includes ' + s.updates.join(', ') : 'No updates specified'}
          <br />
          Confirm the asking range with a pricing review.
        </PrintFacts>
        <div className="outcomeNav">
          <Link className="lineLink" to="/contact?topic=Valuation&from=seller">
            Ask Russ about pricing
          </Link>
          <PrintPlan />
        </div>
        <details className="reviewPlan">
          <summary>
            Review or change answers <ChevronDown size={18} />
          </summary>
          <div className="summary">
            {summary.map(([label, value]) => (
              <button
                key={label}
                onClick={() =>
                  go(
                    ['Timing', 'Priority', 'Next purchase'].includes(label)
                      ? 2
                      : ['Condition', 'Updates'].includes(label)
                        ? 1
                        : 0,
                  )
                }
              >
                <small>
                  {label} <Pencil size={12} />
                </small>
                {value}
              </button>
            ))}
          </div>
          <button
            className="lineLink"
            onClick={() => {
              save(emptySale)
              go(0)
            }}
          >
            Start over
          </button>
        </details>
        <SellerSteps sale={s} />
        <section className="sellerNext">
          <div>
            <h2>
              {s.buying === 'Yes'
                ? 'How much could go toward your next home?'
                : 'What would you keep after closing?'}
            </h2>
            <p>Try a sale price and compare two offers after payoff, fees and credits.</p>
            <Link className="btn outline" to="/sell#proceeds">
              Estimate my proceeds <ArrowRight size={16} />
            </Link>
          </div>
          <div>
            <h3>Before you list</h3>
            {!land && (
              <Link className="lineLink" to="/insights/prepare-to-sell">
                Get ready for listing photos
              </Link>
            )}
            {s.buying !== 'No' && (
              <Link className="lineLink" to="/insights/buy-and-sell">
                Coordinate a sale and purchase
              </Link>
            )}
            <Link className="lineLink" to="/sell">
              How to sell with Russ
            </Link>
          </div>
        </section>
      </div>
    )
  return (
    <section className="wrap steps saleSteps">
      <div className="row">
        <div className="eyebrow">{sections[i]}</div>
        <small>Step {i + 1} of 3</small>
      </div>
      <progress value={i + 1} max={3} aria-label="Selling plan progress" />
      <div className="question stepBody" key={i}>
        <h1 tabIndex={-1} ref={heading}>
          {titles[i]}
        </h1>
        <p>{hints[i]}</p>
        {i === 0 && (
          <>
            <div className="fields">
              {select('city', 'City or area', [...cities, 'Another area'])}
              {select('kind', 'Property type', [...types, 'Multi-family', 'Land', 'Other'])}
            </div>
            {!land && (
              <div className="fields">
                {select('beds', 'Bedrooms', ['Studio', '1', '2', '3', '4', '5+'], true)}
                {select('baths', 'Bathrooms', ['1', '1.5', '2', '2.5', '3', '3.5+'], true)}
              </div>
            )}
            {land
              ? select(
                  'size',
                  'Lot size',
                  ['Under 1 acre', '1–5 acres', 'Over 5–10 acres', 'Over 10 acres'],
                  true,
                )
              : select(
                  'size',
                  'Approximate living area',
                  [
                    'Under 1,000 sq ft',
                    '1,000–1,499 sq ft',
                    '1,500–1,999 sq ft',
                    '2,000–2,999 sq ft',
                    '3,000+ sq ft',
                  ],
                  true,
                )}
            <small>Get a checklist first. You can ask Russ for a pricing review when you’re ready.</small>
          </>
        )}
        {i === 1 && (
          <>
            {select(
              'condition',
              land ? 'Current use' : 'Condition',
              land
                ? ['Wooded', 'Cleared', 'Pasture', 'Mixed', 'Unsure']
                : ['Move-in ready', 'Some updates needed', 'Major work needed', 'Unsure'],
            )}
            <fieldset>
              <legend>Recent work (optional)</legend>
              <div className="options">
                {updateOptions.map((v) => (
                  <CheckLabel
                    key={v}
                    label={v}
                    value={s.updates.includes(v)}
                    on={() =>
                      save({
                        ...s,
                        updates: s.updates.includes(v)
                          ? s.updates.filter((x) => x !== v)
                          : [...s.updates, v],
                      })
                    }
                  />
                ))}
              </div>
            </fieldset>
          </>
        )}
        {i === 2 && (
          <>
            {select('timing', 'When would you like to sell?', timing)}
            {select('priority', 'Top priority', priorities)}
            {select('buying', 'Will you also be buying a home?', ['Yes', 'No', 'Still deciding'])}
          </>
        )}
      </div>
      <div className="row stepActions">
        {i > 0 ? (
          <button className="prev" onClick={() => go(i - 1)}>
            <ArrowLeft size={17} />
            Back
          </button>
        ) : (
          <Link to="/sell" className="prev">
            <ArrowLeft size={17} />
            Sell with Russ
          </Link>
        )}
        <button
          className="btn ink"
          disabled={!valid[i]}
          onClick={() => go(i === 2 || completed ? 3 : i + 1)}
        >
          {i === 2 ? 'See my plan' : completed ? 'Update my plan' : 'Continue'} <ArrowRight size={17} />
        </button>
      </div>
      {completed && i < 2 && (
        <button className="lineLink" onClick={() => go(i + 1)}>
          Edit {sections[i + 1].toLowerCase()}
        </button>
      )}
    </section>
  )
}

function SellerSteps({ sale: s }: { sale: SellingPlan }) {
  const land = s.kind === 'Land'
  const quick = timing.indexOf(s.timing) < 2
  const prep = land
    ? 'Bring a parcel map and any records of road access, utility connections and surveys.'
    : s.condition === 'Move-in ready'
      ? 'List the features you use most and walk each room with Russ before scheduling photos.'
      : s.condition === 'Major work needed'
        ? 'Bring repair estimates. Ask Russ to compare selling as-is with completing the most important work.'
        : 'Make a short list of unfinished work. Walk through it with Russ before paying for upgrades.'
  const records = s.updates.length
    ? ' Gather dates and receipts for ' +
      new Intl.ListFormat('en-US').format(
        s.updates.map((x) => (x === 'Other' ? 'other work' : x.toLowerCase())),
      ) +
      '.'
    : ''
  const strategy = [
    'Compare two prices after credits and selling expenses. Ask which recent sales support each price.',
    'Ask Russ which similar properties moved quickly, how they were priced and what else was available.',
    'Decide which closing and possession dates would work before you compare offers.',
    'Ask Russ how a repair credit compares with having work completed before listing.',
    'Ask to see several nearby sales and the properties buyers would compare with yours today.',
  ][priorities.indexOf(s.priority)]
  const date = quick
    ? 'Choose the earliest date you could be ready for showings.'
    : 'Choose a date to revisit prices and decide whether to list.'
  const next =
    s.buying === 'Yes'
      ? ' Check when your sale proceeds would be available for the next closing.'
      : ' Leave room for inspections and moving before you hand over the keys.'
  const tasks = [
    [land ? 'Document the land' : 'Prepare for a walk-through', prep + records],
    [
      [
        'Compare what you’d keep',
        'Plan for a quick sale',
        'Set a target date',
        'Decide which repairs to make',
        'Discuss your price',
      ][priorities.indexOf(s.priority)],
      strategy,
    ],
    ['Work back from your move', date + next],
  ]
  return (
    <section className="nextPlan">
      <div>
        <h2>Your first three steps</h2>
        <ol>
          {tasks.map(([title, copy]) => (
            <li key={title}>
              <b>{title}</b>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="callout night">
        <div className="eyebrow">Pricing review</div>
        <h3>What would a buyer compare yours with?</h3>
        <p>
          Ask Russ to review nearby sales and current alternatives with you. Add the address or parcel
          details to your email so he can compare the right properties.
        </p>
        <Link className="btn gold" to="/contact?topic=Valuation&from=seller">
          Ask for a pricing review <ArrowRight size={16} />
        </Link>
        <small>Review your email before sending. This plan doesn’t assign a market value.</small>
      </div>
    </section>
  )
}
