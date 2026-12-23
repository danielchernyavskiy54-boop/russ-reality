import { useId, useState } from 'react'
import { dollarsAt, hasBase, percentageOf, readAmount } from './amounts'
import './units.css'

const dollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const cents = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const formatAmount = (value: number) =>
  (Number.isInteger(Math.round(value * 100) / 100) ? dollars : cents).format(value)
const percent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })
const usd = (v: number) => '$' + formatAmount(v)

type Props = {
  label: string
  value: string
  rate?: number
  base: number
  of: string
  onChange: (amount: string, rate?: number) => void
  missing?: string
  placeholder?: string
  monthly?: boolean
  automatic?: boolean
  required?: boolean
  max?: number
  maxRate?: number
}

export function UnitAmount({
  label,
  value,
  rate,
  base,
  of,
  onChange,
  missing,
  placeholder = 'Amount',
  monthly = false,
  automatic = false,
  required = false,
  max = 99999999,
  maxRate = 100,
}: Props) {
  const id = useId()
  // Follow new amounts from the breakdown until the visitor chooses a different view.
  const [preferRate, switchUnit] = useState<boolean | null>(null)
  const [edit, setEdit] = useState<string | null>(null)
  const [error, warn] = useState('')
  const available = hasBase(base)
  const canUseRate = available || rate !== undefined || !missing
  const asRate = (preferRate ?? rate !== undefined) && canUseRate
  const periods = monthly ? 12 : 1
  const pct = rate ?? percentageOf(value, base, periods)
  const rateText = pct === undefined ? '' : percent.format(pct)
  const amountText = value === '' ? '' : formatAmount(+value)
  const basis = ' of ' + of + (monthly ? ' per year' : '')
  const relation = rateText + '%' + basis
  const rounded = pct !== undefined && Math.abs(+dollarsAt(+pct.toFixed(4), base, periods) - +value) >= 0.005
  let hint = asRate ? 'Percentage' + basis : monthly ? 'Enter a monthly amount.' : 'Based on ' + of
  if (!available) hint = missing || 'Enter the price to switch between $ and %.'
  else if (value !== '') {
    hint = asRate
      ? relation + (rounded ? ' ≈ $' : ' = $') + amountText + (monthly ? '/mo' : '')
      : (rounded ? 'About ' : '') + relation
    if (automatic) hint = 'Auto · ' + hint
  }
  const showHint = value !== '' || rate !== undefined || asRate || monthly
  const unit = monthly ? (asRate ? 'annual percentage' : 'dollars per month') : asRate ? 'percent' : 'dollars'
  return (
    <div className="unitAmount">
      <label htmlFor={id}>
        {label}
        {monthly && (asRate ? ' (%/yr)' : ' ($/mo)')}
      </label>
      <div className="unitBar" title={!available ? missing : undefined}>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={label + ' in ' + unit}
          aria-describedby={id + '-hint'}
          aria-invalid={!!error}
          required={required}
          placeholder={asRate ? 'Percent' : placeholder}
          value={edit ?? (asRate ? rateText : amountText)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={() => {
            setEdit(null)
            if (asRate === (rate !== undefined)) switchUnit(null)
          }}
          onChange={(e) => {
            const raw = readAmount(e.target.value, asRate)
            if (raw === null || (asRate && +raw > maxRate)) {
              warn(
                asRate
                  ? 'Enter 0–' + maxRate + '% with up to 4 decimals.'
                  : 'Enter dollars and cents, like 1250.50.',
              )
              return
            }
            const next = asRate && raw !== '' ? dollarsAt(+raw, base, periods) : raw
            if (+next > max) {
              warn('Enter an amount up to ' + usd(max) + '.')
              return
            }
            warn('')
            switchUnit(asRate)
            setEdit(raw)
            onChange(next, asRate && raw !== '' ? +raw : undefined)
          }}
        />
        <div role="group" aria-label={label + ' units'}>
          {[false, true].map((isRate) => (
            <button
              type="button"
              key={String(isRate)}
              aria-label={label + (isRate ? ' as a percentage' : ' in dollars')}
              disabled={isRate && !canUseRate}
              aria-pressed={asRate === isRate}
              onClick={() => {
                switchUnit(isRate)
                setEdit(null)
                warn('')
              }}
            >
              {isRate ? '%' : '$'}
            </button>
          ))}
        </div>
      </div>
      <small
        id={id + '-hint'}
        className={showHint || error ? '' : 'unitHelp'}
        role={error ? 'alert' : undefined}
      >
        {error || hint}
      </small>
    </div>
  )
}
