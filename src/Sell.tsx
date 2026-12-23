import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ChevronDown, Phone } from 'lucide-react'
import { money } from './data'
import { Dollars } from './CostTools'
import { ProceedsSources } from './CostSources'
import { useJourney } from './Journey'
import { UnitAmount } from './UnitAmount'
import { priced } from './amounts'
import {
  emptyAlternative,
  compareOffer,
  emptyProceeds,
  proceeds,
  saleAmounts,
  type SaleCost,
} from './proceeds'

const decisions = [
  {
    label: 'Pricing',
    image: 'home-1',
    alt: 'Illustrative home and front drive',
    title: 'Which sales help set your price?',
    copy: 'Start with nearby homes that sold recently. Even on the same street, a finished basement, a larger lot or a new roof can change what a buyer will pay.',
    ask: 'Which home is most like mine, and what did it sell for?',
    link: '/contact?topic=Valuation',
    action: 'Request a pricing review',
  },
  {
    label: 'Listing prep',
    image: 'kitchen',
    alt: 'Illustrative kitchen with a large island',
    title: 'What will buyers see first?',
    copy: 'Walk from the curb to the kitchen. What would you photograph first? Make a list of the updates a photo can’t show, like new wiring or a new furnace.',
    ask: 'What’s worth fixing before photos, and what can wait?',
    link: '/insights/prepare-to-sell',
    action: 'Prepare for listing photos',
  },
  {
    label: 'Offers',
    image: 'home-5',
    alt: 'Illustrative covered patio at twilight',
    title: 'Is the higher offer better?',
    copy: 'A higher offer can leave you with less if the buyer asks you to cover repairs or closing costs. Compare what you’d keep, then check each buyer’s financing, inspection terms and closing date.',
    ask: 'How much would I have for my next home, and when?',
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
            Selling in Southwest Missouri? Prepare for a pricing review with Russ, or compare two offers to
            see what you’d keep at closing.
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
              See what I’d keep
            </a>
          </div>
          <small>No address or email needed to start.</small>
        </div>
      </section>
      <SellingDecisions />
      <section className="saleBlock" id="proceeds">
        <div className="wrap section">
          <div className="eyebrow">Seller proceeds calculator</div>
          <h2>What could you keep?</h2>
          <p>
            Enter a sale price. We’ll subtract your debts on the property and the cost of selling. Enter zero
            for anything that doesn’t apply.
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
              Russ can compare your home with nearby homes that sold recently. Size, lot, condition and
              updates all matter. Bring dates and receipts for major work. The calculator above uses your
              price. It can’t tell you what the home is worth.
            </p>
            <Link className="lineLink" to="/valuation">
              Prepare for a pricing review
            </Link>
          </details>
          <details>
            <summary>
              How do I compare two offers?
              <ChevronDown size={18} />
            </summary>
            <p>
              Enter the first price and each cost above. Include any repairs or closing costs you agreed to
              cover for the buyer. Choose “Compare another offer” and enter the second price and credits.
              Compare what you’d keep, then look at each closing date and what could let the buyer back out.
            </p>
            <a className="lineLink" href="#proceeds">
              Compare offers in the seller calculator
            </a>
          </details>
          <details>
            <summary>
              Should I make repairs before listing?
              <ChevronDown size={18} />
            </summary>
            <p>
              Walk through the home with Russ. Flag safety issues and overdue maintenance first. Before
              spending money on paint or finishes, ask what buyers are likely to notice and how long the work
              would take.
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
              Start with the day you need the keys. Find out when you’ll get the money from your sale and make
              a backup plan in case either closing moves.
            </p>
            <Link className="lineLink" to="/insights/buy-and-sell">
              Plan a sale and purchase
            </Link>
          </details>
        </div>
      </section>
    </>
  )
}

