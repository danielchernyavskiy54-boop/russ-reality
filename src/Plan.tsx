import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ChevronDown, Pencil } from 'lucide-react'
import { CheckLabel } from './ui'
import { PrintPlan, PrintFacts } from './PlanCopy'
import { cities, types } from './data'
import { useJourney } from './Journey'
import { emptySale, sellerSummary, type SellingPlan } from './proceeds'

const priorities = [
  'Keeping the most after costs',
  'A quick sale',
  'A specific move date',
  'Fewer repairs',
  'Still deciding',
]
const timing = ['As soon as possible', 'In 1–3 months', 'In 3–6 months', 'Next year', 'Just exploring']
const sections = ['Your property', 'Condition & updates', 'Your move']
const titles = ['What are you selling?', 'How would you describe the property?', 'What matters most to you?']
const hints = [
  'Choose an area and property type. The other details are optional.',
  'Pick the closest match, then check any work you’ve done recently.',
  'Start with when you’d like to sell. You can change your answers later.',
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
          Ask Russ which recent sales could help you set an asking price.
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
            <p>
              Compare what you’d keep from two offers after paying off your loan and covering selling costs.
            </p>
            <Link className="btn outline" to="/sell#proceeds">
              See what I’d keep <ArrowRight size={16} />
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
                Plan a sale and purchase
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
            <small>You’ll get a plan for setting a price. You decide whether to share it with Russ.</small>
          </>
        )}
        {i === 1 && (
          <>
            {select(
              'condition',
              land ? 'What’s on the land?' : 'Condition',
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
                        updates: s.updates.includes(v) ? s.updates.filter((x) => x !== v) : [...s.updates, v],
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
        <button className="btn ink" disabled={!valid[i]} onClick={() => go(i === 2 || completed ? 3 : i + 1)}>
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
    ? 'Bring a map of the property, any survey and records showing road access and utility connections.'
    : s.condition === 'Move-in ready'
      ? 'Note the features you use most. Walk through each room with Russ before scheduling photos.'
      : s.condition === 'Major work needed'
        ? 'Bring repair estimates. Ask Russ what you might keep if you sold as is or made the biggest repairs first.'
        : 'Make a short list of unfinished work. Walk through it with Russ before paying for upgrades.'
  const records = s.updates.length
    ? ' Gather dates and receipts for the work you selected (' +
      new Intl.ListFormat('en-US').format(
        s.updates.map((x) => (x === 'Other' ? 'other projects' : x.toLowerCase())),
      ) +
      ').'
    : ''
  const strategy = [
    'Try two sale prices. See what you’d keep from each after costs, then ask Russ which recent sales support each price.',
    'Ask Russ which similar properties sold quickly, what the sellers asked for and what buyers paid.',
    'Decide when you can sign the final paperwork and when the buyer can take over the property. Those dates can differ.',
    'Compare the cost of fixing things before you list with offering the buyer money toward repairs at closing.',
    'Ask Russ what similar properties sold for and which ones are still for sale.',
  ][priorities.indexOf(s.priority)]
  const date = quick
    ? 'Choose the earliest date you could be ready for showings.'
    : 'Choose a date to revisit prices and decide whether to list.'
  const next =
    s.buying === 'Yes'
      ? ' Check when you can use the money from this sale to buy your next home.'
      : ' Allow time for inspections and for moving anything you plan to keep.'
  const tasks = [
    [land ? 'Document the land' : 'Prepare for a walk-through', prep + records],
    [
      [
        'Compare what you’d keep',
        'Plan for a quick sale',
        'Pick a move-out date',
        'Decide which repairs to make',
        'Discuss your price',
      ][priorities.indexOf(s.priority)],
      strategy,
    ],
    ['Plan for the move', date + next],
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
        <h3>What else is for sale nearby?</h3>
        <p>
          Ask Russ to compare your property with recent sales and similar places on the market. Include the
          address or parcel details in your message.
        </p>
        <Link className="btn gold" to="/contact?topic=Valuation&from=seller">
          Ask for a pricing review <ArrowRight size={16} />
        </Link>
        <small>You choose what to share. This plan doesn’t estimate the property’s value.</small>
      </div>
    </section>
  )
}
