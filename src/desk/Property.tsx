import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ChevronRight,
  FileText,
  MapPin,
  MapPinned,
  Search,
  X,
  Landmark,
  Layers,
  Phone,
  Mail,
} from 'lucide-react'
import { phoneText, useDesk } from './shared'
import PropertyName from './PropertyName'
import { Copy, offices } from './SiteResearch'
import { ask, external, Sources, why } from './RegionTools'
import { months, draftFor, type Atlas, type Point, type ScoutDraft } from './scouting'
import {
  bounds,
  degrees,
  mapEditions,
  driveTo,
  lotDraft,
  parseLocation,
  pinKey,
  pinOf,
  rounded,
  streetView,
  type Inspection,
  type Pin,
  type MapInfo,
  type PropertyFacts,
  type ListedOffice,
  type LayerRead,
} from './region'
import { emptyNotes } from './research'
import { photoTiles, projectPoint } from './mapMotion'
import {
  addressChoice,
  addressOptions,
  confirmZip,
  cityLimits,
  comma,
  dateLabel,
  factsFor,
  lookupLinks,
  savedAt,
  zoneName,
  countyPortal,
  countyTaxLookup,
  contactBlocked,
  relatedLeads,
  officePhone,
  siteAddress,
  sizeLabel,
  sourceName,
  webAddress,
} from './property'
import './property.css'

type Props = {
  atlas: Atlas
  request?: { pin: Pin; data?: Inspection }
  areaMap: (pin?: Pin, data?: Inspection) => void
}
type Result = {
  pin: Pin
  data?: Inspection
  error?: string
  county?: string | null
}
const example = '715 W Mt Vernon St, Nixa MO 65714'
const pointPin = (point: Point): Pin => ({
  title: degrees(point),
  point,
  source: 'Coordinates',
  zoom: 17,
})
const indexedChoices = (text: string) =>
  ask<Pin[]>({ kind: 'search', text }).then((rows) =>
    rows.filter((p) => (p.zoom === 17 && /^\d/.test(p.title)) || p.source === 'Census street'),
  )