export function Proceeds({ office = false }: { office?: boolean }) {
  const { saleCosts, setSaleCosts: change, alternative, compare, update, buyer, go, step } = useJourney()
  const [resetKey, resetFields] = useState(0)
  const s = saleAmounts(saleCosts)
  const other = compareOffer(s, alternative)
  const navigate = useNavigate()
  const m = proceeds(s)
  const cost = (key: SaleCost, label: string) => (
    <UnitAmount
      label={label}
      value={s[key]}
      rate={s.rates?.[key]}
      base={+s.price}
      of="sale price"
      missing="Enter a sale price before choosing %."
      onChange={(value, rate) => change({ ...s, [key]: value, rates: { ...s.rates, [key]: rate } })}
    />
  )
  const field = (key: 'price' | 'payoff', label: string) => (
    <Dollars label={label} value={s[key]} onChange={(v) => change({ ...s, [key]: v })} placeholder="Amount" />
  )
  const ready = m.hasPrice && s.payoff !== ''
  const result = m.net
  const reset = () => {
    resetFields((key) => key + 1)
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
      <div className="saleFields" key={resetKey}>
        <div className="fields">
          {field('price', 'Possible sale price')}
          {field('payoff', 'Debts on the home')}
        </div>
        <small>
          Ask your lender what you’ll owe on closing day. Add any other debts tied to the home. Enter costs
          below in dollars or as a percentage of the sale price.
        </small>
        <div className="fields">
          {cost('fees', 'Broker fees')}
          {cost('closing', 'Other closing costs')}
        </div>
        {cost('credits', 'Buyer costs & repairs you’ll cover')}
        <button className="lineLink" onClick={reset}>
          Clear amounts
        </button>
      </div>
      <div className="night saleResult">
        <div role="status">
          <small>
            {m.complete
              ? m.net < 0
                ? 'You may need to bring'
                : 'You could keep'
              : ready
                ? 'Before remaining costs'
                : 'Your estimate'}
          </small>
          <strong>{ready ? money(m.complete ? Math.abs(result) : result) : '—'}</strong>
          {!m.complete && (
            <p>
              {ready
                ? (result < 0 ? 'Costs already exceed the sale price. ' : '') +
                  'Fill in each remaining cost to see the final estimate. Enter zero if it doesn’t apply.'
                : 'Start with the sale price and what you owe on the home.'}
            </p>
          )}
          {m.complete && m.net < 0 && (
            <p>Your debts and costs exceed the sale price. Confirm the gap with your closing company.</p>
          )}
          {m.complete && m.net >= 0 && (
            <p>
              This is what’s left after debts and selling costs. Confirm the amount with your closing company.
            </p>
          )}
        </div>
        <dl>
          <div>
            <dt>Sale price</dt>
            <dd>{m.hasPrice ? money(+s.price) : '—'}</dd>
          </div>
          <div>
            <dt>Debts on the home</dt>
            <dd>{s.payoff !== '' ? money(-Number(s.payoff) || 0) : '—'}</dd>
          </div>
          <div>
            <dt>Selling costs entered</dt>
            <dd>{[s.credits, s.fees, s.closing].some((v) => v !== '') ? money(-m.expenses || 0) : '—'}</dd>
          </div>
        </dl>
        <ProceedsSources />
        {m.complete && (
          <details className="offerCompare" open={other ? true : undefined}>
            <summary>
              Compare another offer <ChevronDown size={18} />
            </summary>
            <div className="fields">
              <Dollars
                label="Second offer"
                value={alternative.price}
                onChange={(price) => compare({ ...alternative, price })}
              />
              <UnitAmount
                label="Credits & repairs"
                value={priced(alternative.credits, alternative.creditRate, +alternative.price)}
                rate={alternative.creditRate}
                base={+alternative.price}
                of="second offer"
                missing="Enter the second offer before choosing %."
                onChange={(credits, creditRate) => compare({ ...alternative, credits, creditRate })}
              />
            </div>
            {other && (
              <p role="status">
                The second offer{' '}
                {other.net >= 0 ? 'leaves ' + money(other.net) : 'falls short by ' + money(-other.net)}.{' '}
                {diff === 0
                  ? 'The offers come out the same after costs.'
                  : 'After costs, you’d be ' +
                    money(Math.abs(diff)) +
                    (diff > 0 ? ' better off' : ' worse off') +
                    ' than with the first offer.'}
              </p>
            )}
            <small>
              The payoff stays the same. Fees and closing costs set as a percentage change with the price.
              Enter zero if you won’t cover any credits or repairs.
            </small>
          </details>
        )}
        {!office && (
          <Link className="btn gold" to="/contact?topic=Valuation&from=proceeds">
            Review the numbers with Russ
          </Link>
        )}
        {!office && m.positive && (
          <details className="moveOn">
            <summary>
              Buying your next home? <ChevronDown size={18} />
            </summary>
            <p>
              This replaces the cash amount in your buying plan with what you’d keep from the sale. You can
              lower it to set money aside for moving and repairs.
            </p>
            <button className="lineLink" onClick={carry}>
              Use {money(m.net)} in my buying plan
            </button>
          </details>
        )}
        <small>
          Your numbers stay in this tab unless you share them. This estimate doesn’t tell you what your home
          is worth or what taxes you’ll owe.
        </small>
      </div>
    </div>
  )
}
