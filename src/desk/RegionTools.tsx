import { useEffect, useRef, useState } from 'react'
import { addressOptions, confirmZip, zoneName } from './property'
import {
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  Check,
  ChevronRight,
  Copy,
  MapPin,
  Navigation,
  Plus,
  Route,
  Search,
  X,
} from 'lucide-react'
import { officeRequest, OfficeError } from '../officeApi'
import type { Point } from './scouting'
import {
  colors,
  degrees,
  driveTo,
  mapNames,
  parseLocation,
  pinKey,
  rentalMath,
  minCostParts,
  type Costs,
  type Inspection,
  type Journey,
  type LayerKey,
  type Pin,
  type Place,
  type MapInfo,
} from './region'

export const external = { target: '_blank', rel: 'noreferrer' }
export const ask = <T,>(request: object) => officeRequest<T>('scout/map', request)
export const why = (e: unknown) =>
  e instanceof OfficeError ? e.message : 'Couldn’t reach Scout. Check your connection and try again.'
export const cash = (n: number) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  })
export const cities: Pin[] = [
  { title: 'Springfield', point: [-93.291, 37.208] },
  { title: 'Nixa', point: [-93.2974, 37.0434] },
  { title: 'Ozark', point: [-93.206, 37.021] },
  { title: 'Joplin', point: [-94.513, 37.084] },
  { title: 'Branson', point: [-93.218, 36.644] },
  { title: 'West Plains', point: [-91.852, 36.729] },
].map((x) => ({
  ...x,
  point: x.point as Point,
  source: 'Town center',
  zoom: 12,
}))

