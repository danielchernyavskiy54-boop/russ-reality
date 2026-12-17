import { Link } from 'react-router-dom'
import { CheckLabel } from './ui'
import { cities, types } from './data'
import { useJourney } from './Journey'
type Question = { label: string; title: string; options: string[]; many?: boolean }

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

export function sellerSummary(answers: Answers) {
  return Object.fromEntries(seller.map((question, n) => [question.label, answers[n]?.join(', ')]))
}
export function SellerPlan() {
  const {
    seller: { step: i, answers },
    setSeller,
  } = useJourney()
  const qs = seller
  const step = (n: number) => setSeller((old) => ({ ...old, step: n }))
  const save = (a: Answers) => setSeller((old) => ({ ...old, answers: a }))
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
  const summary = sellerSummary(answers)
  if (!q)
    return (
      <div className="wrap page planResult">
        <div className="eyebrow">Your selling plan</div>
        <h1>Your pricing review</h1>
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
        <SellerNext answers={answers} />
        <div className="callout night">
          <h2>What could your home sell for?</h2>
          <p>Choose which details to include before opening an email to Russ.</p>
          <Link className="btn gold" to="/contact?topic=Valuation&from=seller">
            Ask for a pricing review
          </Link>
        </div>
      </div>
    )
  return (
    <section className="quiz wrap">
      <div className="quizPhoto">
        <img src="/assets/kitchen.jpg" alt="" />
      </div>
      <div className="quizContent">
        <div className="row">
          <div className="eyebrow">Selling plan</div>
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
            <Link className="lineLink" to="/sell">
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
      {a[8][0] !== 'No' && (
        <Link className="lineLink" to="/insights/buy-and-sell">
          Coordinate a sale and purchase
        </Link>
      )}
    </section>
  )
}
