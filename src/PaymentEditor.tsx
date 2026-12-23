import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { readAmount } from './amounts'
import { money } from './data'
import { estimate } from './math'
import { Modal } from './ui'
import type { PlanLoan } from './planCosts'
import {
  editPayment,
  paymentNames,
  paymentUnits,
  paymentValue,
  restoreCost,
  type PaymentField,
  type PaymentUnit,
} from './paymentEdit'
import './paymentEdit.css'

const unitNames = { monthly: 'Monthly', yearly: 'Yearly', dollars: 'Dollars', percent: 'Percent' }
const amountText = (n: number, unit: PaymentUnit) => String(+n.toFixed(unit === 'percent' ? 4 : 2))

function instruction(field: PaymentField, unit: PaymentUnit, loan: PlanLoan) {
  if (unit === 'percent') {
    if (field === 'mi') return 'Enter the yearly cost as a percentage of the loan.'
    if (field === 'tax' || field === 'insurance')
      return 'Enter the yearly cost as a percentage of the home price.'
    return 'The percentage stays the same. The dollar amount changes with the home price.'
  }
  switch (field) {
    case 'monthly':
    case 'pi':
      if (loan.percent === 100)
        return 'We’ll find a home price that fits your monthly budget for taxes, insurance and dues.'
      return (
        (field === 'pi'
          ? 'Enter just the loan payment, before taxes, insurance and dues. '
          : 'Enter your total monthly budget, including taxes, insurance and dues. ') +
        'We’ll adjust the price using ' +
        (loan.fixedDown !== undefined ? money(loan.fixedDown) : +loan.percent.toFixed(3) + '%') +
        ' down, ' +
        loan.rate +
        '% interest over ' +
        loan.years +
        ' years.'
      )
    case 'cash':
      return loan.percent === 100
        ? 'We’ll subtract closing costs from your cash budget to find the home price.'
        : 'After ' +
            money(estimate(loan).closing) +
            ' in closing costs, the rest goes toward your down payment.'
    case 'loan':
      return 'The price stays the same. Borrowing more lowers your down payment.'
    case 'mi':
      return 'Use your lender’s mortgage insurance quote. This example includes it only below 20% down.'
    case 'down':
    case 'closing':
      return 'This amount stays fixed when the price changes.'
    case 'price':
      return 'Enter the full price of the home. We’ll add closing costs.'
    case 'tax':
      return 'Use the tax bill for this address. For a new build, check that it covers the finished house.'
    case 'insurance':
      return 'Enter the cost to insure this home. Choose Yearly if your quote covers a full year.'
    case 'hoa':
      return 'Use the homeowners association fee. Enter zero if there are no dues.'
  }
}