function AddressSearch({
  select,
  reset,
  current,
  areaMap,
}: {
  select: (p: Pin) => void
  reset: () => void
  current?: Pin
  areaMap: Props['areaMap']
}) {
  const [text, set] = useState('')
  const [response, answer] = useState<{
    text: string
    rows: Pin[]
    error?: string
  }>()
  const [typing, edit] = useState(false)
  const { open } = useDesk()
  const [active, highlight] = useState(-1)
  const [submitted, submit] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const key = text.trim()
  const ready = response?.text === key ? response : undefined
  const options = ready?.rows || []
  const point = parseLocation(key)
  const parcelQuery = !point && /^\d[\d .-]+\d$/.test(key) && key.replace(/\D/g, '').length >= 8
  const valid = !!point || (/^\d/.test(key) && /[a-z]/i.test(key) && key.length >= 4) || parcelQuery
  const choose = (p: Pin) => {
    edit(false)
    set('')
    answer(undefined)
    submit(false)
    highlight(-1)
    input.current?.blur()
    if (p.source === 'Census street') areaMap(p)
    else select(p)
  }
  useEffect(() => {
    if (!typing || !key || !valid || ready || parseLocation(key)) return
    let fresh = true
    const timer = window.setTimeout(
      () => {
        void addressOptions(key, indexedChoices)
          .then((rows) => {
            if (fresh) answer({ text: key, rows })
          })
          .catch((e) => {
            if (fresh) answer({ text: key, rows: [], error: why(e) })
          })
      },
      submitted ? 0 : 260,
    )
    return () => {
      fresh = false
      window.clearTimeout(timer)
    }
  }, [key, ready, typing, valid, submitted])
  useEffect(() => {
    if (!typing || !submitted || !ready || ready.error) return
    const p = addressChoice(key, ready.rows)
    if (p) choose(p)
  }, [ready, submitted, typing, key])
  const find = (e: FormEvent) => {
    e.preventDefault()
    if (!key) {
      input.current?.focus()
      return
    }
    if (point) return choose(pointPin(point))
    if (active >= 0 && options[active]) return choose(options[active])
    if (ready?.error) answer(undefined)
    edit(true)
    submit(true)
  }
  const update = (s: string) => {
    set(s)
    edit(true)
    highlight(-1)
    answer(undefined)
    submit(false)
  }
  const showList = typing && options.length > 0
  return (
    <div className={'sp-search rr-card' + (current ? ' compact' : '')}>
      {!current && (
        <div className="sp-intro">
          <h2>Look up a property</h2>
          <p>Enter the address and city, or paste a parcel number.</p>
        </div>
      )}
      <form onSubmit={find} className="sp-form" role="search" aria-label="Property search">
        <div className="sp-entry">
          <Search aria-hidden="true" />
          <input
            ref={input}
            role="combobox"
            aria-label="Street address and city"
            name="scout-location"
            aria-autocomplete="list"
            aria-expanded={showList}
            aria-controls="sp-matches"
            aria-activedescendant={showList && active >= 0 ? 'sp-choice-' + active : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            maxLength={100}
            placeholder={current ? 'New address' : 'Street address, city'}
            value={text}
            onChange={(e) => update(e.target.value)}
            onFocus={() => edit(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                edit(false)
                submit(false)
                highlight(-1)
                input.current?.blur()
              }
              if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
                e.preventDefault()
                edit(true)
                highlight((i) =>
                  i < 0
                    ? e.key === 'ArrowDown'
                      ? 0
                      : options.length - 1
                    : (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length,
                )
              }
            }}
          />
          {text && (
            <button
              type="button"
              aria-label="Clear address"
              onClick={() => {
                update('')
                input.current?.focus()
              }}
            >
              <X />
            </button>
          )}
        </div>
        <button className="rr-btn gold" type="submit">
          Look up
        </button>
      </form>
      {typing && key && (
        <div className="sp-response">
          {valid && !ready && !point && <p role="status">Finding addresses…</p>}
          {point && (
            <button className="rr-link" onClick={() => choose(pointPin(point))}>
              Check this pin <ChevronRight />
            </button>
          )}
          {!valid && (submitted || key.length >= 4) && (
            <p role="status">
              Start with the house number and street, then add the city. For land without an address,{' '}
              <button className="rr-link" onClick={() => areaMap()}>
                use the map
              </button>
              .
            </p>
          )}
          {ready?.error && <p role="alert">{ready.error} Press Look up to retry.</p>}
          {ready && !ready.error && !options.length && (
            <div role="status">
              <b>{parcelQuery ? 'No parcel match' : 'No address match'}</b>
              <p>
                {parcelQuery
                  ? 'Include leading zeros. Some counties have no searchable parcel numbers yet. Try the street address or map.'
                  : 'Check the city and street direction, such as N or S. New addresses can take time to appear.'}
              </p>
              <div className="sp-links">
                <button className="rr-link" onClick={() => areaMap()}>
                  <MapPinned /> Place a pin on the map
                </button>
                <button
                  className="rr-link"
                  onClick={() =>
                    open({
                      kind: 'site',
                      draft: {
                        ...draftFor(),
                        title: key,
                        step: 'Check county records',
                      },
                    })
                  }
                >
                  Save address only <Bookmark />
                </button>
                <Copy key={key} value={key} label="Copy address" />
                <a {...external} className="rr-link" href={lookupLinks.assessors}>
                  Find county records <ArrowUpRight />
                </a>
              </div>
            </div>
          )}
          {showList && (
            <p role="status">
              {options[0]?.source === 'Parcel map'
                ? 'Check the county, then select the lot. The pin is inside its boundaries.'
                : options[0]?.range
                  ? 'No exact match. Select a street range to see the block on the map.'
                  : options.length > 1
                    ? 'Choose the correct address'
                    : 'Check the address, then select it'}
            </p>
          )}
        </div>
      )}
      <div
        id="sp-matches"
        role="listbox"
        aria-label="Matching addresses"
        hidden={!showList}
        className="sp-list"
      >
        {options.map((p, i) => (
          <button
            key={p.title + pinKey(p.point)}
            id={'sp-choice-' + i}
            role="option"
            aria-selected={active === i}
            onClick={() => choose(p)}
          >
            <MapPin />
            <span>
              {p.title}
              <small>
                {p.range ? 'Street range ' + p.range + ' · Approximate' : sourceName(p.source)}
                {confirmZip(key, p) ? ' · Check ZIP code' : ''}
                {options.some((other) => other !== p && other.title === p.title)
                  ? ' · ' + degrees(p.point)
                  : ''}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      {!current && !key && (
        <div className="sp-links sp-example">
          <button
            className="rr-link"
            onClick={() => {
              update(example)
              submit(true)
            }}
          >
            Try Nixa City Hall <ChevronRight />
          </button>
          <button className="rr-link" onClick={() => areaMap()}>
            Pick a spot on the map <MapPinned />
          </button>
        </div>
      )}
      {current && !text && (
        <button
          className="rr-link sp-close"
          onClick={() => {
            update('')
            reset()
            input.current?.focus()
          }}
          aria-label="Close report"
        >
          <span>Close report</span> <X />
        </button>
      )}
    </div>
  )
}

function AerialPreview({
  pin,
  view,
  year,
  outline,
}: {
  pin: Pin
  view: () => void
  year: 'prior' | 'recent'
  outline?: Point[][]
}) {
  const preview = useRef<HTMLButtonElement>(null)
  const [[width, height], setSize] = useState<[number, number]>([0, 0])
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(() => new Set<string>())
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width && height) setSize([Math.ceil(width), Math.ceil(height)])
    })
    if (preview.current) observer.observe(preview.current)
    return () => observer.disconnect()
  }, [])
  const zoom = 17
  const center = pin.point
  const [x, y] = projectPoint(center).map((n) => n * 2 ** zoom)
  // The area map preloads extra tiles for panning. A still preview needs only the visible ones.
  const tiles =
    width && height
      ? photoTiles({ center, zoom }, width, height, bounds).filter(
          (t) =>
            Math.abs(t.x + 0.5 - x) < 0.5 + width / 1024 && Math.abs(t.y + 0.5 - y) < 0.5 + height / 1024,
        )
      : []
  const ready = !failed && tiles.length > 0 && tiles.every((t) => loaded.has(t.x + ',' + t.y))
  const retry = () => {
    setLoaded(new Set())
    setFailed(false)
  }
  const path = outline
    ?.map(
      (ring) =>
        ring
          .map((p, i) => {
            const [a, b] = projectPoint(p)
            return (
              (i ? 'L' : 'M') +
              Math.round((a * 2 ** zoom - x) * 512) +
              ' ' +
              Math.round((b * 2 ** zoom - y) * 512)
            )
          })
          .join(' ') + 'Z',
    )
    .join(' ')
  return (
    <button
      ref={preview}
      type="button"
      className="sp-preview"
      onClick={failed ? retry : view}
      aria-label={failed ? 'Retry aerial photo' : 'Open this pin on the area map'}
    >
      {!failed &&
        tiles.map((t) => (
          <img
            alt=""
            key={t.x + ',' + t.y}
            draggable={false}
            onLoad={() => setLoaded((prev) => new Set(prev).add(t.x + ',' + t.y))}
            onError={(e) => {
              const image = e.currentTarget
              if (image.dataset.retried) {
                setFailed(true)
                return
              }
              image.dataset.retried = '1'
              window.setTimeout(() => {
                if (image.isConnected) image.src = image.src
              }, 450)
            }}
            src={'/api/office/scout/map/' + year + '/' + zoom + '/' + t.x + '/' + t.y}
            style={{
              left: 'calc(50% + ' + Math.round((t.x - x) * 512) + 'px)',
              top: 'calc(50% + ' + Math.round((t.y - y) * 512) + 'px)',
              opacity: ready ? 1 : 0,
            }}
          />
        ))}
      {ready ? (
        <>
          {path && (
            <svg className="sp-outline" aria-hidden="true" viewBox="-272 -128 544 256">
              <path d={path} fill="none" stroke="#161817" strokeWidth={4} />
              <path d={path} fill="#f9d19011" fillRule="evenodd" stroke="#ffdb92" strokeWidth={2} />
            </svg>
          )}
          <span className="sp-target" />
          <span className="sp-caption">
            {year === 'prior' ? 'USDA aerial · 2020' : 'Missouri aerial · 2023–24'}
          </span>
        </>
      ) : (
        <span>
          {failed
            ? 'Photo unavailable · Tap to retry'
            : width && !tiles.length
              ? 'Aerial photo unavailable'
              : 'Loading aerial photo…'}
        </span>
      )}
    </button>
  )
}

