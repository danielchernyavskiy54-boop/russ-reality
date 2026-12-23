import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { money } from './data'
import { UnitAmount } from './UnitAmount'
import { planAmounts, planLoanAt, type PlanLoan } from './planCosts'
import { RateNote } from './CostSources'
import { paymentNames } from './paymentEdit'
import { amountAt, estimate, paymentBreakdown, upfrontBreakdown, type Loan } from './math'

// While editing, leave the caret and any incomplete decimal alone. Show
// thousands separators on blur so a missing zero is easy to catch.
export function Dollars({
  label,
  value,
  onChange,
  placeholder = 'Enter amount',
  max = 99999999,
  decimal = false,
}: {
  label: string
  value: string
  onChange: (s: string) => void
  placeholder?: string
  max?: number
  decimal?: boolean
}) {
  const [edit, setEdit] = useState<string | null>(null)
  const [error, warn] = useState(false)
  const shown =
    edit ?? (value !== '' ? Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '')
  return (
    <label className="moneyInput">
      {label}
      <span>
        <span aria-hidden="true">$</span>
        <input
          autoComplete="off"
          aria-invalid={error}
          inputMode={decimal ? 'decimal' : 'numeric'}
          type="text"
          value={shown}
          placeholder={placeholder}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => setEdit(null)}
          onChange={(e) => {
            const raw = e.target.value.replace(/[,\s$]/g, '')
            if ((decimal ? /^\d+(?:\.\d{0,2})?$|^$/ : /^\d*$/).test(raw) && Number(raw) <= max) {
              setEdit(raw)
              onChange(raw)
              warn(false)
            } else warn(true)
          }}
        />
      </span>
      {error && (
        <small role="alert">
          Amount unchanged. Enter {decimal ? 'a dollar amount' : 'whole dollars'} up to {money(max)}.
        </small>
      )}
    </label>
  )
}
export function Numeric({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  suffix = '%',
  places = 3,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  suffix?: string
  places?: number
}) {
  const [edit, setEdit] = useState<string | null>(null)
  const [error, warn] = useState(false)
  const formatted = +value.toFixed(places)
  return (
    <label className="numInput">
      {label}
      <span>
        <input
          type="number"
          aria-invalid={error}
          step="any"
          min={min}
          max={max}
          inputMode="decimal"
          value={edit ?? formatted}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const raw = e.target.value
            if (+raw < min || +raw > max || !Number.isFinite(+raw)) {
              warn(true)
              setEdit(null)
              return
            }
            warn(false)
            setEdit(raw)
            onChange(raw === '' ? min : Number((+raw).toFixed(places)))
          }}
          onBlur={() => setEdit(null)}
        />
        <span aria-hidden="true">{suffix}</span>
      </span>
      {error && (
        <small role="alert">
          Value unchanged. Enter {min}–{max}.
        </small>
      )}
    </label>
  )
}

export function Term({ loan, change }: { loan: Loan; change: (s: Loan) => void }) {
  return (
    <label>
      Loan length (fixed rate)
      <select value={loan.years} onChange={(e) => change({ ...loan, years: Number(e.target.value) })}>
        {[10, 15, 20, 25, 30].map((y) => (
          <option key={y} value={y}>
            {y} years
          </option>
        ))}
      </select>
    </label>
  )
}
export function DownChoices({
  loan,
  change,
  invest = false,
}: {
  loan: PlanLoan
  change: (s: PlanLoan) => void
  invest?: boolean
}) {
  return (
    <div className="downChoices" role="group" aria-label="Example down payment">
      {(invest ? [15, 20, 25, 30] : [3, 5, 10, 20]).map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={loan.fixedDown === undefined && n === loan.percent}
          onClick={() => {
            const { fixedDown, ...terms } = loan
            change(amountAt(terms, terms.price, n))
          }}
        >
          {n}%
        </button>
      ))}
    </div>
  )
}

