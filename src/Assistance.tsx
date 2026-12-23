import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Copy,
  ExternalLink,
  HandCoins,
  MessageCircle,
  Phone,
} from 'lucide-react'
import { UnitAmount } from './UnitAmount'
import { money } from './data'
import { kinds } from './buyer'
import { useJourney } from './Journey'
import { estimate, upfrontBreakdown, type Loan } from './math'
import { formatDay } from './rates'
import { Modal } from './ui'
import { staging } from './staging'
import {
  compareAid,
  comparisonIssue,
  estimateText,
  introText,
  loanTypes,
  mhdc,
  newQuote,
  overPlan,
  remainingAid,
  russNumber,
  sampleRate,
  sameQuoteBasis,
  type Comparison,
  type LoanType,
  type ProgramQuote,
} from './assistance'

export function PhoneLink({ phone }: { phone: string }) {
  return staging ? <span>{phone}</span> : <a href={'tel:+1' + phone.replace(/\D/g, '')}>{phone}</a>
}

export function HelpContacts({ local = false }: { local?: boolean }) {
  const {
    market: { hud },
  } = useJourney()
  return (
    <div className="helpContacts">
      <a href={mhdc.lenders} target="_blank" rel="noreferrer" className="lineLink">
        Find a certified lender <ExternalLink size={15} />
      </a>
      <details>
        <summary>
          <span>
            <Phone size={16} /> Call about homebuyer help
          </span>
          <ChevronDown size={17} />
        </summary>
        <div>
          <span>Missouri Housing Development Commission (MHDC)</span>
          <PhoneLink phone={mhdc.phone} />
        </div>
        <div>
          <span>HUD housing counselors</span>
          <PhoneLink phone="800-569-4287" />
        </div>
        {local &&
          hud.offices.map((o) => (
            <div key={o.phone}>
              <span>{o.name}</span>
              <PhoneLink phone={o.phone} />
            </div>
          ))}
        <a
          className="lineLink"
          href="https://answers.hud.gov/housingcounseling/s/?language=en_US"
          target="_blank"
          rel="noreferrer"
        >
          HUD counseling directory <ExternalLink size={14} />
        </a>
      </details>
    </div>
  )
}

function TextRuss({ numbers, back }: { numbers?: string; back: () => void }) {
  const [note, setNote] = useState(introText)
  const [extra, setExtra] = useState(numbers ?? '')
  const [include, setInclude] = useState(false)
  const [status, setStatus] = useState('')
  const message = [note.trim(), include ? extra.trim() : ''].filter(Boolean).join('\n\n')
  const start = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    start.current?.focus({ preventScroll: true })
    start.current?.closest('dialog')?.scrollTo(0, 0)
  }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setStatus('Copied. Paste it into a message to Russ.')
    } catch {
      setStatus('Select the message above, then choose Copy.')
    }
  }
  // Messages uses a different separator on iOS. Keep a manual copy path
  // for devices or apps that ignore a prefilled SMS body.
  function openMessages() {
    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (!staging && message)
      window.location.href =
        'sms:+1' + russNumber.replaceAll('-', '') + (ios ? '&' : '?') + 'body=' + encodeURIComponent(message)
  }
  return (
    <div className="helpDraft" onChange={() => setStatus('')}>
      <button className="lineLink" ref={start} onClick={back}>
        <ArrowLeft size={16} /> Back
      </button>
      <p>To Russ · {russNumber}</p>
      <label>
        Your message
        <textarea
          rows={4}
          value={note}
          maxLength={600}
          onChange={(e) => setNote(e.target.value)}
          autoComplete="off"
        />
      </label>
      {numbers && (
        <>
          <label className="helpCheck">
            <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
            Include my estimate
          </label>
          {include && (
            <label>
              Added to your message
              <textarea
                rows={5}
                value={extra}
                maxLength={600}
                onChange={(e) => setExtra(e.target.value)}
                autoComplete="off"
              />
            </label>
          )}
        </>
      )}
      <small>
        {staging
          ? 'Private preview. Messaging is disabled here.'
          : 'You’ll review the text in your messaging app before you send it.'}
      </small>
      <div className="helpActions">
        {!staging && (
          <button className="btn ink" disabled={!message} onClick={openMessages}>
            Open Messages <ArrowRight size={17} />
          </button>
        )}
        <button className="btn outline" disabled={!message} onClick={copy}>
          <Copy size={16} /> Copy draft
        </button>
      </div>
      <span role="status">{status}</span>
      <Link to="/contact?topic=Financing&need=down-payment" className="lineLink">
        Use the contact form instead
      </Link>
    </div>
  )
}

