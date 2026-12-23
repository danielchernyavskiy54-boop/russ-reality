import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { money } from './data'
import { useJourney } from './Journey'
import { assumptions, defaults, type Loan } from './math'
import type { PlanLoan } from './planCosts'
import { formatDay, surveyRate, surveyUrl, withRate } from './rates'

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

export function RateNote({ loan, change }: { loan: Loan; change?: (next: Loan) => void }) {
  const {
    market: { pmms },
    savedSurvey,
  } = useJourney()
  const rate = surveyRate(loan.years, pmms)
  const dated = <time dateTime={pmms.date}>{formatDay(pmms.date)}</time>
  return (
    <small className="rateNote">
      {loan.customRate ? (
        <>
          Using the rate you entered
          {change && (
            <>
              {' '}
              ·{' '}
              <button type="button" onClick={() => change(withRate({ ...loan, customRate: false }, pmms))}>
                {rate === null ? 'Use example rate' : 'Use ' + rate + '% U.S. average'}
                {rate !== null && savedSurvey && <> · {dated}</>}
              </button>
            </>
          )}
        </>
      ) : rate === null ? (
        'This rate is an example. Enter the rate your lender quoted for this loan length.'
      ) : (
        <>
          <Source href={surveyUrl}>Freddie Mac</Source> · {savedSurvey ? 'Saved ' : ''}U.S. average · {dated}
        </>
      )}
    </small>
  )
}