function Preview({ pin, view, facts }: { pin: Pin; view: () => void; facts?: PropertyFacts }) {
  const [year, set] = useState<'prior' | 'recent'>('recent')
  const [overlay, choose] = useState<string>()
  const lot = facts?.lot?.outline
  const building = facts?.footprint?.outline
  const parcel =
    facts?.parcelOutline ||
    (lot && facts?.reference?.layer === 'nixa' ? undefined : facts?.reference?.outline)
  const shown = overlay ?? (lot ? 'lot' : parcel ? 'parcel' : 'none')
  const outline =
    shown === 'lot' ? lot : shown === 'building' ? building : shown === 'parcel' ? parcel : undefined
  return (
    <div className="sp-photos">
      <AerialPreview key={year} year={year} pin={pin} view={view} outline={outline} />
      <div className="sp-compare">
        <div className="rr-choices" role="group" aria-label="Aerial photo year">
          <button
            aria-pressed={year === 'prior'}
            onClick={() => {
              set('prior')
              choose('none')
            }}
          >
            2020
          </button>
          <button
            aria-pressed={year === 'recent'}
            onClick={() => {
              set('recent')
              choose(undefined)
            }}
          >
            2023–24
          </button>
        </div>
        {(lot || building || parcel) && (
          <select aria-label="Map outline" value={shown} onChange={(e) => choose(e.target.value)}>
            <option value="none">No outline</option>
            {lot && <option value="lot">Lot outline</option>}
            {parcel && (
              <option value="parcel">
                Parcel
                {facts?.reference ? ' · ' + mapEditions[facts.reference.layer].slice(-4) : ''}
              </option>
            )}
            {building && <option value="building">Building outline</option>}
          </select>
        )}
      </div>
    </div>
  )
}