export function TextButton({ numbers }: { numbers?: string }) {
  const [draft, show] = useState(false)
  return (
    <>
      <button className="btn gold helpText" aria-haspopup="dialog" onClick={() => show(true)}>
        <MessageCircle size={18} /> Text Russ about this
      </button>
      {draft && (
        <Modal title="Text Russ" className="helpModal" close={() => show(false)}>
          <TextRuss numbers={numbers} back={() => show(false)} />
        </Modal>
      )}
    </>
  )
}

function QuoteFields({
  quote: q,
  update,
  base,
}: {
  quote: ProgramQuote
  update: (q: ProgramQuote) => void
  base: number
}) {
  const field = (name: string, key: 'assistedRate' | 'baseRate') => (
    <label>
      {name}
      <input
        type="number"
        inputMode="decimal"
        min={0.001}
        max={100}
        step={0.001}
        autoComplete="off"
        placeholder="Rate"
        onFocus={(e) => e.currentTarget.select()}
        value={q[key]}
        onChange={(e) => update({ ...q, [key]: e.target.value })}
      />
    </label>
  )
  const feeField = (name: string, key: 'financed' | 'atClosing' | 'insurance') => (
    <UnitAmount
      key={q.type + key}
      label={name}
      value={q[key]}
      rate={q.rates?.[key]}
      base={base}
      of={money(base) + ' loan'}
      monthly={key === 'insurance'}
      max={1000000}
      onChange={(amount, rate) => update({ ...q, [key]: amount, rates: { ...q.rates, [key]: rate } })}
    />
  )
  const conventional = q.type === 'Conventional'
  const fee =
    q.type === 'VA'
      ? 'funding fee'
      : q.type === 'FHA'
        ? 'upfront mortgage insurance'
        : 'upfront guarantee fee'
  return (
    <>
      <div className="helpFields">
        <label>
          Loan type
          <select value={q.type} onChange={(e) => update(newQuote(e.target.value as LoanType))}>
            {loanTypes.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </select>
        </label>
        {conventional && field('Rate with help (%)', 'assistedRate')}
      </div>
      {conventional ? (
        <small>
          {+q.assistedRate === sampleRate
            ? sampleRate.toFixed(2) + '% is an example. Enter the rate your lender quoted with assistance.'
            : 'This rate changes only the “With help” column.'}
        </small>
      ) : (
        <>
          <p>
            Get {q.type} quotes with and without help. Split the {fee} between what you add to the loan and
            what you pay at closing. Leave it out of other closing costs.
          </p>
          <div className="helpFields">
            {field('Rate without help (%)', 'baseRate')}
            {field('Rate with help (%)', 'assistedRate')}
            {feeField('Fee added to loan', 'financed')}
            {feeField('Fee paid at closing', 'atClosing')}
            {q.type !== 'VA' &&
              feeField(q.type === 'FHA' ? 'Mortgage insurance' : 'Guarantee fee', 'insurance')}
          </div>
          {q.type === 'VA' && (
            <small>
              VA loans have no monthly mortgage insurance. If your lender confirms you’re exempt from the
              funding fee, enter 0 in both fee fields.
            </small>
          )}
        </>
      )}
    </>
  )
}

function Results({ v, loan }: { v: Comparison; loan: Loan }) {
  const {
    market: { pmms },
    active,
  } = useJourney()
  const above = overPlan(v, active)
  const m = estimate(loan)
  const upfront = upfrontBreakdown(m)
  const monthlyChange = !v.change
    ? 'No monthly change'
    : money(Math.abs(v.change)) + (v.change > 0 ? ' more' : ' less') + ' per month'
  return (
    <>
      <div className="helpResult" aria-live="polite" aria-atomic="true">
        <table aria-label="Estimated costs with and without Missouri assistance">
          <thead>
            <tr>
              <th scope="col">Estimate</th>
              <th scope="col">Without help</th>
              <th scope="col">With help</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Upfront</th>
              <td>{money(v.upfront)}</td>
              <td>
                {money(v.after)}
                {v.capped && '*'}
              </td>
            </tr>
            <tr>
              <th scope="row">Monthly</th>
              <td>{money(v.monthly)}</td>
              <td>{money(v.assistedMonthly)}</td>
            </tr>
            <tr>
              <th scope="row">Loan rate</th>
              <td>{v.rate}%</td>
              <td>{v.assistedRate}%</td>
            </tr>
          </tbody>
        </table>
        <div>
          <strong>{money(v.reduction)} less upfront</strong>
          <span>{monthlyChange}</span>
        </div>
      </div>
      {(above.cash > 0 || above.monthly > 0) && (
        <p className="helpIssue">
          Even with help, this estimate is{' '}
          {[
            above.cash > 0 ? money(above.cash) + ' more than you have upfront' : '',
            above.monthly > 0 ? money(above.monthly) + '/mo over your monthly budget' : '',
          ]
            .filter(Boolean)
            .join(' and ')}
          . Your plan hasn’t changed.
        </p>
      )}
      <p>
        <strong>The {money(v.second)} would be a second loan.</strong> With Missouri’s First Place or Next
        Step, you may owe the remaining balance if you sell or refinance within 10 years.
      </p>
      {v.capped && (
        <small>
          *We only count help up to the costs shown. You won’t see cash back in this estimate. Your lender may
          still require money at closing.
        </small>
      )}
      {loan.price > mhdc.regular && (
        <small>
          This price is above the usual First Place limit. Ask if this address qualifies for an exception or
          for Next Step.
        </small>
      )}
      <details>
        <summary>
          What if I sell or refinance?
          <ChevronDown size={18} />
        </summary>
        <p>
          If you keep the original mortgage and live in the home for 10 years, the program can forgive the
          full second loan. After year 5, the balance drops each month by 1/60 of the original second loan.
        </p>
        <dl className="helpLedger">
          {[3, 7, 10].map((year) => (
            <div key={year}>
              <dt>After {year} years</dt>
              <dd>{money(remainingAid(v.second, year * 12))} remaining</dd>
            </div>
          ))}
        </dl>
        <small>
          Ask the company that collects your payments for the exact amount you’d owe. Selling early with First
          Place may also affect your federal taxes.
        </small>
      </details>
      <details>
        <summary>
          How we compare costs
          <ChevronDown size={18} />
        </summary>
        <p>
          This example uses a second loan equal to {100 * mhdc.fraction}% of your {money(v.principal)} main
          mortgage
          {v.fee > 0 ? ', including ' + money(v.fee) + ' in fees added to the loan' : ''}. That money helps
          cover the down payment and closing costs. You still borrow the same amount on your main mortgage.
        </p>
        <dl className="helpLedger">
          <div>
            <dt>Down payment</dt>
            <dd>{money(upfront.down)}</dd>
          </div>
          <div>
            <dt>Estimated closing costs</dt>
            <dd>{money(upfront.closing)}</dd>
          </div>
          {v.paid > 0 && (
            <div>
              <dt>Program fee at closing</dt>
              <dd>{money(v.upfront - Math.round(m.cash))}</dd>
            </div>
          )}
          <div>
            <dt>Possible assistance</dt>
            <dd>−{money(v.reduction)}</dd>
          </div>
          <div>
            <dt>Cash needed with help</dt>
            <dd>{money(v.after)}</dd>
          </div>
        </dl>
        <p>
          Both columns use a 30-year fixed rate and the same taxes, home insurance, HOA dues and closing
          costs.{' '}
          {v.type === 'Conventional'
            ? (loan.customRate
                ? 'The rate without help is the one you entered.'
                : 'The rate without help is Freddie Mac’s U.S. average for ' + formatDay(pmms.date) + '.') +
              ' Both use ' +
              money(v.monthlyFee) +
              '/mo for mortgage insurance.'
            : 'Both use your program fees including ' +
              money(v.monthlyFee) +
              '/mo for ' +
              (v.type === 'USDA Guaranteed' ? 'the annual fee.' : 'mortgage insurance.')}{' '}
          We assume the second loan has no monthly payment.
        </p>
        <small>
          We haven’t subtracted deposits or other credits. Ask for a written Loan Estimate for each option.
          Your lender must confirm eligibility, rates, fees and available funds.
        </small>
        <div className="helpSources">
          <a href={mhdc.manuals} target="_blank" rel="noreferrer">
            MHDC program rules
          </a>
          <a href={mhdc.limits} target="_blank" rel="noreferrer">
            2026 income and price limits
          </a>
          {!loan.customRate && v.type === 'Conventional' && (
            <a href={pmms.source} target="_blank" rel="noreferrer">
              Freddie Mac weekly rates
            </a>
          )}
        </div>
      </details>
    </>
  )
}

export function Assistance({
  loan,
  scope,
  initialType,
  office = false,
  editPath,
  children,
}: {
  loan: Loan
  scope: string
  initialType?: LoanType
  office?: boolean
  editPath?: string
  children?: ReactNode
}) {
  const [open, show] = useState(false)
  const [texting, text] = useState(false)
  const { remember, aidDraft, saveAid, active } = useJourney()
  const investment = active?.kind === kinds[4]
  const quote = aidDraft?.scope === scope && sameQuoteBasis(aidDraft.loan, loan) ? aidDraft.quote : newQuote()
  const update = (quote: ProgramQuote) => saveAid({ scope, loan, quote })
  const location = useLocation()
  const blocked = comparisonIssue(loan, investment)
  const { result, issue } = compareAid(loan, quote, investment)
  const close = () => {
    show(false)
    text(false)
  }
  const textButton = useRef<HTMLButtonElement>(null)
  function back() {
    text(false)
    requestAnimationFrame(() => textButton.current?.focus())
  }
  return (
    <>
      <button
        type="button"
        className={editPath ? 'btn gold compareLinkBtn' : 'helpTrigger'}
        aria-haspopup="dialog"
        onClick={() => {
          if (initialType && initialType !== quote.type) update(newQuote(initialType))
          show(true)
        }}
      >
        <HandCoins size={19} />
        {children ?? 'Compare down payment help'}
        <ArrowRight size={17} />
      </button>
      {open && (
        <Modal title={texting ? 'Text Russ' : 'Down payment help'} className="helpModal" close={close}>
          {texting ? (
            <TextRuss back={back} numbers={result && estimateText(loan.price, result)} />
          ) : (
            <div className="helpComparison">
              <div className="helpPrice">
                {money(loan.price)} home · {+loan.percent.toFixed(3)}% down · {loan.years} years
              </div>
              {!blocked && <QuoteFields quote={quote} update={update} base={estimate(loan).loan} />}
              {issue && (
                <p className="helpIssue" role="status">
                  {issue}
                </p>
              )}
              {result && <Results v={result} loan={loan} />}
              {!office && (
                <button ref={textButton} className="btn gold helpText" onClick={() => text(true)}>
                  <MessageCircle size={18} /> Text Russ about this
                </button>
              )}
              <HelpContacts />
              <div className="helpBottom">
                {editPath ? (
                  <Link className="lineLink" to={editPath}>
                    Edit price and costs
                  </Link>
                ) : (
                  <button className="lineLink" onClick={close}>
                    Back to calculator
                  </button>
                )}
                {!office && !editPath && (
                  <Link
                    className="lineLink"
                    to="/funding?goal=down-payment&from=calculator"
                    onClick={() =>
                      remember({ loan, scope, backTo: location.pathname + location.search + '#payment' })
                    }
                  >
                    See buying options
                  </Link>
                )}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