export function PaymentSources({ loan: s, children }: { loan: PlanLoan; children?: ReactNode }) {
  const {
    market: { pmms },
  } = useJourney()
  const rate = surveyRate(s.years, pmms)
  const cash = s.percent === 100
  return (
    <details className="costSources">
      <summary>
        {cash ? 'How we estimate ownership costs' : 'How we calculate your payment'}
        <ChevronDown size={18} />
      </summary>
      {children}
      <div className="sourceList">
        {!cash && (
          <div>
            <b>Principal and interest</b>
            <div>
              Principal pays back what you borrowed. Interest is what you pay to borrow it. This estimate uses{' '}
              {s.years * 12} monthly payments at {s.rate}% annual interest.{' '}
              {s.customRate
                ? 'You entered this rate.'
                : rate === null
                  ? 'This rate is an example. The survey covers 15- and 30-year loans.'
                  : 'Your lender’s offer may differ.'}
              {!s.customRate && rate !== null && (
                <>
                  {' '}
                  <Source href={surveyUrl}>
                    Freddie Mac · {s.years}-year U.S. average · {rate}% · {formatDay(pmms.date)}
                  </Source>
                </>
              )}
            </div>
          </div>
        )}
        <div>
          <b>Property tax</b>
          <div>
            {s.taxRate !== undefined ? (
              <>We use {s.taxRate}% of the price for the year, then divide by 12 for the monthly cost.</>
            ) : s.tax !== null ? (
              'We divide your yearly amount by 12 to show the monthly cost.'
            ) : (
              <>
                We use {assumptions.taxPercent}% of the price per year. This example uses{' '}
                <Source href="https://greenecountymo.gov/files/PDF/file.pdf?id=46234">
                  Greene County’s 2026 levies
                </Source>{' '}
                for Springfield district 105 and the{' '}
                <Source href="https://greenecountymo.gov/files/PDF/file.pdf?id=42233">
                  19% share of a home’s value used for taxes
                </Source>
                . Check the bill for this address. For a new build, ask if the bill includes the finished
                home.
              </>
            )}
          </div>
        </div>
        <div>
          <b>Home insurance</b>
          <div>
            {s.insuranceRate !== undefined ? (
              <>
                We use {s.insuranceRate}% of the price for the year, then divide by 12 for the monthly cost.
              </>
            ) : s.insurance !== null ? (
              'We divide your yearly amount by 12 to show the monthly cost.'
            ) : (
              <>
                Home insurance covers damage listed in your policy. We budget {assumptions.insurancePercent}%
                of the price per year or {money(assumptions.insuranceAllowance)}, whichever is higher.{' '}
                <Source href="https://insurance.mo.gov/sites/insurance/files/2024-11/2023%20Homeowners%20Insurance%20Report.pdf#page=58">
                  Missouri’s 2023 premium report
                </Source>{' '}
                helped us set that minimum. Replace it with a quote for this home.
              </>
            )}
          </div>
        </div>
        {!cash && (
          <div>
            <b>Mortgage insurance</b>
            <div>
              This protects your lender if you can’t repay the loan.{' '}
              {s.percent >= 20 ? (
                'This conventional loan estimate leaves it out at 20% down or more. FHA rules differ.'
              ) : s.miRate !== undefined ? (
                <>
                  We divide your yearly cost ({s.miRate}% of the loan) by 12. This example leaves it out at
                  20% down.
                </>
              ) : s.mi !== null ? (
                'We use your monthly amount below 20% down.'
              ) : (
                <>
                  Below 20% down we use {money((100000 * assumptions.miPercent) / 1200)} a month per $100,000
                  borrowed, the midpoint of{' '}
                  <Source href="https://myhome.freddiemac.com/buying/breaking-down-pmi">
                    Freddie Mac’s example range
                  </Source>
                  .
                </>
              )}
            </div>
          </div>
        )}
        <div>
          <b>HOA dues</b>
          <div>
            {s.hoa ? money(s.hoa) + ' a month in this estimate.' : 'This estimate includes no dues.'} Ask the
            homeowners association (HOA) what it charges and what the dues cover.
          </div>
        </div>
        <div>
          <b>Cash upfront</b>
          <div>
            Closing costs are the fees and other expenses you pay to complete the purchase. Your estimate
            includes{' '}
            {cash
              ? 'the full price'
              : s.fixedDown !== undefined
                ? money(s.fixedDown) + ' down'
                : +s.percent.toFixed(3) + '% down'}{' '}
            plus{' '}
            {s.fixedClosing !== undefined ? money(s.fixedClosing) : +s.closing.toFixed(4) + '% of the price'}{' '}
            for closing.{' '}
            {s.fixedClosing === undefined && s.closing === defaults.closing && !cash && (
              <>
                Our {defaults.closing}% estimate falls within the{' '}
                <Source href="https://www.consumerfinance.gov/owning-a-home/prepare/determine-your-down-payment/">
                  CFPB’s 2–5% range
                </Source>
                .
              </>
            )}
          </div>
        </div>
      </div>
    </details>
  )
}

export function ProceedsSources() {
  return (
    <details className="costSources">
      <summary>
        How we estimate what you keep <ChevronDown size={18} />
      </summary>
      <div className="sourceList">
        <div>
          <b>Sale price minus your costs</b>
          <div>
            We subtract your debts on the home, broker fees, closing costs and any buyer costs or repairs you
            cover. If the sale falls short, you may need to bring money to closing.
          </div>
        </div>
        <div>
          <b>Debts on the home</b>
          <div>
            A payoff includes interest and fees through closing day. It can be higher than the balance on your
            statement. Include other debts secured by the home, such as a second mortgage.{' '}
            <Source href="https://www.consumerfinance.gov/ask-cfpb/what-is-a-payoff-amount-and-is-it-the-same-as-my-current-balance-en-205/">
              CFPB payoff guide · Aug 2026
            </Source>
          </div>
        </div>
        <div>
          <b>Fees and closing costs</b>
          <div>
            Broker fees are negotiable. Use the fees in your agreement. For other closing costs, check your
            closing estimate and include your share of property taxes. Count each cost once.{' '}
            <Source href="https://myhome.freddiemac.com/selling/costs-of-selling">
              Freddie Mac’s selling cost guide
            </Source>
          </div>
        </div>
        <small>This estimate uses the amounts you enter.</small>
      </div>
    </details>
  )
}
