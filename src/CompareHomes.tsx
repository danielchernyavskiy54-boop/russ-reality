import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { paymentForHome, fitsLimits, budget } from './buyer'
import { loanLine } from './CostTools'
import { RateNote } from './CostSources'
import { type Home, photo, money, number } from './data'
import { useJourney } from './Journey'

export function CompareHomes({ items }: { items: Home[] }) {
  const { active, comparison, pick, standard } = useJourney()
  const first = items.find((h) => h.id === comparison[0]) ?? items[0]
  const second = items.find((h) => h.id === comparison[1] && h !== first) ?? items.find((h) => h !== first)
  if (!first || !second) return null
  const pair = [first, second]
  const estimates = pair.map((h) => paymentForHome(h, active ?? standard))
  const delta = Math.round(estimates[0].monthly) - Math.round(estimates[1].monthly)
  function change(i: number, id: string) {
    const next = pair.map((h) => h.id)
    if (next[1 - i] === id) next.reverse()
    else next[i] = id
    pick(next)
  }
  const data: [string, (h: Home, i: number) => string][] = [
    ['Price', (h) => money(h.price)],
    [
      active?.mode === 'Cash purchase' ? 'Monthly costs' : 'Est. per month',
      (_, i) => money(estimates[i].monthly),
    ],
    ['Cash upfront', (_, i) => money(estimates[i].cash)],
    ['HOA / month', (h) => money(h.hoa)],
    ['Bedrooms', (h) => String(h.beds)],
    ['Bathrooms', (h) => String(h.baths)],
    ['Living area', (h) => number(h.area) + ' sq ft'],
    ['Land', (h) => (h.land ? h.land + ' ac' : 'Shared')],
    ['Garage', (h) => (h.garage ? h.garage + (h.garage === 1 ? ' car' : ' cars') : 'None')],
  ]
  if (active && Number.isFinite(budget(active).cap))
    data.splice(3, 0, ['Your budget', (h) => (fitsLimits(active, h) ? 'Fits budget' : 'Over budget')])
  return (
    <section className="compareHomes" aria-label="Compare saved homes">
      <div className="pairTitle">
        <h2>Side by side</h2>
        <Link to="/plan" className="lineLink">
          {active ? 'Edit my plan' : 'Set my budget'}
        </Link>
      </div>
      <div className="pairPhotos">
        {pair.map((h, i) => (
          <div key={i}>
            <Link to={'/homes/' + h.id} state={{ backTo: '/saved' }}>
              <img src={photo(h)} alt={h.name + ' sample home'} />
              <span>
                {h.city}, MO <ArrowUpRight size={16} />
              </span>
            </Link>
            <select
              aria-label={i ? 'Second home' : 'First home'}
              value={h.id}
              onChange={(e) => change(i, e.target.value)}
            >
              {items.map((home) => (
                <option key={home.id} value={home.id}>
                  {home.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className="compareTotals">
        {delta === 0 ? (
          'Both cost about the same per month.'
        ) : (
          <>
            <b>{pair[delta < 0 ? 0 : 1].name}</b> costs about <b>{money(Math.abs(delta))} less per month.</b>
          </>
        )}
        <small>
          {active ? 'Your plan' : 'Example'} · {loanLine(estimates[0].terms, active?.terms)}
        </small>
        {estimates[0].terms.percent < 100 && <RateNote loan={estimates[0].terms} />}
      </div>
      <div className="pairData">
        <table>
          <thead>
            <tr>
              <th scope="col">Details</th>
              {pair.map((h) => (
                <th scope="col" key={h.id}>
                  {h.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map(([label, render]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {pair.map((h, i) => (
                  <td key={h.id}>{render(h, i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="fine">
        Monthly costs include property tax, insurance and each home’s association dues (HOA). Both estimates
        use the same settings for tax and insurance. Budget separately for utilities and upkeep.
      </p>
      <Link
        to="/contact?topic=Buying&from=saved"
        onClick={() => pick(pair.map((h) => h.id))}
        className="btn ink"
      >
        Compare homes with Russ <ArrowRight size={16} />
      </Link>
    </section>
  )
}