function FactList({ rows }: { rows: [string, ReactNode][] }) {
  const visible = rows.filter(([, v]) => v != null && v !== '' && v !== false)
  return visible.length ? (
    <dl className="sp-facts">
      {visible.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  ) : null
}
function History({ record }: { record: NonNullable<PropertyFacts['history']> }) {
  return (
    <section className="rr-card sp-panel">
      <h3>Springfield record · July 2023</h3>
      <p>These details come from an older city file. Check the county for changes since then.</p>
      <FactList
        rows={[
          ['Parcel number', record.parcel && <span className="sp-id">{record.parcel}</span>],
          ['2023 appraised value', record.appraised && '$' + comma(record.appraised)],
          ['2023 assessed value', record.assessed && '$' + comma(record.assessed)],
          ['Land area', record.acres && comma(record.acres) + ' acres'],
          ['Subdivision', record.subdivision],
          ['Year built', record.built],
          ['Year remodeled', record.remodeled],
          ['Living area', record.living && comma(record.living) + ' sq ft'],
          ['Stories', record.stories],
          ['Bedrooms', record.beds],
          ['Full bathrooms', record.baths],
          ['Half bathrooms', record.halfBaths],
          ['Basement', record.basement === 'Part' ? 'Partial' : record.basement],
          ['Last sale in this file', record.sale && dateLabel(record.sale)],
        ]}
      />
      {(record.appraised || record.assessed) && (
        <p>
          The appraised value was the estimated property value. The assessed value was used to calculate
          property taxes.
        </p>
      )}
      <a className="rr-link" {...external} href={lookupLinks.archive}>
        View source <ArrowUpRight />
      </a>
    </section>
  )
}

function TaneyRecord({ record }: { record: NonNullable<PropertyFacts['taney']> }) {
  return (
    <section className="rr-card sp-panel">
      <h3>Taney County map · Dec 2026</h3>
      <FactList
        rows={[
          ['Parcel number', <span className="sp-id">{record.parcel}</span>],
          ['Assessed value', record.assessed && '$' + comma(record.assessed)],
          ['Land area', record.acres && comma(record.acres) + ' acres'],
          ['Subdivision', record.subdivision],
          ['Recording date', record.recorded && dateLabel(record.recorded)],
        ]}
      />
      <p>
        {record.assessed ? 'The assessed value is used to calculate property taxes. ' : ''}
        Confirm ownership and boundaries with the county.
      </p>
      <a className="rr-link" {...external} href={lookupLinks.taney}>
        View map source <ArrowUpRight />
      </a>
    </section>
  )
}

function CountyRecord({ facts }: { facts: PropertyFacts }) {
  const map = facts.reference
  const filing = map?.filing
  const jasper = facts.jasperMap
  if (!jasper && !filing) return null
  const county = map?.layer
  const source =
    county === 'newton'
      ? 'https://www.joplingis.org/portal/home/item.html?id=ae4ac230d3eb4ddfa9ef524746028a73'
      : county === 'mcdonald'
        ? 'https://www.arcgis.com/home/item.html?id=b2f88534f3644dd28465254a7099a9be'
        : lookupLinks.jasper
  const parcel = jasper?.parcel || map?.parcel
  const acreage = jasper?.acres || filing?.acres
  const edge = filing?.match === 'edge',
    conflict = filing?.match === 'street'
  return (
    <section className="rr-card sp-panel">
      <h3>{mapEditions[county || 'jasper']}</h3>
      <FactList
        rows={[
          ['Street on map', jasper?.mapStreet],
          [
            filing?.match === 'address' ? 'Parcel number' : 'Parcel under pin',
            parcel && <span className="sp-id">{parcel}</span>,
          ],
          ['Recorded land area', !edge && !conflict && acreage && comma(acreage) + ' acres'],
          ['Assessed value', filing?.assessed && '$' + comma(filing.assessed)],
          ['Acquisition date', filing?.acquired && dateLabel(filing.acquired)],
          ['Sale date on file', filing?.saleLabel],
          ['Deed reference', filing?.deed],
          ['Tax district code', filing?.taxDistrict],
        ]}
      />
      {edge ? (
        <p>The pin is close to a lot line. Move it farther inside the lot to check the record.</p>
      ) : conflict ? (
        <p>
          The street on the parcel map differs from the selected address. Check the lot number with the
          assessor.
        </p>
      ) : (
        <>
          {filing?.match === 'pin' && (
            <p>This record belongs to the lot under the pin. The street address is unconfirmed.</p>
          )}
          {filing?.assessed && (
            <p>
              The assessor uses this value to calculate taxes. The tax bill and the price a buyer pays are
              separate amounts.
            </p>
          )}
          {filing?.saleLabel && (
            <p>The last two digits show the year as recorded. Check the deed for the full date.</p>
          )}
          {!filing && (
            <p>
              {jasper?.mapStreet
                ? 'The map shortens this street address. Confirm the lot with the assessor.'
                : 'Confirm current ownership and boundaries with the county.'}
            </p>
          )}
        </>
      )}
      <a className="rr-link" {...external} href={source}>
        Map source <ArrowUpRight />
      </a>
    </section>
  )
}

const riskNames = {
  flood: 'Flood zone',
  wet: 'Wetlands',
  sink: 'Sinkholes',
  sewer: 'Sewer line',
  lots: 'Lot lines',
  zone: 'Zoning',
  water: 'Water area',
  sewerDistrict: 'Sewer district',
  plat: 'Subdivision',
}
function readout(row: LayerRead) {
  if (row.estimated) return row.value + ' · EPA estimate'
  if (!row.available && row.value === 'Check boundary') return row.value
  if (!row.available) return row.value === 'No zone at pin' ? 'No zone identified' : 'No data returned'
  return row.value
    .replace('~', 'About ')
    .replace('from pin', 'away')
    .replace('At or near pin', 'At or near this point')
}
function Land({ data }: { data: Inspection }) {
  const water = data.layers.find((l) => l.key === 'water')
  const sewerArea = data.layers.find((l) => l.key === 'sewerDistrict')
  const terrain = data.terrain
  const flood = data.layers.find((l) => l.key === 'flood')
  return (
    <section className="rr-card sp-panel">
      <h3>Land and utilities</h3>
      <p>Distances start at the pin. Conditions can vary across the lot.</p>
      <FactList
        rows={[
          ...data.layers
            .filter((l) => ['flood', 'wet', 'sink', 'water', 'sewerDistrict', 'sewer'].includes(l.key))
            .map((l) => [riskNames[l.key], readout(l)] as [string, string]),
          ['Slope', terrain ? terrain.grade + '%' : 'No data returned'],
        ]}
      />
      {(water || sewerArea) && (
        <p>
          {water?.available &&
            !water.estimated &&
            'The water area comes from a reported boundary on the EPA map. '}
          {water && !water.available && water.note + ' '}
          {sewerArea?.available && 'Sewer district from Springfield’s July 2026 map. '}
          Confirm service and hookup costs with the utility.
        </p>
      )}
      {terrain && (
        <p>
          Ground height varies by {terrain.rise === 0 ? 'less than 1 ft' : 'about ' + terrain.rise + ' ft'}{' '}
          across the 100 ft sampled.
        </p>
      )}
      <details>
        <summary>
          What do these results mean? <ChevronRight />
        </summary>
        {flood?.available && (
          <p>
            <b>Flood zone.</b>{' '}
            {flood.value === 'Zone X'
              ? 'FEMA maps this point outside its high-risk zone. Flooding can still happen.'
              : flood.note.replace('Blue shows FEMA special flood hazard areas nearby. ', '')}
          </p>
        )}
        <p>
          <b>Wetlands and sinkholes.</b> “None mapped” means the maps show none nearby. A site visit may
          reveal more.
        </p>
        {data.layers.some((l) => l.key === 'sewer') && (
          <p>
            <b>Sewer line.</b> A nearby pipe does not confirm a connection. Ask the utility whether it serves
            this address.
          </p>
        )}
        {terrain && (
          <p>
            <b>Slope.</b> A 5% slope rises or falls 5 ft over 100 ft. Scout estimates the slope from{' '}
            {terrain.year} elevation data.
          </p>
        )}
        <a className="rr-link" {...external} href={lookupLinks.fema}>
          Check the full FEMA map <ArrowUpRight />
        </a>
      </details>
    </section>
  )
}

function Offices({ rows }: { rows: ListedOffice[] }) {
  const entry = (row: ListedOffice) => {
    const phone = row.phone && officePhone(row.phone)
    return (
      <div key={row.name} className="sp-office">
        <b>{row.name}</b>
        <small>{row.official ? 'City website' : 'Overture Maps · Dec 2026'}</small>
        <div className="sp-links">
          {phone && (
            <a className="rr-link" href={phone.href} aria-label={'Call ' + row.name + ' at ' + phone.label}>
              <Phone aria-hidden="true" />
              {phone.label}
            </a>
          )}
          {row.website && (
            <a
              className="rr-link"
              {...external}
              href={'https://' + row.website}
              aria-label={row.name + ' website'}
            >
              {row.website.replace(/^www\./, '')} <ArrowUpRight aria-hidden="true" />
            </a>
          )}
          {row.email && (
            <a className="rr-link" href={'mailto:' + row.email}>
              <Mail aria-hidden="true" />
              {row.email}
            </a>
          )}
        </div>
      </div>
    )
  }
  return (
    <section className="rr-card sp-panel">
      <h3>Listed at this address</h3>
      {rows.map(entry)}
      <p>Organizations listed here may rent the space.</p>
    </section>
  )
}

function Records({
  county,
  assessor,
  collector,
  recorder,
  recorderEmail,
  assessorEmail,
  address,
  parcel,
  permits,
  historical,
}: {
  county?: string | null
  assessor?: string
  collector?: string
  recorder?: string
  recorderEmail?: string
  assessorEmail?: string
  address?: string
  parcel?: string
  permits?: string
  historical?: 2023 | 2026
}) {
  const agency = county === 'Christian' || county === 'Greene' ? offices[county] : countyPortal(county || '')
  const phone = assessor && officePhone(assessor)
  const taxPhone = collector && officePhone(collector)
  const deedPhone = recorder && officePhone(recorder)
  const byNumber = countyTaxLookup(county, parcel)
  const primaryLink =
    agency && agency.parcel !== lookupLinks.assessors
      ? ['Assessor’s website', 'County property records and maps.', agency.parcel]
      : ['State office directory', 'Missouri county assessors.', lookupLinks.assessors]
  const links = [
    primaryLink,
    ...(agency?.taxes
      ? [
          [
            'Property taxes',
            byNumber
              ? 'Search the county by the 2023 parcel number. Check the street and tax year.'
              : 'Check the bill and payment records.',
            byNumber || agency.taxes,
          ],
        ]
      : []),
    ...(agency?.deeds
      ? [['Deeds and transfers', 'Confirm changes in ownership with the recorder.', agency.deeds]]
      : []),
  ]
  if (permits) links.push(['Building permits', 'Check city records for work at this address.', permits])
  return (
    <section className="rr-card sp-panel">
      <h3>{county ? county + ' County records' : 'County records'}</h3>
      {(address || parcel) && (
        <div className="sp-links">
          {address && <Copy value={address} label="Copy address" />}
          {parcel && (
            <Copy
              value={parcel}
              label={historical ? 'Copy ' + historical + ' parcel number' : 'Copy parcel number'}
            />
          )}
        </div>
      )}
      <div className="sp-records">
        {phone && (
          <a href={phone.href} aria-label={'Call ' + county + ' County assessor at ' + phone.label}>
            <span>
              <b>{phone.label}</b>
              <small>{county} County assessor’s office</small>
            </span>
            <Phone aria-hidden="true" />
          </a>
        )}
        {assessorEmail && (
          <a href={'mailto:' + assessorEmail}>
            <span>
              <b>{assessorEmail}</b>
              <small>Email the assessor’s office</small>
            </span>
            <Mail aria-hidden="true" />
          </a>
        )}
        {deedPhone && (
          <a href={deedPhone.href}>
            <span>
              <b>
                {deedPhone.label}
                {county === 'Bates' ? ' · Option 5' : ''}
              </b>
              <small>Recorder · Deeds and transfers</small>
            </span>
            <Phone aria-hidden="true" />
          </a>
        )}
        {recorderEmail && (
          <a href={'mailto:' + recorderEmail}>
            <span>
              <b>{recorderEmail}</b>
              <small>Email the recorder’s office</small>
            </span>
            <Mail aria-hidden="true" />
          </a>
        )}
        {taxPhone && (
          <a href={taxPhone.href}>
            <span>
              <b>{taxPhone.label}</b>
              <small>Tax collector · Bills and payments</small>
            </span>
            <Phone aria-hidden="true" />
          </a>
        )}
      </div>
      <details className="sp-office-more">
        <summary>Official websites</summary>
        <div className="sp-records">
          {links.map(([name, detail, url]) => (
            <a key={name} {...external} href={url}>
              <span>
                <b>{name}</b>
                <small>{detail}</small>
              </span>
              <ArrowUpRight />
            </a>
          ))}
        </div>
      </details>
    </section>
  )
}

function Report({
  result,
  atlas,
  areaMap,
  retry,
}: {
  result: Result
  atlas: Atlas
  areaMap: Props['areaMap']
  retry: () => void
}) {
  const { pin, data, error } = result
  const { data: desk, open, people, show } = useDesk()
  const original = savedAt(atlas, desk.sites || [], pin)
  const facts = factsFor(pin, data?.property)
  const county = facts?.county || result.county
  const address = siteAddress(pin, facts)
  const blocked = contactBlocked(atlas, desk.sites || [], pin, address)
  const leads = blocked ? [] : relatedLeads(people, desk.sites || [], facts?.matched, original)
  const contacts = useRef<HTMLDivElement>(null)
  const officesHere = blocked ? undefined : facts?.organizations
  const hasContacts = !!officesHere?.length || leads.length > 0
  const title = address || (pin.source === 'Map' ? 'Map pin' : pin.title)
  const zone = data?.layers.find((l) => l.key === 'zone' && l.available)
  const zoneWarning = data?.layers.find((l) => l.key === 'zone' && !l.available && l.value !== 'Unavailable')
  const platMap = data?.layers.find((l) => l.key === 'plat')
  const history =
    facts?.permitHistory?.map((p) => ({
      ...p,
      month: new Date(p.period + '-01T12:00:00Z').toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    })) ??
    facts?.permits?.map((p) => ({
      ...p,
      month: months[p.month] + ' 2026',
      url: atlas.reports[p.month] + '#page=' + p.page,
    }))
  const mapped = facts?.lot
  const building = facts?.building
  const old = facts?.history
  const city = zone?.city || zone?.note.split(' ')[0] || ''
  const permits = zone?.note.startsWith('Springfield')
    ? lookupLinks.springfield
    : mapped
      ? lookupLinks.permits
      : undefined
  const view = () => areaMap({ ...pin, zoom: pin.zoom && pin.zoom < 16 ? pin.zoom : 17 }, data)
  const edit = (records = false) => {
    const draft: ScoutDraft =
      original ||
      (pin.lot && pin.street
        ? lotDraft(pin.lot, pin.street)
        : {
            ...draftFor(),
            title: (address || (pin.source === 'Map' ? 'Pin · ' + degrees(pin.point) : pin.title)).slice(
              0,
              90,
            ),
            step: 'Check county records',
            pin: rounded(pin.point),
            study: {
              ...emptyNotes,
              county:
                county === 'Christian' || county === 'Greene'
                  ? county
                  : county
                    ? ('Other' as const)
                    : ('' as const),
            },
          })
    open({
      kind: 'site',
      draft,
      section: records ? 'records' : undefined,
      coordinates: degrees(pin.point),
    })
  }
  const missing = (facts?.missing || []).map(
    (k) =>
      (
        ({
          school: 'school district',
          parcel: 'parcel number',
          building: 'building records',
          permit: 'permits',
          plat: 'subdivision',
          lot: 'lot outline',
          history: '2023 parcel file',
          jasper: '2026 Jasper County map',
          jasperName: 'owner on the Jasper County map',
          taney: 'Taney County parcel map',
          taneyName: 'owner on the Taney County map',
          nixaName: 'owner on the Nixa map',
          greeneTax: 'Greene County tax record',
          directory: 'office directory',
          outline: 'building outline',
          records: 'property records',
          civic: 'local maps and permits',
        }) as Record<string, string>
      )[k] || 'property records',
  )
  data?.layers
    .filter((l) => !l.available && ['flood', 'wet', 'sink'].includes(l.key))
    .forEach((l) => missing.push(riskNames[l.key].toLowerCase()))
  const first = address?.split(',')[0]
  const location = address?.slice((first?.length || 0) + 1).trim()
  return (
    <article className="sp-report" aria-label="Property report">
      <section className="rr-card sp-summary">
        <div className="sp-summary-text">
          <div>
            <small>
              {county ? county + ' County · ' : ''}
              {sourceName(pin.source)}
            </small>
            <h2 tabIndex={-1}>{first || title}</h2>
            {location && (
              <div className="sp-place">
                <p>{location}</p>
                {(hasContacts || facts?.assessor) && (
                  <button
                    type="button"
                    className="rr-link"
                    onClick={() => {
                      contacts.current?.focus({ preventScroll: true })
                      contacts.current?.scrollIntoView({
                        block: 'start',
                        behavior: 'instant',
                      })
                    }}
                  >
                    {hasContacts ? 'Contacts' : 'County office'} <ChevronRight aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            {pin.saved && pin.title !== title && <p>Saved as {pin.title}</p>}
            {!address && (
              <p>{pin.source !== 'Coordinates' && degrees(pin.point) + ' · '}Area information only</p>
            )}
            {blocked && <b className="late">Do not contact</b>}
          </div>
          <PropertyName
            facts={facts}
            site={original}
            pending={!data && !error}
            failed={!!error}
            retry={retry}
          />
          <div className="sp-actions">
            <button className="rr-btn gold" onClick={() => edit()}>
              {original ? <BookmarkCheck /> : <Bookmark />}
              {original ? 'Edit site' : 'Save site'}
            </button>
            <button className="rr-btn" onClick={view}>
              <MapPinned /> Open map
            </button>
          </div>
          <div className="sp-links">
            <a className="rr-link" {...external} href={streetView(pin.point)}>
              Street View <ArrowUpRight />
            </a>
            <a className="rr-link" {...external} href={driveTo(pin.point)}>
              Directions <ArrowUpRight />
            </a>
            {address && (
              <a className="rr-link" {...external} href={webAddress(address)}>
                Search web <ArrowUpRight />
              </a>
            )}
          </div>
        </div>
        <Preview key={pinKey(pin.point)} pin={pin} view={view} facts={facts} />
      </section>
      {error && (
        <div className="rr-issue" role="alert">
          {error}{' '}
          <button className="rr-link" onClick={retry}>
            Retry report
          </button>
        </div>
      )}
      <div className="sp-columns">
        <div>
          {data && (
            <section className="rr-card sp-panel">
              <h3>{address ? 'Property details' : 'At this pin'}</h3>
              <FactList
                rows={[
                  ['Property type', building?.type],
                  ['Units', building?.units],
                  ['Parcel number', facts?.parcel && <span className="sp-id">{facts.parcel}</span>],
                  [
                    'Lot size',
                    (mapped?.sqft || facts?.reference?.sqft) &&
                      sizeLabel((mapped?.sqft || facts?.reference?.sqft)!),
                  ],
                  ['Lot number', mapped?.number || facts?.reference?.lot],
                  [
                    'Subdivision',
                    mapped?.subdivision ||
                      facts?.reference?.subdivision ||
                      facts?.plat?.subdivision ||
                      platMap?.value,
                  ],
                  [
                    'Building footprint',
                    facts?.footprint && 'About ' + comma(facts.footprint.sqft) + ' sq ft on the ground',
                  ],
                  [
                    'Subdivision recorded',
                    facts?.plat?.recorded
                      ? dateLabel(facts.plat.recorded)
                      : platMap?.date
                        ? dateLabel(platMap.date)
                        : platMap?.year,
                  ],
                  [
                    'Zoning',
                    zone
                      ? zone.description
                        ? zone.description + ' (' + zone.value + ')'
                        : zoneName(zone.value, city)
                      : zoneWarning?.value,
                  ],
                  ['City limits', cityLimits(facts?.boundaries)],
                  ['Township', facts?.boundaries?.township],
                  [
                    'School district',
                    facts?.boundaries?.districtEdge
                      ? 'Near a boundary · check with the district'
                      : facts?.district,
                  ],
                  ['Building permit', !history?.length && facts?.permit && dateLabel(facts.permit)],
                  ['Map location', degrees(pin.point)],
                ]}
              />
              {zoneWarning && <p>{zoneWarning.note}</p>}
              {zone?.edition && (
                <p>
                  {city} zoning map · {zone.edition}. Check permitted uses with the city.
                </p>
              )}
              {platMap?.edition && !facts?.plat?.subdivision && (
                <p>
                  {platMap.city} subdivision map · {platMap.edition}.
                </p>
              )}
              {facts?.boundaries && (
                <p>
                  2026 Census boundaries. The mailing city can differ. Confirm city limits and school
                  assignment locally.
                </p>
              )}
              {(mapped?.sqft || facts?.parcel) && (
                <p>
                  Based on Nixa’s map
                  {facts?.parcel ? ' and October 2026 address file' : ''}. Verify
                  {facts?.nixaOwner ? ' ownership and boundaries' : ' the parcel number and boundaries'} with
                  the county.
                </p>
              )}
              <div className="sp-links">
                {facts?.nixaOwner && (
                  <a className="rr-link" {...external} href={lookupLinks.nixa}>
                    Nixa map source <ArrowUpRight />
                  </a>
                )}
                {zone && (city === 'Nixa' || city === 'Springfield') && (
                  <a
                    className="rr-link"
                    {...external}
                    href={
                      city === 'Nixa'
                        ? 'https://www.nixa.com/zoning/'
                        : 'https://www.forwardsgf.com/initiative3/'
                    }
                  >
                    Check {city} zoning rules <ArrowUpRight />
                  </a>
                )}
              </div>
              {facts?.permit && !history?.length && (
                <p>From Nixa’s 2025 permit file. A permit does not confirm the work was completed.</p>
              )}
              {facts?.footprint && (
                <details>
                  <summary>
                    How much ground does the building cover? <ChevronRight />
                  </summary>
                  <p>
                    <b>About {comma(facts.footprint.sqft)} sq ft</b> under the mapped outline at this pin.
                    This can include a garage or covered porch. Upper floors aren’t counted.
                  </p>
                  <p>
                    Choose Building outline on the photo to check the shape. Use the county record for indoor
                    living space.
                  </p>
                  <small>
                    Map estimate ·{' '}
                    {facts.footprint.source.startsWith('FEMA ')
                      ? facts.footprint.source + ' · USA Structures'
                      : (facts.footprint.source === 'OpenStreetMap'
                          ? 'OpenStreetMap contributors'
                          : 'Microsoft') + ' via Overture Maps'}
                  </small>
                </details>
              )}
            </section>
          )}
          {old && Object.values(old).some(Boolean) && <History record={old} />}
          {facts?.taney && <TaneyRecord record={facts.taney} />}
          {facts && <CountyRecord facts={facts} />}
          {!!history?.length && (
            <section className="rr-card sp-panel">
              <h3>Permits at this address</h3>
              <div className="sp-records">
                {history.map((p) => (
                  <a key={p.id} {...external} href={p.url}>
                    <span>
                      <b>{p.type}</b>
                      <small>
                        {p.month} report · {p.id}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </a>
                ))}
              </div>
              <p>
                From Nixa’s monthly reports. A permit alone doesn’t tell you whether the work was finished.
              </p>
            </section>
          )}
          {original && (
            <section className="rr-card sp-panel">
              <h3>Saved notes</h3>
              {original.notes && <p>{original.notes}</p>}
              <FactList
                rows={[
                  ['Next step', original.done ? 'Finished' : original.step],
                  ['Follow-up', !original.done && original.due && dateLabel(original.due)],
                  ['Saved parcel number', original.study?.parcel],
                  ['Owner in notes', original.study?.owner],
                  ['Checked on', original.study?.checked && dateLabel(original.study.checked)],
                ]}
              />
              <button className="rr-link" onClick={() => edit(true)}>
                Update county notes <ChevronRight />
              </button>
            </section>
          )}
        </div>
        <div className="sp-contact-column">
          {hasContacts && (
            <div className="sp-contacts sp-priority" ref={contacts} tabIndex={-1}>
              {leads.length > 0 && (
                <section className="rr-card sp-panel">
                  <h3>In your contacts</h3>
                  <div className="sp-list">
                    {leads.map((p) => (
                      <div key={p.id} className="sp-office">
                        <button className="rr-link" type="button" onClick={() => show(p.id)}>
                          <b>{p.name}</b>
                          <ChevronRight aria-hidden="true" />
                        </button>
                        <small>
                          {original?.person === p.id
                            ? 'Linked to saved site'
                            : 'Active inquiry at this address'}
                        </small>
                        <div className="sp-links">
                          {p.phone && (
                            <a className="rr-link" href={'tel:+1' + p.phone}>
                              <Phone aria-hidden="true" />
                              {phoneText(p.phone)}
                            </a>
                          )}
                          {p.email && (
                            <a
                              className="rr-link"
                              href={'mailto:' + encodeURIComponent(p.email).replace('%40', '@')}
                            >
                              <Mail aria-hidden="true" />
                              {p.email}
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {!!officesHere?.length && <Offices rows={officesHere} />}
            </div>
          )}
          <div
            className={hasContacts ? undefined : 'sp-contacts'}
            ref={hasContacts ? undefined : contacts}
            tabIndex={hasContacts ? undefined : -1}
          >
            <Records
              county={county}
              assessor={facts?.assessor}
              assessorEmail={facts?.assessorEmail}
              collector={facts?.collector}
              recorder={facts?.recorder}
              recorderEmail={facts?.recorderEmail}
              address={address}
              parcel={facts?.parcel || facts?.taney?.parcel || old?.parcel || facts?.jasperMap?.parcel}
              historical={old?.parcel ? 2023 : facts?.jasperMap ? 2026 : undefined}
              permits={permits}
            />
          </div>
          {data && <Land data={data} />}
        </div>
      </div>
      {data && (
        <div className="sp-foot">
          <small>
            Checked{' '}
            {new Date(data.asOf).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
            {missing.length ? ' · Couldn’t load the following data — ' + missing.join(', ') : ''}
          </small>
          <button className="rr-link" onClick={retry}>
            Refresh report
          </button>
        </div>
      )}
    </article>
  )
}

function Start({ atlas, select }: { atlas: Atlas; select: (pin: Pin) => void }) {
  const { data } = useDesk()
  const saved = (data.sites || [])
    .filter((s) => pinOf(atlas, s))
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, 3)
  return (
    <div className="sp-start">
      {!!saved.length && (
        <section className="rr-card sp-panel">
          <h3>Recently saved</h3>
          <div className="sp-list">
            {saved.map((s) => (
              <button
                key={s.id}
                onClick={() =>
                  select({
                    point: pinOf(atlas, s)!,
                    source: 'Saved',
                    title: s.title,
                    saved: s,
                  })
                }
              >
                <Bookmark />
                <span>
                  {s.title}
                  {s.study?.owner && <small>Owner in notes · {s.study.owner}</small>}
                  <small>{s.study?.doNotContact ? 'Do not contact' : s.done ? 'Finished' : s.step}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="sp-about" aria-label="What you can check">
        <div>
          <FileText />
          <span>
            <b>Property details</b>
            <p>Lot size, zoning and building details where available.</p>
          </span>
        </div>
        <div>
          <Landmark />
          <span>
            <b>County records</b>
            <p>See the owner or tax record name when the address matches.</p>
          </span>
        </div>
        <div>
          <Layers />
          <span>
            <b>Land checks</b>
            <p>Compare aerial photos. Check for flooding, wetlands and sinkholes.</p>
          </span>
        </div>
      </section>
    </div>
  )
}

export default function Property({ atlas, request, areaMap }: Props) {
  const [info, source] = useState<MapInfo>()
  const [result, show] = useState<Result>()
  const [version, change] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  const select = (pin: Pin, data?: Inspection) => {
    const id = ++seq.current
    show({ pin, data })
    window.requestAnimationFrame(() => {
      if (id !== seq.current || !root.current?.getClientRects().length) return
      const compact = window.matchMedia('(max-width: 850px)').matches
      if (compact) root.current.scrollIntoView({ block: 'start', behavior: 'instant' })
      else window.scrollTo({ top: 0, behavior: 'instant' })
      root.current.querySelector<HTMLElement>('.sp-summary-text h2')?.focus({ preventScroll: true })
    })
    if (data) return
    void ask<{ county: string | null }>({ kind: 'nearby', point: pin.point })
      .then((r) => {
        if (seq.current === id) show((v) => v && { ...v, county: r.county })
      })
      .catch(() => {})
    void ask<Inspection>({ kind: 'inspect', point: pin.point })
      .then((v) => {
        if (seq.current === id) show((prev) => ({ ...prev, pin, data: v }))
      })
      .catch((e) => {
        if (seq.current === id) show((prev) => ({ ...prev, pin, error: why(e) }))
      })
  }
  useEffect(() => {
    let live = true
    void ask<MapInfo>({ kind: 'info' })
      .then((v) => {
        if (live) source(v)
      })
      .catch(() => {})
    return () => {
      live = false
      seq.current++
    }
  }, [])
  useEffect(() => {
    if (request) {
      change((v) => v + 1)
      select(request.pin, request.data)
    }
  }, [request])
  return (
    <div ref={root} className={'sp-page' + (result ? ' has-result' : '')}>
      <AddressSearch
        key={version}
        current={result?.pin}
        select={select}
        areaMap={areaMap}
        reset={() => {
          seq.current++
          show(undefined)
          window.scrollTo({ top: 0, behavior: 'instant' })
        }}
      />
      {result ? (
        <Report
          key={pinKey(result.pin.point) + result.pin.title}
          result={result}
          atlas={atlas}
          areaMap={areaMap}
          retry={() => select(result.pin)}
        />
      ) : (
        <Start atlas={atlas} select={select} />
      )}
      {info && <Sources info={info} />}
    </div>
  )
}
