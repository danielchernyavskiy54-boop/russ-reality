import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { money } from './data'
import { amountAt, estimate, type Loan } from './math'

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
      Fixed loan term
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
  loan: Loan
  change: (s: Loan) => void
  invest?: boolean
}) {
  return (
    <div className="downChoices" role="group" aria-label="Example down payment">
      {(invest ? [15, 20, 25, 30] : [3, 5, 10, 20]).map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={n === loan.percent}
          onClick={() => change(amountAt(loan, loan.price, n))}
        >
          {n}%
        </button>
      ))}
    </div>
  )
}

export function Costs({
  loan: s,
  change,
  plan = false,
  cash = false,
}: {
  loan: Loan
  change: (v: Loan) => void
  plan?: boolean
  cash?: boolean
}) {
  const field = (key: 'tax' | 'insurance' | 'mi' | 'hoa', name: string) => (
    <Dollars
      label={name}
      value={String(s[key])}
      placeholder="0"
      decimal
      onChange={(v) => change({ ...s, [key]: Number(v) })}
      max={1000000}
    />
  )
  return (
    <details className="assume">
      <summary>
        {plan ? 'Adjust these estimates' : 'Taxes, insurance, HOA & closing costs'}
        <ChevronDown size={19} />
      </summary>
      <div className="fields">
        {plan && !cash && (
          <>
            <Numeric
              label="Down payment (%)"
              max={99.999}
              value={s.percent}
              onChange={(v) => change(amountAt(s, s.price, v))}
            />
            <Numeric label="Interest rate (%)" value={s.rate} onChange={(rate) => change({ ...s, rate })} />
            <Term loan={s} change={change} />
          </>
        )}
        <Numeric
          label="Closing costs (% of price)"
          value={s.closing}
          onChange={(closing) => change({ ...s, closing })}
        />
        {field('tax', 'Annual property tax ($)')}
        {field('insurance', 'Annual home insurance ($)')}
        {!cash && s.percent < 20 && field('mi', 'Monthly mortgage insurance ($)')}
        {field('hoa', plan ? 'Example HOA ($/mo)' : 'Monthly HOA ($)')}
      </div>
      <p className="fine">
        Tax and insurance amounts are fixed examples. Replace them with a property tax bill and quotes.{' '}
        {plan && 'Each sample home uses its own HOA dues in the search. '}
        {!cash && 'This conventional example drops mortgage insurance at 20% down. Loan programs vary.'}
      </p>
      {!cash && (
        <a className="lineLink" href="https://www.freddiemac.com/pmms" target="_blank" rel="noreferrer">
          Check weekly rates at Freddie Mac
        </a>
      )}
    </details>
  )
}

export function PaymentLines({ loan: s, children }: { loan: Loan; children?: ReactNode }) {
  const m = estimate(s)
  const pieces: [string, number, string][] = [
    ['Principal & interest', m.pi, '#d6ae66'],
    ['Property tax', s.tax / 12, '#8ca59d'],
    ['Home insurance', s.insurance / 12, '#d4ceba'],
    ['Mortgage insurance', m.mi, '#cd865b'],
    ['HOA dues', s.hoa, '#8b94b7'],
  ]
  return (
    <div className="monthlyLines">
      <div className="paymentStripe" aria-hidden="true">
        {pieces.map(([k, v, color]) => (
          <span key={k} style={{ background: color, flex: v }} />
        ))}
      </div>
      <dl>
        {pieces.map(
          ([k, v, color]) =>
            (s.percent !== 100 || !['Principal & interest', 'Mortgage insurance'].includes(k)) && (
              <div key={k}>
                <dt>
                  <i style={{ background: color }} />
                  {k}
                </dt>
                <dd>{money(v)}</dd>
              </div>
            ),
        )}
      </dl>
      {children}
      <small>Rounded estimates. Utilities, repairs and maintenance are separate.</small>
    </div>
  )
}
export function loanLine(s: Loan) {
  return (
    (s.percent === 100
      ? 'Cash purchase'
      : +s.percent.toFixed(3) + '% down at ' + s.rate + '% for ' + s.years + ' years') +
    ' · ' +
    s.closing +
    '% closing costs'
  )
}
