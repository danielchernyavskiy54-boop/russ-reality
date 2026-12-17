import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronDown, Phone } from 'lucide-react'
import { money } from './data'
import { Dollars } from './CostTools'
import { useJourney } from './Journey'
import { emptyAlternative, compareOffer, emptyProceeds, proceeds, type SaleFields } from './proceeds'

const decisions = [
  {
    label: 'Pricing',
    image: 'home-1',
    alt: 'Illustrative home and front drive',
    title: 'Which sales tell you the most?',
    copy: 'Ask Russ to show you the closest recent sales. A finished basement, a larger lot or a new roof can make two houses on the same street very different comparisons.',
    ask: 'Which sale would a buyer point to when negotiating with me?',
    link: '/contact?topic=Valuation',
    action: 'Ask Russ for a pricing review',
  },
  {
    label: 'Listing prep',
    image: 'kitchen',
    alt: 'Illustrative kitchen with a large island',
    title: 'What will buyers see first?',
    copy: 'Walk from the curb to the kitchen. Pick a lead photo, decide which features deserve a closer look and list the work a buyer can’t see, like new wiring or a replacement furnace.',
    ask: 'What’s worth fixing before photos, and what can wait?',
    link: '/insights/prepare-to-sell',
    action: 'Prepare for listing photos',
  },
  {
    label: 'Offers',
    image: 'home-5',
    alt: 'Illustrative covered patio at twilight',
    title: 'Is the higher offer better?',
    copy: 'An offer with a larger price can leave less after credits and repairs. Compare both totals, then look at inspection terms, financing and when each buyer can close.',
    ask: 'Which offer leaves enough for my next move, and on what date?',
    link: '#proceeds',
    action: 'Compare two offers',
  },
]
function SellingDecisions() {
  const [selected, choose] = useState(0)
  const item = decisions[selected]
  return (
    <section className="wrap section salesStory">
      <div className="salesPanel">
        <div className="eyebrow">Working with Russ</div>
        <h2>From pricing to offers</h2>
        <div className="saleOptions" role="group" aria-label="Topics for sellers">
          {decisions.map((d, i) => (
            <button key={d.label} aria-pressed={i === selected} onClick={() => choose(i)}>
              {d.label}
            </button>
          ))}
        </div>
        <div className="sellerDecision" aria-live="polite">
          <h3>{item.title}</h3>
          <p>{item.copy}</p>
          <div className="talkPoint">
            <small>Ask Russ</small>
            {item.ask}
          </div>
          <Link className="lineLink" to={item.link}>
            {item.action} <ArrowRight size={16} />
          </Link>
        </div>
      </div>
      <div className="storyImage">
        <img key={item.image} src={'/assets/' + item.image + '.jpg'} alt={item.alt} loading="lazy" />
      </div>
    </section>
  )
}
export function Sell() {
  const { saleStep, seller } = useJourney()
  return (
    <>
      <section className="saleHero night">
        <img
          src="/assets/home-3.jpg"
          alt="Illustrative farmhouse with a wide front porch"
          fetchPriority="high"
        />
        <div className="wrap">
          <div className="eyebrow">Sell with Russ</div>
          <h1>
            What could your
            <br /> home <em>sell for?</em>
          </h1>
          <p>
            Start with what you’ve updated and when you’d like to move. Get a checklist for your pricing
            review in three steps.
          </p>
          <div className="actions">
            <Link className="btn gold" to="/valuation">
              {saleStep === 3
                ? 'View my selling plan'
                : saleStep || seller.city
                  ? 'Continue my selling plan'
                  : 'Build my selling plan'}{' '}
              <ArrowRight size={17} />
            </Link>
            <a href="#proceeds" className="lineLink">
              Estimate my proceeds
            </a>
          </div>
          <small>No address or email needed to start.</small>
        </div>
      </section>
      <SellingDecisions />
      <section className="saleBlock" id="proceeds">
        <div className="wrap section">
          <div className="eyebrow">Seller proceeds calculator</div>
          <h2>What might you keep?</h2>
          <p>
            Try a sale price and subtract what you’d pay out. Use your own estimates. Enter zero for costs
            that don’t apply.
          </p>
          <Proceeds />
        </div>
      </section>
      <section className="wrap section sellerQuestions">
        <div>
          <h2>Before you put up the sign</h2>
          <div className="actions">
            <Link className="btn ink" to="/valuation">
              Plan my sale
            </Link>
            <a className="lineLink" href="tel:+14175015311">
              <Phone size={16} /> 417-501-5311
            </a>
          </div>
          <small>
            The Agency Real Estate · <a href="tel:+14175072877">417-507-2877</a>
          </small>
        </div>
        <div>
          <details>
            <summary>
              How will Russ estimate my home’s value?
              <ChevronDown size={18} />
            </summary>
            <p>
              Ask to see recent nearby sales with similar finished space, land and condition. Bring dates
              and receipts for major work. A pricing review helps you decide on an asking range. This
              calculator only uses the sale price you enter.
            </p>
            <Link className="lineLink" to="/valuation">
              Prepare for a pricing review
            </Link>
          </details>
          <details>
            <summary>
              Should I make repairs before listing?
              <ChevronDown size={18} />
            </summary>
            <p>
              Start with a walk-through. Separate safety or maintenance concerns from cosmetic updates, then
              compare the cost and time involved with your target launch date.
            </p>
            <Link className="lineLink" to="/insights/prepare-to-sell">
              Prepare for listing photos
            </Link>
          </details>
          <details>
            <summary>
              What if I’m buying another home?
              <ChevronDown size={18} />
            </summary>
            <p>
              Work back from the day you need the keys. Check the sale proceeds, which dates can move and
              what you’d do if closing is delayed.
            </p>
            <Link className="lineLink" to="/insights/buy-and-sell">
              Coordinate a sale and purchase
            </Link>
          </details>
        </div>
      </section>
    </>
  )
}

