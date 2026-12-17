import { useInventory } from './Inventory'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckLabel, Cards } from './ui'
import { cities, priceBand, ranges, types, money, type Home } from './data'
import { defaults, estimate } from './math'
import { programs } from './editorial'
type Question = { label: string; title: string; options: string[]; many?: boolean }
const buyer: Question[] = [
  {
    label: 'Location',
    title: 'Where would you like to buy?',
    options: [...cities, 'Another area', 'Still exploring'],
  },
  {
    label: 'Property',
    title: 'What kind of home are you looking for?',
    options: [
      'Single-family home',
      'New construction',
      'Home with acreage',
      'Investment property',
      'Townhome or condo',
      'Still deciding',
    ],
  },
  { label: 'Budget', title: 'What price range feels right?', options: [...ranges, 'Not sure yet'] },
  {
    label: 'Down payment',
    title: 'What have you planned for a down payment?',
    options: [
      'Less than 5%',
      '5–10%',
      '10–20%',
      '20% or more',
      'I’d like assistance information',
      'Not sure yet',
    ],
  },
  {
    label: 'Financing',
    title: 'Where are you with financing?',
    options: [
      'Preapproved',
      'Working with a lender',
      'Haven’t spoken with a lender',
      'Looking for guidance',
      'Paying cash',
    ],
  },
  {
    label: 'Timeline',
    title: 'When would you like to move?',
    options: [
      'Immediately',
      'Within one month',
      'Within three months',
      'Within six months',
      'Within a year',
      'Just exploring',
    ],
  },
  {
    label: 'Priorities',
    title: 'What matters most to you?',
    options: [
      'Monthly cost',
      'More space',
      'Modern design',
      'Acreage',
      'Garage space',
      'Location',
      'Investment potential',
      'Other preferences',
    ],
    many: true,
  },
]
const seller: Question[] = [
  { label: 'Location', title: 'Where is your home?', options: [...cities, 'Another area'] },
  {
    label: 'Property type',
    title: 'What kind of property is it?',
    options: [...types, 'Multi-family', 'Land', 'Other'],
  },
  {
    label: 'Bedrooms',
    title: 'How many bedrooms?',
    options: ['Studio', '1', '2', '3', '4', '5+', 'Not applicable'],
  },
  {
    label: 'Bathrooms',
    title: 'How many bathrooms?',
    options: ['1', '1.5', '2', '2.5', '3', '3.5+', 'Not applicable'],
  },
  {
    label: 'Size',
    title: 'About how large is the home?',
    options: [
      'Under 1,000 sq ft',
      '1,000–1,499 sq ft',
      '1,500–1,999 sq ft',
      '2,000–2,999 sq ft',
      '3,000+ sq ft',
      'Unsure or land only',
    ],
  },
  {
    label: 'Condition',
    title: 'How would you describe its condition?',
    options: ['Move-in ready', 'Some updates needed', 'Major renovation needed', 'Unsure or land only'],
  },
  {
    label: 'Updates',
    title: 'What have you improved recently?',
    many: true,
    options: [
      'Kitchen',
      'Bathrooms',
      'Roof',
      'Heating or cooling',
      'Outdoor spaces',
      'Other',
      'No recent changes',
    ],
  },
  {
    label: 'Timing',
    title: 'When would you like to sell?',
    options: [
      'As soon as possible',
      'Within three months',
      'Within six months',
      'Next year',
      'Just exploring',
    ],
  },
  {
    label: 'Next purchase',
    title: 'Will you also be buying a home?',
    options: ['Yes', 'No', 'Still deciding'],
  },
]
type Answers = string[][]
export function Plan({ selling = false }: { selling?: boolean }) {
  const qs = selling ? seller : buyer
  const [i, step] = useState(0),
    [answers, save] = useState<Answers>([])
  const q = qs[i],
    picks = answers[i] || []
  const go = (n: number) => {
    step(n)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const pick = (opt: string) => {
    let values = [opt]
    if (q.many && opt !== 'No recent changes')
      values = picks.includes(opt)
        ? picks.filter((o) => o !== opt)
        : [...picks.filter((o) => o !== 'No recent changes'), opt]
    const next = answers.slice()
    next[i] = values
    save(next)
  }
  const summary = Object.fromEntries(qs.map((question, n) => [question.label, answers[n]?.join(', ')]))
  if (!q)
    return (
      <div className="wrap page planResult">
        <div className="eyebrow">Your {selling ? 'selling' : 'buying'} plan</div>
        <h1>{selling ? 'Your pricing review' : 'Your home search'}</h1>
        <details>
          <summary>Review or change your answers</summary>
          <div className="summary">
            {Object.entries(summary).map(([key, value], n) => (
              <button key={key} onClick={() => go(n)}>
                <small>{key}</small>
                {value}
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="lineLink" onClick={() => go(0)}>
              Edit answers
            </button>
            <button
              className="lineLink"
              onClick={() => {
                save([])
                go(0)
              }}
            >
              Start over
            </button>
          </div>
        </details>
        {selling ? <SellerNext answers={answers} /> : <BuyerNext answers={answers} />}
        <div className="callout night">
          <h2>{selling ? 'Discuss a home valuation' : 'Talk through your plan with Russ'}</h2>
          <p>Review your answers with the request. Nothing is sent.</p>
          <Link
            className="btn gold"
            to={'/contact?topic=' + (selling ? 'Valuation' : 'Buying')}
            state={{ summary }}
          >
            {selling ? 'Preview valuation request' : 'Preview consultation'}
          </Link>
        </div>
      </div>
    )
  return (
    <section className="quiz wrap">
      <div className="quizPhoto">
        <img src={selling ? '/assets/kitchen.jpg' : '/assets/home-2.jpg'} alt="" />
      </div>
      <div className="quizContent">
        <div className="row">
          <div className="eyebrow">{selling ? 'Seller' : 'Buyer'} preview</div>
          <small>
            {i + 1} of {qs.length}
          </small>
        </div>
        <progress value={i + 1} max={qs.length} />
        <div key={i} className="question" aria-live="polite">
          <h1>{q.title}</h1>
          <p>{q.many ? 'Select all that apply.' : 'Choose one answer.'} </p>
          <div className="options">
            {q.options.map((o) => (
              <CheckLabel key={o} value={picks.includes(o)} on={() => pick(o)} label={o} />
            ))}
          </div>
        </div>
        <div className="row">
          {i ? (
            <button className="lineLink" onClick={() => go(i - 1)}>
              Back
            </button>
          ) : (
            <Link className="lineLink" to={selling ? '/sell' : '/'}>
              Exit
            </Link>
          )}
          <button disabled={!picks.length} className="btn ink" onClick={() => go(i + 1)}>
            {i === qs.length - 1 ? 'See my plan' : 'Continue'}
          </button>
        </div>
      </div>
    </section>
  )
}
function SellerNext({ answers: a }: { answers: Answers }) {
  return (
    <section>
      <h2>Preparing for a pricing review</h2>
      <p>
        Russ can compare your {a[1][0].toLowerCase()} with recent nearby sales and review condition and
        improvements before suggesting a price.
      </p>
      <p>
        {a[6].includes('No recent changes')
          ? 'Gather maintenance records for your conversation.'
          : 'Bring dates and any receipts for updates to ' + a[6].join(', ').toLowerCase() + '.'}{' '}
        {a[8][0] === 'Yes'
          ? 'Talk through the timing of your sale and next purchase together.'
          : 'Pick a preferred closing date and a little flexibility around it.'}{' '}
        {a[7][0] === 'As soon as possible'
          ? 'Prioritize a walk-through before scheduling photos.'
          : 'Plan a walk-through before spending on major work.'}
      </p>
    </section>
  )
}
function BuyerNext({ answers: a }: { answers: Answers }) {
  const [city, kind, budget, down, stage, time] = a.map((x) => x[0]),
    prefs = a[6]
  const type = (h: Home) =>
    [h.type === 0, h.flags.includes(0), h.land >= 1, h.flags.includes(1), h.type > 0, true][
      buyer[1].options.indexOf(kind)
    ]
  const match = (h: Home) =>
    (!cities.includes(city) || city === h.city) &&
    type(h) &&
    (!ranges.includes(budget) || budget === priceBand(h.price))
  const score = (h: Home) =>
    Number(city === h.city) * (prefs.includes('Location') ? 12 : 5) +
    Number(budget === priceBand(h.price)) * 6 +
    Number(type(h)) * 4 +
    (Number(prefs.includes('More space')) * h.area) / 2000 +
    (Number(prefs.includes('Acreage')) * h.land) / 2 +
    (Number(prefs.includes('Garage space')) * h.garage) / 2 +
    Number(prefs.includes('Modern design') && h.year >= 2018) +
    Number(prefs.includes('Investment potential') && h.flags.includes(1)) -
    (Number(prefs.includes('Monthly cost')) * h.price) / 300000
  const { homes } = useInventory()
  const ordered = homes.slice().sort((x, y) => score(y) - score(x)),
    exact = ordered.filter(match)
  const items = (exact.length ? exact : ordered).slice(0, 3),
    h = items[0]
  const pct = [3, 5, 15, 20, 3, 10][buyer[3].options.indexOf(down)]
  const cash = stage === 'Paying cash',
    soon = buyer[5].options.indexOf(time) < 3
  const picks =
    kind === 'Investment property'
      ? ['investment', 'conventional']
      : pct < 10
        ? ['assistance', 'fha']
        : kind === 'Home with acreage'
          ? ['usda', 'conventional']
          : ['conventional', 'assistance']
  return (
    <section>
      <h2>{exact.length ? 'Homes to explore' : 'Closest examples'}</h2>
      <p>
        {exact.length
          ? 'Sample homes matching your preferences.'
          : 'No exact matches. These sample homes come closest.'}
      </p>
      <Cards items={items} />
      <div className="duo">
        <div>
          <h3>Your next step</h3>
          <p>
            {soon
              ? 'Set aside time for showings and confirm your move date.'
              : 'Save a short list and revisit your priorities before booking tours.'}{' '}
            {cash
              ? 'Allow for closing costs and maintenance in your cash budget.'
              : stage === 'Preapproved'
                ? 'Check the expiration date on your preapproval.'
                : stage === 'Working with a lender'
                  ? 'Ask for a written estimate of your full payment.'
                  : 'A lender can help you compare terms and review preapproval.'}
          </p>
          {!cash && (
            <>
              <h3>Loan options</h3>
              <p>
                {programs
                  .filter((p) => picks.includes(p.id))
                  .map((p) => (
                    <Link
                      className="lineLink"
                      key={p.id}
                      to={p.id === 'assistance' ? '/funding?goal=down-payment' : '/financing#' + p.id}
                    >
                      {p.title}
                    </Link>
                  ))}
              </p>
              <small>A lender can check eligibility.</small>
            </>
          )}
        </div>
        <div>
          {cash ? (
            <>
              <h3>Buying with cash</h3>
              <p>
                Ask Russ how to compare purchase terms and prepare for inspections without a financing
                timeline.
              </p>
            </>
          ) : (
            <>
              <h3>{h.name} payment examples</h3>
              {[pct, pct === 20 ? 10 : 20].map((n) => (
                <p key={n}>
                  {n}% down ·{' '}
                  <b>
                    {money(
                      estimate({
                        ...defaults,
                        price: h.price,
                        percent: n,
                        hoa: h.hoa,
                        mi: n >= 20 ? 0 : 110,
                      }).monthly,
                    )}{' '}
                    / month
                  </b>
                </p>
              ))}
              <p className="muted">
                Example 30-year loan at 6.5%, with $250 tax, $150 home insurance, {money(h.hoa)} HOA and
                $110 mortgage insurance below 20% down each month. No loan offer.
              </p>
              <Link className="lineLink" to={'/financing?home=' + h.id + '&down=' + pct}>
                Adjust these estimates
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