export function Costs({
  loan: s,
  price = s.price,
  change,
  plan = false,
  cash = false,
  children,
}: {
  loan: PlanLoan
  price?: number
  change: (v: PlanLoan) => void
  plan?: boolean
  cash?: boolean
  children?: ReactNode
}) {
  const resolved = plan ? planLoanAt(s, price, cash) : s
  const m = estimate(resolved)
  const values = { tax: m.annualTax, insurance: m.annualInsurance, mi: m.mi, hoa: s.hoa }
  const includeMi = !cash && resolved.percent < 20
  const custom = resolved.tax !== null || resolved.insurance !== null || (includeMi && resolved.mi !== null)
  const field = (key: 'tax' | 'insurance' | 'mi' | 'hoa', name: string) => {
    if (key !== 'hoa') {
      const rateKey = ({ tax: 'taxRate', insurance: 'insuranceRate', mi: 'miRate' } as const)[key]
      return (
        <UnitAmount
          label={key === 'mi' ? 'Mortgage insurance' : name}
          automatic={resolved[key] === null}
          value={String(resolved[key] ?? values[key])}
          rate={s[rateKey]}
          base={key === 'mi' ? m.loan : price}
          of={key === 'mi' ? 'loan' : 'home price'}
          monthly={key === 'mi'}
          max={1000000}
          placeholder="Auto"
          onChange={(value, rate) =>
            change({ ...s, [key]: value === '' || rate !== undefined ? null : +value, [rateKey]: rate })
          }
        />
      )
    }
    return (
      <Dollars
        label={name}
        value={String(s.hoa)}
        placeholder="0"
        decimal
        onChange={(v) => change({ ...s, hoa: Number(v) })}
        max={1000000}
      />
    )
  }
  return (
    <details className="assume">
      <summary>
        {children
          ? 'View and adjust costs'
          : plan
            ? 'Edit cost estimates'
            : 'Taxes, insurance, HOA & closing costs'}
        <ChevronDown size={19} />
      </summary>
      {children}
      <div className="fields">
        {plan && !cash && (
          <>
            <UnitAmount
              label="Down payment"
              maxRate={99.999}
              base={price}
              of="home price"
              value={String(s.fixedDown ?? m.down)}
              rate={s.fixedDown === undefined ? s.percent : undefined}
              onChange={(amount, rate) =>
                change({
                  ...s,
                  fixedDown: rate === undefined && amount !== '' ? +amount : undefined,
                  percent: rate ?? 0,
                })
              }
            />
            <Numeric
              label="Interest rate (%)"
              value={s.rate}
              onChange={(rate) => change({ ...s, rate, customRate: true })}
            />
            <Term loan={s} change={change} />
          </>
        )}
        <UnitAmount
          label="Closing costs"
          base={price}
          of="home price"
          value={String(s.fixedClosing ?? m.closing)}
          rate={s.fixedClosing === undefined ? s.closing : undefined}
          onChange={(amount, rate) =>
            change({
              ...s,
              fixedClosing: rate === undefined && amount !== '' ? +amount : undefined,
              closing: rate ?? 0,
            })
          }
        />
        {field('tax', 'Annual property tax')}
        {field('insurance', 'Annual home insurance')}
        {includeMi && field('mi', 'Monthly mortgage insurance')}
        {field('hoa', plan ? 'Est. HOA dues ($/mo)' : 'HOA dues ($/mo)')}
      </div>
      {custom && (
        <button
          className="lineLink"
          type="button"
          onClick={() => {
            const { taxRate, insuranceRate, miRate, ...terms } = s
            change({ ...terms, tax: null, insurance: null, mi: null })
          }}
        >
          Use estimated taxes and insurance
        </button>
      )}
      <p className="fine">
        Enter dollars for a fixed amount. Choose % to let the cost change with the price or loan. Clear a tax
        or insurance field to restore the estimate.
      </p>
      {plan && !cash && !children && <RateNote loan={s} change={change} />}
      {plan && (
        <p className="fine">Search results use the homeowners association (HOA) dues for each home.</p>
      )}
    </details>
  )
}

type MonthlyField = 'pi' | 'tax' | 'insurance' | 'mi' | 'hoa'
export function PaymentLines({
  loan: s,
  children,
  editAmount,
}: {
  loan: Loan
  children?: ReactNode
  editAmount?: (field: MonthlyField, amount: number) => ReactNode
}) {
  const m = estimate(s)
  const parts = paymentBreakdown(m)
  const pieces: [MonthlyField, string][] = [
    ['pi', '#d6ae66'],
    ['tax', '#8ca59d'],
    ['insurance', '#d4ceba'],
    ['mi', '#cd865b'],
    ['hoa', '#8b94b7'],
  ]
  return (
    <div className="monthlyLines">
      <div className="paymentStripe" aria-hidden="true">
        {pieces.map(([key, color]) => (
          <span key={key} style={{ background: color, flex: parts[key] }} />
        ))}
      </div>
      <dl>
        {pieces.map(([key, color]) => {
          if (s.percent === 100 && (key === 'pi' || key === 'mi')) return null
          const off = key === 'mi' && s.percent >= 20
          return (
            <div key={key}>
              <dt>
                <i style={{ background: color }} />
                {off && editAmount ? (
                  <span>
                    Mortgage insurance<small>None in this example at 20% down or more</small>
                  </span>
                ) : (
                  paymentNames[key]
                )}
              </dt>
              <dd>{editAmount && !off ? editAmount(key, parts[key]) : money(parts[key])}</dd>
            </div>
          )
        })}
      </dl>
      {children}
      {m.loan > 0 && parts.pi > 0 && (
        <small className="firstPayment">
          In the first month, {money(parts.pi)} goes to the loan. Of that, {money(parts.principal)} pays down
          the {money(upfrontBreakdown(m).loan)} you borrowed and {money(parts.interest)} goes to interest.
          {s.rate > 0 && ' Over time, more of each payment pays down the loan.'}
        </small>
      )}
      <small>Amounts are rounded. Budget separately for utilities, repairs and upkeep.</small>
    </div>
  )
}
export function loanLine(s: Loan, input: PlanLoan = s) {
  const { down, closing } = planAmounts(input)
  return (
    (s.percent === 100
      ? 'Cash purchase'
      : down + ' down · ' + s.rate + '% interest · ' + s.years + ' years') +
    ' · ' +
    closing +
    ' closing costs'
  )
}