export function Locate({ saved, select }: { saved: Pin[]; select: (p: Pin) => void }) {
  const [query, change] = useState('')
  const [opened, setOpen] = useState(false)
  const [result, setResult] = useState<Place[]>([])
  const [state, status] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const focus = useRef<HTMLDivElement>(null)
  const [active, highlight] = useState(-1)
  const text = query.trim()
  const location = parseLocation(text)
  const matches = saved.filter((p) => p.title.toLowerCase().includes(text.toLowerCase())).slice(0, 5)
  const options: Pin[] = location
    ? [{ point: location, source: 'Coordinates', title: degrees(location) }]
    : [...matches, ...(text ? result : cities)]
  const choose = (p: Pin) => {
    select(p)
    change('')
    setResult([])
    setOpen(false)
    input.current?.blur()
  }
  useEffect(() => {
    if (!opened || text.length < 2 || parseLocation(text)) return
    let live = true
    const timer = setTimeout(() => {
      addressOptions(text, (text) => ask<Place[]>({ kind: 'search', text }))
        .then((rows) => {
          if (!live) return
          setResult(rows)
          status(rows.length ? '' : 'No match. Try a nearby street or tap the map.')
        })
        .catch((e) => {
          if (live) status(why(e))
        })
    }, 275)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [text, opened])
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (e.target instanceof Node && !focus.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  useEffect(() => {
    if (active >= 0)
      focus.current?.querySelector('#rg-option-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const edit = (v: string) => {
    change(v)
    setResult([])
    highlight(-1)
    setOpen(true)
    status(v.trim().length >= 2 ? 'Searching…' : 'Type at least two letters.')
  }
  return (
    <div
      ref={focus}
      className="rg-locate"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <Search />
      <input
        ref={input}
        value={query}
        maxLength={100}
        role="combobox"
        autoComplete="off"
        autoCapitalize="words"
        aria-label="Search by address, city or coordinates"
        aria-expanded={opened}
        aria-controls="rg-suggestions"
        aria-autocomplete="list"
        aria-activedescendant={opened && active >= 0 ? 'rg-option-' + active : undefined}
        placeholder="Address, parcel, city or GPS"
        onChange={(e) => edit(e.target.value)}
        onFocus={() => {
          highlight(-1)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false)
            input.current?.blur()
          }
          if (e.key === 'Enter' && opened && options.length) {
            e.preventDefault()
            if (
              active < 0 &&
              (confirmZip(text, options[0]) || (options[0].source === 'Parcel map' && options.length > 1))
            )
              return
            choose(options[active] ?? options[0])
          }
          if (['ArrowDown', 'ArrowUp'].includes(e.key) && options.length) {
            e.preventDefault()
            setOpen(true)
            highlight((a) =>
              a < 0
                ? e.key === 'ArrowDown'
                  ? 0
                  : options.length - 1
                : (a + (e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length,
            )
          }
        }}
      />
      {query && (
        <button
          aria-label="Clear search"
          onClick={() => {
            edit('')
            input.current?.focus()
          }}
        >
          <X />
        </button>
      )}
      {opened && (
        <div id="rg-suggestions" role="listbox" aria-label="Places" className="rg-suggestions">
          {options.map((p, i) => (
            <button
              id={'rg-option-' + i}
              role="option"
              aria-selected={active === i}
              key={i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              <MapPin />
              <span>
                {p.title}
                <small>
                  {p.range
                    ? 'Street range ' + p.range + ' · No exact match'
                    : p.source === 'Parcel map'
                      ? 'Parcel map · pin inside lot'
                      : p.source}
                  {confirmZip(text, p) ? ' · Check ZIP code' : ''}
                </small>
              </span>
            </button>
          ))}
          {text && !options.length && <p role="status">{state}</p>}
        </div>
      )}
    </div>
  )
}

export function Checks({
  result,
  layer,
  toggle,
}: {
  result: Inspection
  layer: LayerKey | null
  toggle: (key: LayerKey | null) => void
}) {
  return (
    <div className="rg-readings">
      {result.layers.map((l) => (
        <div className="rg-layer" key={l.key}>
          <button aria-expanded={layer === l.key} onClick={() => toggle(layer === l.key ? null : l.key)}>
            <i style={{ background: l.available ? colors[l.key] : '#777' }} />
            <span>{mapNames[l.key]}</span>
            <b>
              {l.estimated && 'Estimated · '}
              {l.key === 'zone' && l.available
                ? l.description
                  ? l.description + ' (' + l.value + ')'
                  : zoneName(l.value, l.city || l.note.split(' ')[0])
                : l.value}
              {l.key === 'zone' && l.edition && <small>{l.edition}</small>}
            </b>
            <ChevronRight />
          </button>
          {layer === l.key && (
            <p>
              {l.note}
              {l.shapes.length ? ' Highlighted on the map.' : ''}
            </p>
          )}
        </div>
      ))}
      {result.terrain ? (
        <div className="rg-relief">
          <div className="rr-line">
            <span>Ground slope</span>
            <b>~{result.terrain.grade}%</b>
          </div>
          <small>
            {result.terrain.rise} ft from low to high across the sample. Grade uses 100 ft around the pin.
            Missouri lidar, {result.terrain.year}.
          </small>
        </div>
      ) : (
        <small>Ground slope unavailable here.</small>
      )}
      <small>
        Checked{' '}
        {new Date(result.asOf).toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
        })}
        . These checks cover the pin and nearby features. Confirm parcel lines and site conditions before
        relying on them.
      </small>
    </div>
  )
}

const labels = {
  price: 'Purchase price',
  repairs: 'Repairs',
  closing: 'Closing costs',
  rent: 'Monthly rent',
  expenses: 'Monthly expenses',
  loan: 'Loan payment',
}
export function Rental() {
  const [fields, change] = useState<Partial<Record<keyof Costs, string>>>({})
  const c = {} as Costs
  for (const k of minCostParts) c[k] = fields[k]?.trim() ? Number(fields[k].replaceAll(',', '')) : NaN
  const math = rentalMath(c)
  const invalid = minCostParts.some(
    (k) => fields[k] && (!Number.isFinite(c[k]) || c[k] < 0 || c[k] > 1e9 || (k === 'price' && !c[k])),
  )
  return (
    <div className="rg-block">
      <div className="rr-line">
        <h2>Rental estimate</h2>
        <button className="rr-link" onClick={() => change({})}>
          Reset
        </button>
      </div>
      <p>Use your own estimates. Enter 0 for costs you don’t expect.</p>
      <div className="rg-calculator">
        {minCostParts.map((k) => (
          <label key={k}>
            {labels[k]}
            <span>
              <i>$</i>
              <input
                type="text"
                inputMode="decimal"
                value={fields[k] ?? ''}
                placeholder="—"
                onChange={(e) => {
                  const raw = e.target.value.replace(/^\$/, '').replaceAll(',', '')
                  if (/^\d{0,10}(?:\.\d{0,2})?$/.test(raw)) change((old) => ({ ...old, [k]: raw }))
                }}
                onBlur={() => {
                  if (Number.isFinite(c[k]) && c[k] >= 0)
                    change((old) => ({
                      ...old,
                      [k]: c[k].toLocaleString('en-US', {
                        maximumFractionDigits: 2,
                      }),
                    }))
                }}
              />
            </span>
          </label>
        ))}
      </div>
      <small>
        Expenses include taxes, insurance, upkeep and a reserve for empty months. Enter monthly principal and
        interest separately under Loan payment.
      </small>
      {math ? (
        <div className="rg-math" aria-live="polite">
          <span>
            Monthly cash flow<b>{cash(math.monthly)}</b>
          </span>
          <div className="rr-line">
            Annual cash flow<b>{cash(math.annual)}</b>
          </div>
          <div className="rr-line">
            Total purchase and setup<b>{cash(math.basis)}</b>
          </div>
          <div className="rr-line">
            Yield before financing<b>{math.yieldPct.toFixed(1)}%</b>
          </div>
          <small>
            Cash flow is rent less expenses and debt payments. Yield divides annual rent less expenses by
            purchase, repairs and closing costs.
          </small>
        </div>
      ) : (
        <small aria-live="polite">
          {invalid
            ? 'Use a purchase price above zero and amounts up to $1 billion.'
            : 'Fill in all six amounts to see monthly cash flow and yield.'}
        </small>
      )}
      <small>This worksheet stays on this screen. Clear it before estimating another property.</small>
    </div>
  )
}

export type TripState = {
  points: Pin[]
  loop: boolean
  result: Journey | null
  requested?: Pin[]
}
export function Drive({
  state,
  set,
  pin,
  enabled,
  select,
  saved,
}: {
  state: TripState
  set: (state: TripState) => void
  pin: Pin
  enabled: boolean
  select: (pin: Pin) => void
  saved: Pin[]
}) {
  const { points, loop, result } = state
  const [busy, working] = useState(false)
  const [error, warn] = useState('')
  const canAdd = (p: Pin) => !points.some((v) => pinKey(v.point) === pinKey(p.point))
  const options = saved.filter(canAdd)
  const update = (points: Pin[], loop = state.loop) => {
    set({ points, loop, result: null })
    warn('')
  }
  const add = (p: Pin) => {
    if (p && canAdd(p) && points.length < 10) update([...points, p])
  }
  const move = (i: number, d: number) => {
    const next = points.slice()
    next.splice(i + d, 0, ...next.splice(i, 1))
    update(next)
  }
  const plan = async () => {
    working(true)
    warn('')
    try {
      const data = await ask<Journey>({
        kind: 'trip',
        points: points.map((p) => p.point),
        loop,
      })
      set({
        loop,
        result: data,
        requested: points,
        points: data.stops.map((i) => points[i]),
      })
    } catch (e) {
      warn(why(e))
    } finally {
      working(false)
    }
  }
  return (
    <div className="rg-block">
      <div className="rr-line">
        <h2>Plan a drive</h2>
        {points.length > 0 && (
          <button className="rr-link" disabled={busy} onClick={() => update([])}>
            Clear route
          </button>
        )}
      </div>
      {points.length < 10 && (
        <>
          <p>Select a pin or search for your next stop. The first stop is where you’ll start.</p>
          {!['Region', 'County', 'Census street'].includes(pin.source) && (
            <button className="rr-btn rg-add" disabled={busy || !canAdd(pin)} onClick={() => add(pin)}>
              {canAdd(pin) ? <Plus /> : <Check />}
              <span>
                {canAdd(pin) ? 'Add stop' : 'Added'} · {pin.title}
              </span>
            </button>
          )}
          {options.length > 0 && (
            <select
              aria-label="Add a saved stop"
              disabled={busy}
              value=""
              onChange={(e) => add(options[+e.target.value])}
            >
              <option disabled value="">
                Add a saved stop…
              </option>
              {options.map((p, i) => (
                <option key={i} value={i}>
                  {p.title}
                </option>
              ))}
            </select>
          )}
        </>
      )}
      {result && (
        <div className="rg-itinerary">
          <b>
            {result.miles} mi · {result.minutes} min
          </b>
          <small>
            Estimated driving time {loop ? 'including the return' : 'one way'}. No live traffic or stops
            included.
          </small>
        </div>
      )}
      <ol className="rg-stops">
        {points.map((p, i) => (
          <li key={pinKey(p.point)}>
            <button className="rg-stop" onClick={() => select({ ...p, zoom: 16 })}>
              <span>{i + 1}</span>
              <span>
                {p.title}
                <small>
                  {result
                    ? (i === 0
                        ? 'Start'
                        : result.legs[i - 1].miles +
                          ' mi · ' +
                          result.legs[i - 1].minutes +
                          ' min from last stop') +
                      (result.offsets[i] > 85 ? ' · Road ~' + result.offsets[i] + ' ft from pin' : '')
                    : degrees(p.point)}
                </small>
              </span>
            </button>
            {result ? (
              <a
                {...external}
                className="rr-icon"
                aria-label={'Directions to ' + p.title}
                title="Open directions"
                href={driveTo(p.point)}
              >
                <Navigation />
              </a>
            ) : (
              <>
                <button
                  aria-label={'Move stop ' + (i + 1) + ' up'}
                  disabled={busy || !i}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  aria-label={'Move stop ' + (i + 1) + ' down'}
                  disabled={busy || i === points.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </button>
              </>
            )}
            <button
              aria-label={'Remove stop ' + (i + 1)}
              disabled={busy}
              onClick={() => update(points.filter((_, j) => i !== j))}
            >
              <X />
            </button>
          </li>
        ))}
      </ol>
      {result && loop && (
        <a {...external} className="rr-link" href={driveTo(points[0].point)}>
          Return to start · {result.legs.at(-1)?.miles} mi <ArrowUpRight />
        </a>
      )}
      <div className="rr-choices rg-pair">
        {['One way', 'Round trip'].map((v, i) => (
          <button
            key={v}
            disabled={busy}
            aria-pressed={loop === !!i}
            onClick={() => {
              if (loop !== !!i) update(state.requested || points, !!i)
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <small>
        {loop ? 'Return to the first stop.' : 'Keep the first and last stops fixed.'} Scout orders the other
        stops by drive time.
      </small>
      {error && <p role="alert">{error}</p>}
      {result ? (
        <button className="rr-btn" onClick={() => update(points)}>
          Edit stop order
        </button>
      ) : (
        <button
          className="rr-btn gold"
          disabled={busy || points.length < 2 || !enabled}
          onClick={() => void plan()}
        >
          <Route />
          {busy ? 'Finding roads…' : enabled ? 'Plan route' : 'Routing unavailable'}
        </button>
      )}
      <small>
        Use 2–10 stops near public roads. Verify access and posted restrictions. Tap the arrows beside a
        planned stop for Google Maps.
      </small>
    </div>
  )
}

export function CopyPin({ pin, checks, title }: { pin: Pin; checks?: Inspection; title: string }) {
  const [message, say] = useState('')
  useEffect(() => say(''), [pin, checks, title])
  const copy = async () => {
    const text = [
      title,
      degrees(pin.point),
      ...(checks
        ? [
            'Map checks at pin · ' + checks.asOf.slice(0, 10),
            ...checks.layers.map(
              (r) =>
                mapNames[r.key] +
                ': ' +
                (r.estimated ? 'Estimated · ' : '') +
                r.value +
                (r.edition ? ' (' + r.edition + ')' : ''),
            ),
            checks.terrain ? 'Approximate slope: ' + checks.terrain.grade + '%' : '',
            'Verify boundaries, restrictions and conditions with the relevant agency.',
          ]
        : []),
    ]
      .filter(Boolean)
      .join('\n')
    try {
      await navigator.clipboard.writeText(text)
      say('Copied')
    } catch {
      say('Copy unavailable')
    }
  }
  return (
    <button className="rr-link" onClick={() => void copy()}>
      {message === 'Copied' ? <Check /> : <Copy />}
      {message || (checks ? 'Copy checks' : 'Copy pin')}
    </button>
  )
}

export function Sources({ info }: { info: MapInfo }) {
  return (
    <details className="rr-card rg-sources">
      <summary>Coverage and map sources</summary>
      {info.region && (
        <>
          <p>
            Across the map, Scout indexes {info.region.addresses.toLocaleString('en-US')} address points,{' '}
            {info.region.parcels.toLocaleString('en-US')} lot and parcel outlines and{' '}
            {info.region.buildings.toLocaleString('en-US')} building outlines. A property can have several
            addresses or buildings. Coverage varies by county.
          </p>
          <p>
            {info.region.withoutOutline.toLocaleString('en-US')} lots have no building outline inside or near
            the boundary. Some may be roads or other small strips of land. The map can’t tell you if a lot is
            vacant or buildable.
          </p>
          <p>
            City limits, townships, school districts and street ranges come from the{' '}
            <a
              {...external}
              href="https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html"
            >
              2026 Census TIGER/Line files
            </a>
            . A street range locates a section of road. A number in that range may have no actual address.
          </p>
          <p>
            Additional addresses from the{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=9f68847aa81447dcaba2c22ed8c7b180">
              City of West Plains
            </a>
            ,{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=34fd250b495446e3b0f65a87ddcd137a">
              Taney County GIS
            </a>{' '}
            and{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=b26cf09a686e4be4b1cb79af7738f138">
              Barry County Emergency Services
            </a>{' '}
            through MSDIS. City address maps for{' '}
            <a {...external} href="https://www.lebanonmissouri.org/366/Maps">
              Lebanon
            </a>{' '}
            and{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=62546e8b1c4b4956b4516df4fc2129b8">
              Monett
            </a>{' '}
            are from December 2026.
          </p>
          <p>
            Additional map lines from{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=fd64dd1089c64d1593b0369349b38834">
              Nixa
            </a>{' '}
            (2026),{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=ed071800fd024d8ea5c1e86974986170">
              West Plains
            </a>{' '}
            and{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=13d47ad84c84404a92daa11bf143b01c">
              Mountain Grove
            </a>{' '}
            (2023).{' '}
            <a
              {...external}
              href="https://www.joplingis.org/portal/home/item.html?id=ae4ac230d3eb4ddfa9ef524746028a73"
            >
              Newton County
            </a>{' '}
            (September 2026) and{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=b2f88534f3644dd28465254a7099a9be">
              McDonald County
            </a>{' '}
            (Pineville map, November 2024).{' '}
            <a {...external} href="https://www.arcgis.com/home/item.html?id=1d65335c7bc8435dbaabac28bbfa29a0">
              Monett
            </a>{' '}
            covers parts of Barry and Lawrence counties (late 2024).{' '}
            <a {...external} href="https://nevadamo.zoninghub.com/zoningmap.aspx">
              Nevada
            </a>{' '}
            covers part of Vernon County (December 2026). Check current lines with the county.
          </p>
          <p>
            <a
              {...external}
              href="https://www.epa.gov/ground-water-and-drinking-water/public-water-system-service-areas"
            >
              EPA community water areas
            </a>{' '}
            include reported boundaries and estimates. Confirm hookups with the utility. City maps show zoning
            and subdivisions where available. A single lot may cross a district line.
          </p>
          <p>
            Supplemental building outlines from{' '}
            <a {...external} href="https://gis-fema.hub.arcgis.com/pages/usa-structures-data">
              FEMA and Oak Ridge National Laboratory, USA Structures
            </a>{' '}
            (2018 and 2025). Scout omits overlapping outlines. A shape alone cannot establish occupancy.
          </p>
        </>
      )}
      <p>
        Southwest Missouri streets from{' '}
        <a {...external} href="https://www.openstreetmap.org/copyright">
          OpenStreetMap contributors
        </a>{' '}
        ({info.streets}, ODbL) via{' '}
        <a {...external} href="https://protomaps.com/">
          Protomaps
        </a>
        . MapLibre displays the map. OSRM plans drives on a local road snapshot. No live traffic or road
        closures.
      </p>
      <p>
        Search includes Springfield and Christian County address points plus regional OpenStreetMap names and
        addresses. Local index built {info.indexDate}.{' '}
        {info.addressRelease && (
          <>
            Additional addresses from the{' '}
            <a {...external} href="https://www.transportation.gov/gis/national-address-database">
              US DOT National Address Database
            </a>{' '}
            via{' '}
            <a {...external} href="https://docs.overturemaps.org/guides/addresses/">
              Overture Maps
            </a>{' '}
            ({info.addressRelease}).{' '}
          </>
        )}
        A marker does not establish ownership, vacancy, availability or legal access.
      </p>
      {info.directoryRelease && (
        <p>
          Additional street points from the{' '}
          <a
            {...external}
            href="https://github.com/openaddresses/openaddresses/blob/master/sources/us/mo/statewide.json"
          >
            Missouri address file
          </a>{' '}
          via OpenAddresses (February 2026) and the{' '}
          <a {...external} href="https://www.arcgis.com/home/item.html?id=73b17ad82c494c51896a1691683ef497">
            City of Joplin
          </a>{' '}
          (December 2026). Office contacts from the{' '}
          <a {...external} href="https://stc.mo.gov/directories/">
            Missouri State Tax Commission
          </a>
          ,{' '}
          <a {...external} href="https://www.morecorders.com/county-information">
            Recorders’ Association of Missouri
          </a>
          , local county offices,{' '}
          <a {...external} href="https://www.nixa.com/contact/">
            Nixa
          </a>
          ,{' '}
          <a {...external} href="https://www.joplinmo.gov/government/city-facilities/joplin-city-hall">
            Joplin
          </a>{' '}
          and{' '}
          <a {...external} href="https://www.bransonmo.gov/m/directory/department?did=17">
            Branson
          </a>
          . Business listings from{' '}
          <a {...external} href="https://docs.overturemaps.org/attribution/#places">
            Overture Maps Foundation and contributors
          </a>{' '}
          ({info.directoryRelease},{' '}
          <a {...external} href="https://cdla.dev/permissive-2-0/">
            CDLA Permissive 2.0
          </a>
          ), including modified data from Foursquare © 2024 Foursquare Labs, Inc. under{' '}
          <a {...external} href="https://www.apache.org/licenses/LICENSE-2.0">
            Apache 2.0
          </a>
          .
        </p>
      )}
      <p>
        <a {...external} href="https://msdis.missouri.edu/web-services/">
          MSDIS
        </a>{' '}
        imagery from Missouri’s statewide 2023–24 project and USDA NAIP 2020. Dates and detail vary. Missouri
        elevation samples are approximate.
      </p>
      {info.outlineRelease && (
        <p>
          Building outlines from{' '}
          <a {...external} href="https://docs.overturemaps.org/guides/buildings/">
            Overture Maps
          </a>{' '}
          ({info.outlineRelease}),{' '}
          <a {...external} href="https://github.com/microsoft/GlobalMLBuildingFootprints">
            Microsoft
          </a>{' '}
          and{' '}
          <a {...external} href="https://www.openstreetmap.org/copyright">
            © OpenStreetMap contributors
          </a>
          , licensed under{' '}
          <a {...external} href="https://opendatacommons.org/licenses/odbl/1-0/">
            ODbL 1.0
          </a>
          . Outlines can predate the release and may differ from the aerial photo.
        </p>
      )}
      <p>
        <a {...external} href="https://www.fema.gov/flood-maps/national-flood-hazard-layer">
          FEMA flood hazards
        </a>{' '}
        ·{' '}
        <a {...external} href="https://www.fws.gov/program/national-wetlands-inventory">
          U.S. Fish &amp; Wildlife wetlands
        </a>{' '}
        ·{' '}
        <a {...external} href="https://gis.dnr.mo.gov/host/rest/services/geology/sinkholes/MapServer">
          Missouri DNR sinkholes
        </a>{' '}
        ·{' '}
        <a {...external} href="https://www.nixa.com/map-room/">
          Nixa maps
        </a>{' '}
        ·{' '}
        <a {...external} href="https://maps.springfieldmo.gov/About.html">
          Springfield maps
        </a>
        .
      </p>
      <p>
        Property checks query public map services near this pin. A missing feature can mean limited data.
        External sites open only when you follow their links.
      </p>
      <p>
        <a
          {...external}
          href="https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/School/MapServer"
        >
          US Census school districts
        </a>{' '}
        are general boundaries. Confirm school assignment with the district.{' '}
        <a {...external} href="https://www.nixa.com/community-map/">
          Nixa property maps
        </a>{' '}
        and{' '}
        <a {...external} href="https://www.arcgis.com/home/item.html?id=649080d285ef45b7aa954b98324a4503">
          Springfield’s July 2023 parcel file
        </a>{' '}
        may differ from current county records.
      </p>
      <p>
        <a
          {...external}
          href="https://www.joplingis.org/portal/home/item.html?id=2a3e7ad15a8e4a6cb1481fa82d64b667"
        >
          Jasper County’s September 2026 parcels
        </a>{' '}
        come from the City of Joplin. Shortened street labels show the lot at the pin. An owner name requires
        a full address match.
      </p>
      <p>
        <a {...external} href="https://www.arcgis.com/home/item.html?id=7002789c164a4046b642d31f144f607f">
          Taney County’s December 2026 parcel map
        </a>{' '}
        is provided by the county GIS office through MSDIS. When one parcel and address match, Scout checks
        the published name using that parcel’s map ID. Confirm ownership with the county. Map lines are
        approximate.
      </p>
      <p>
        <a
          {...external}
          href="https://gis.mo.gov/arcgis/rest/services/BaseMap/county_boundary/FeatureServer/0"
        >
          County boundaries
        </a>{' '}
        from Missouri Department of Agriculture, Land Survey Program. Nearby addresses are reference points.
        Confirm them against county records.
      </p>
      <p>{info.springfield}</p>
      {info.notices && (
        <details>
          <summary>Software and font licenses</summary>
          <pre>{info.notices}</pre>
        </details>
      )}
    </details>
  )
}