function Proceeds() {
  const { saleCosts: s, setSaleCosts: change, alternative, compare, update, buyer, go, step } = useJourney()
  const other = compareOffer(s, alternative)
  const navigate = useNavigate()
  const m = proceeds(s)
  const field = (key: keyof SaleFields, label: string) => (
    <Dollars
      label={label}
      value={s[key]}
      onChange={(v) => change({ ...s, [key]: v })}
      placeholder="Amount"
    />
  )
  const ready = m.hasPrice && s.payoff !== ''
  const result = m.net
  const reset = () => {
    change(emptyProceeds)
    compare(emptyAlternative)
  }
  const diff = other?.difference ?? 0
  const carry = () => {
    if (!m.positive) return
    update({ ...buyer, funds: String(m.net), fundsUse: 'total', unknownFunds: false })
    go(step === 8 ? 4 : step || 1)
    navigate('/plan')
  }
  return (
    <div className="sellerTool">
      <div className="saleFields">
        <div className="fields">
          {field('price', 'Possible sale price')}
          {field('payoff', 'Loan payoff & liens')}
        </div>
        <small>
          Use the payoff for your expected closing date.{' '}
          <a
            className="payoffGuide"
            href="https://www.consumerfinance.gov/ask-cfpb/what-is-a-payoff-amount-and-is-it-the-same-as-my-current-balance-en-205/"
            target="_blank"
            rel="noreferrer"
          >
            Why it can differ from your balance
          </a>
        </small>
        <div className="fields">
          {field('fees', 'Agreed brokerage fees')}
          {field('closing', 'Other closing costs')}
        </div>
        {field('credits', 'Buyer credits & repairs you’ll cover')}
        <details>
          <summary>
            Which costs should I include?
            <ChevronDown size={18} />
          </summary>
          <p>
            Enter fees in dollars using the terms you negotiate. For other costs, include estimated title or
            settlement charges, tax adjustments and other sale expenses. Count each item once.
          </p>
          <a
            className="lineLink"
            href="https://myhome.freddiemac.com/selling/costs-of-selling"
            target="_blank"
            rel="noreferrer"
          >
            Freddie Mac’s selling cost guide
          </a>
        </details>
        <button className="lineLink" onClick={reset}>
          Clear amounts
        </button>
      </div>
      <div className="night saleResult">
        <div role="status">
          <small>
            {m.complete
              ? m.net < 0
                ? 'Estimated shortfall'
                : 'Estimated net proceeds'
              : ready
                ? 'Subtotal before missing costs'
                : 'Your estimate'}
          </small>
          <strong>{ready ? money(m.complete ? Math.abs(result) : result) : '—'}</strong>
          {!m.complete && (
            <p>
              {ready
                ? (result < 0 ? 'Shortfall before other costs. ' : '') +
                  'Fill in the remaining costs to see your estimated proceeds.'
                : 'Enter a sale price and your payoff amount to start.'}
            </p>
          )}
          {m.complete && m.net < 0 && (
            <p>
              The amounts entered exceed the sale price. Check the payoff and discuss the gap before
              committing to a sale.
            </p>
          )}
          {m.complete && m.net >= 0 && (
            <p>
              After the payoff and costs you entered. Confirm the final amount with your closing company.
            </p>
          )}
        </div>
        <dl>
          <div>
            <dt>Sale price</dt>
            <dd>{m.hasPrice ? money(+s.price) : '—'}</dd>
          </div>
          <div>
            <dt>Payoff & liens</dt>
            <dd>{s.payoff !== '' ? money(-Number(s.payoff) || 0) : '—'}</dd>
          </div>
          <div>
            <dt>Other costs entered</dt>
            <dd>{[s.credits, s.fees, s.closing].some((v) => v !== '') ? money(-m.expenses || 0) : '—'}</dd>
          </div>
        </dl>
        {m.complete && (
          <details className="offerCompare" open={other ? true : undefined}>
            <summary>
              Compare another offer <ChevronDown size={18} />
            </summary>
            <div className="fields">
              <Dollars
                label="Other price"
                value={alternative.price}
                onChange={(price) => compare({ ...alternative, price })}
              />
              <Dollars
                label="Credits & repairs"
                value={alternative.credits}
                onChange={(credits) => compare({ ...alternative, credits })}
              />
            </div>
            {other && (
              <p role="status">
                The second offer{' '}
                {other.net >= 0 ? 'leaves ' + money(other.net) : 'falls short by ' + money(-other.net)}.{' '}
                {diff === 0
                  ? 'Both offers have the same net.'
                  : 'That’s ' +
                    money(Math.abs(diff)) +
                    (diff > 0 ? ' more' : ' less') +
                    ' in net proceeds than the first.'}
              </p>
            )}
            <small>
              Uses the same payoff, fees and other closing costs for both. Check any price-dependent charges
              separately.
            </small>
          </details>
        )}
        <Link className="btn gold" to="/contact?topic=Valuation&from=proceeds">
          Review the numbers with Russ
        </Link>
        {m.positive && (
          <details className="moveOn">
            <summary>
              Buying your next home? <ChevronDown size={18} />
            </summary>
            <p>
              Try your estimated proceeds in the buying plan. This will replace the cash there. Adjust it to
              leave room for moving and repairs.
            </p>
            <button className="lineLink" onClick={carry}>
              Use {money(m.net)} in my buying plan
            </button>
          </details>
        )}
        <small>
          Planning example only. Your entries stay in this tab unless you choose to share them. This doesn’t
          estimate market value or tax liability.
        </small>
      </div>
    </div>
  )
}