export function PaymentEditor({
  loan,
  field,
  apply,
  close,
}: {
  loan: PlanLoan
  field: PaymentField
  apply: (next: PlanLoan) => void
  close: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const units = paymentUnits(field)
  const [unit, setUnit] = useState<PaymentUnit>(units[0])
  // A unit switch only changes the display. Keep the last typed value at
  // its original precision, including bills that do not divide evenly by 12.
  const [entry, setEntry] = useState<{ raw: string; unit: PaymentUnit } | null>(null)
  const amount = entry && readAmount(entry.raw, entry.unit === 'percent')
  const result = !entry
    ? loan
    : amount === null
      ? entry.unit === 'percent'
        ? 'Use a percentage with up to four decimals.'
        : 'Enter dollars and cents, like 105.50.'
      : amount === ''
        ? 'Enter an amount.'
        : editPayment(loan, field, entry.unit, Number(amount))
  const error = typeof result === 'string' ? result : ''
  const next = typeof result === 'string' ? loan : result
  const value = entry && unit === entry.unit ? entry.raw : amountText(paymentValue(next, field, unit), unit)
  const original = estimate(loan)
  const preview = estimate(next)
  const changePrice = field === 'monthly' || field === 'pi' || (field === 'cash' && loan.percent === 100)
  const changeDown = !changePrice && (field === 'loan' || field === 'cash')
  const automatic =
    (field === 'tax' || field === 'insurance' || field === 'mi') && loan[field] !== null
      ? restoreCost(loan, field)
      : null
  const percent = unit === 'percent'
  const label = paymentNames[field]
  const annual = field === 'mi' || field === 'tax' || field === 'insurance'

  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [unit])

  // A mobile keyboard can cover the bottom of a native dialog without
  // changing the layout viewport. Keep the actions inside the visible area.
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const dialog = input.current?.closest('dialog')
    if (!viewport || !dialog) return
    function sizeEditor() {
      if (!viewport || !dialog) return
      dialog.classList.toggle('keyboardOpen', viewport.height < window.innerHeight - 100)
      dialog.style.setProperty('--editor-height', Math.max(1, viewport.height - 12) + 'px')
      dialog.style.setProperty('--editor-top', viewport.offsetTop + 'px')
    }
    sizeEditor()
    viewport.addEventListener('resize', sizeEditor)
    viewport.addEventListener('scroll', sizeEditor)
    return () => {
      viewport.removeEventListener('resize', sizeEditor)
      viewport.removeEventListener('scroll', sizeEditor)
    }
  }, [])

  function comparison(name: string, before: number, after: number) {
    return (
      <div>
        <span>{name}</span>
        {money(before) !== money(after) && (
          <span className="wasAmount">
            {money(before)} <ArrowRight size={14} aria-label="to" />
          </span>
        )}
        <strong>{money(after)}</strong>
      </div>
    )
  }

  return (
    <Modal title={label} className="paymentEditor" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (entry && typeof result !== 'string') apply(result)
        }}
      >
        {units.length > 1 && (
          <div className="paymentUnits" role="group" aria-label={label + ' units'}>
            {units.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={unit === option}
                onClick={() => {
                  if (error) setEntry(null)
                  setUnit(option)
                }}
              >
                {option === 'percent' ? (annual ? '% / year' : '% of price') : unitNames[option]}
              </button>
            ))}
          </div>
        )}
        <label className="paymentEntry">
          {!percent && <span aria-hidden="true">$</span>}
          <input
            ref={input}
            type="text"
            inputMode={field === 'price' ? 'numeric' : 'decimal'}
            autoComplete="off"
            enterKeyHint="done"
            aria-label={
              label +
              ' in ' +
              unitNames[unit].toLowerCase() +
              (unit === 'monthly' || unit === 'yearly' ? ' dollars' : '')
            }
            aria-invalid={!!error}
            aria-describedby="paymentInstruction"
            value={value}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setEntry({ raw: e.target.value, unit })}
          />
          <span aria-hidden="true">
            {percent ? '%' : unit === 'monthly' ? '/ month' : unit === 'yearly' ? '/ year' : ''}
          </span>
        </label>
        <p id="paymentInstruction" role={error ? 'alert' : undefined}>
          {error ||
            (entry && entry.unit !== unit && (entry.unit === 'percent' || percent)
              ? entry.unit === 'percent'
                ? 'We’ll keep your percentage and update the dollars as you change the ' +
                  (field === 'mi' ? 'loan amount.' : 'home price.')
                : 'Your dollar amount stays fixed. Enter a percentage to have it change with the ' +
                  (field === 'mi' ? 'loan.' : 'price.')
              : instruction(field, unit, loan))}
        </p>
        <div className="paymentPreview" aria-live="polite" aria-atomic="true">
          {(annual || field === 'hoa') &&
            unit !== 'monthly' &&
            comparison(
              'Monthly cost',
              paymentValue(loan, field, 'monthly'),
              paymentValue(next, field, 'monthly'),
            )}
          {changePrice && comparison('Home price', loan.price, next.price)}
          {changeDown && comparison('Down payment', original.down, preview.down)}
          {comparison('Monthly total', original.monthly, preview.monthly)}
          {(changePrice || changeDown || field === 'down' || field === 'closing' || field === 'price') &&
            comparison('Upfront cash', original.cash, preview.cash)}
        </div>
        <button className="btn gold" type="submit" disabled={!entry || !!error}>
          Apply change
        </button>
        {automatic && (
          <button className="restoreCost" type="button" onClick={() => apply(automatic)}>
            <RotateCcw size={15} /> Use estimate · {money(paymentValue(automatic, field, 'monthly'))}/mo
          </button>
        )}
      </form>
    </Modal>
  )
}
