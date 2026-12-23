import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  MapPinned,
  Route,
  Landmark,
  Calculator,
  ScanSearch,
  Layers,
} from 'lucide-react'
import { draftFor, type Atlas } from './scouting'
import { emptyNotes } from './research'
import {
  degrees,
  driveTo,
  lotDraft,
  parcelPin,
  pinKey,
  pinOf,
  rounded,
  streetView,
  type Pin,
  type Inspection,
  type LayerKey,
  type MapInfo,
  type MapLayers,
  type PropertyFacts,
  regionalCenter as center,
} from './region'
import { useDesk } from './shared'
import { cityLimits, comma, factsFor, savedAt, siteAddress } from './property'
import PropertyName, { PinDetails } from './PropertyName'
import { RegionMap } from './RegionMap'
import { MapPanel } from './MapPanel'
import { RegionCity, type City } from './RegionCity'
import {
  ask,
  external,
  why,
  Locate,
  cities,
  Checks,
  Drive,
  CopyPin,
  Rental,
  Sources,
  type TripState,
} from './RegionTools'
import './region.css'

const tools = { Site: MapPinned, Drive: Route, City: Landmark, Rental: Calculator }
type Tool = keyof typeof tools
const none: Pin[] = []
type CheckRecord = { key: string; data?: Inspection; error?: string }
const recordKey = (p: Pin) => JSON.stringify([pinKey(p.point), p.title, p.source, p.saved?.id])
type Vicinity = {
  key: string
  county: string | null
  near: (Pin & { feet: number }) | null
  choices?: Pin[]
  boundaries?: PropertyFacts['boundaries']
  reference?: PropertyFacts['reference']
  footprint?: PropertyFacts['footprint']
}

export default function Region({
  atlas,
  start,
  initialInspection,
  visible,
  report,
}: {
  atlas: Atlas
  start?: Pin
  initialInspection?: Inspection
  visible: boolean
  report: (pin: Pin, data?: Inspection) => void
}) {
  const { data, open } = useDesk()
  const [info, configure] = useState<MapInfo | null>(null)
  const [status, message] = useState('')
  const [version, retry] = useState(0)
  const [mode, setMode] = useState<Tool>('Site')
  const [pin, pick] = useState<Pin>(start || center)
  const [follow, followPin] = useState(true)
  const [city, setCity] = useState<City | null>(null)
  const [cityError, failed] = useState('')
  const [trip, routing] = useState<TripState>({ points: [], result: null, loop: true })
  const [check, show] = useState<CheckRecord | null>(() =>
    start && initialInspection ? { key: recordKey(start), data: initialInspection } : null,
  )
  const [layer, draw] = useState<LayerKey | null>(null)
  const [lots, display] = useState(!!start?.lot)
  const [layers, setLayers] = useState<MapLayers>({
    addresses: true,
    parcels: true,
    buildings: true,
    noOutline: false,
  })
  const [extra, more] = useState(false)
  const toggle = (key: keyof MapLayers) =>
    setLayers((old) => ({
      ...old,
      [key]: !old[key],
      ...(key === 'parcels' && old.parcels && { noOutline: false }),
      ...(key === 'noOutline' && !old.noOutline && { parcels: true }),
    }))
  const [keep, mark] = useState(true)
  const [projects, plan] = useState(false)
  const [begin, seen] = useState(false)
  const [nearby, found] = useState<Vicinity>()
  const serial = useRef(0)
  const lastStart = useRef(start)
  const saved = useMemo(
    () =>
      (data.sites || []).flatMap((s) => {
        const point = pinOf(atlas, s)
        return point ? [{ point, title: s.title, source: 'Saved', saved: s }] : []
      }),
    [data.sites, atlas],
  )
  const land = useMemo(() => atlas.research?.land.map((l) => parcelPin(atlas, l)) || [], [atlas])
  const pins = useMemo(
    () => [...(lots ? land : []), ...(projects && city ? city.projects : []), ...(keep ? saved : [])],
    [lots, projects, city, keep, land, saved],
  )
  const key = pinKey(pin.point)
  const overview =
    pin.source === 'Region' ||
    pin.source === 'County' ||
    pin.source === 'Town center' ||
    (pin.source === 'OpenStreetMap' && pin.zoom === 12)
  const block = pin.source === 'Census street'
  const here = nearby?.key === key && !overview && !block ? nearby : null
  const original = savedAt(atlas, data.sites || [], pin)
  const district = here?.county
  const address = pin.source === 'Map' ? here?.near : null
  const county: typeof emptyNotes.county =
    district === 'Christian' || district === 'Greene' ? district : district ? 'Other' : ''
  const selected = recordKey(pin)
  const checked = selected === check?.key ? check : undefined
  const facts = factsFor(pin, checked?.data?.property)
  const boundaries = here?.boundaries || facts?.boundaries
  const addressSelected = !!(siteAddress(pin) || pin.saved || pin.source === 'Parcel map')
  const pending = !!checked && !checked.data && !checked.error
  const select = (p: Pin, move = true) => {
    if (recordKey(p) !== selected) {
      ++serial.current
      show(null)
      draw(null)
    }
    followPin(move)
    pick({ ...p })
  }
  useEffect(() => {
    if (!visible || !info || mode !== 'Site' || overview || block) return
    let live = true
    const id = setTimeout(() => {
      ask<Vicinity>({ kind: 'nearby', point: pin.point })
        .then((r) => {
          if (live) found({ ...r, key })
        })
        .catch(() => {})
    }, 130)
    return () => {
      live = false
      clearTimeout(id)
    }
  }, [key, mode, visible, info, overview, block])
  useEffect(() => {
    if (start && lastStart.current !== start) {
      ++serial.current
      show(initialInspection ? { key: recordKey(start), data: initialInspection } : null)
      followPin(true)
      pick(start)
      draw(null)
      setMode('Site')
      display(!!start.lot)
      lastStart.current = start
    }
  }, [start, initialInspection])
  useEffect(() => {
    let live = true
    ask<MapInfo>({ kind: 'info' })
      .then((v) => {
        if (live) configure(v)
      })
      .catch((e) => {
        if (live) message(why(e))
      })
    return () => {
      live = false
    }
  }, [version])
  useEffect(() => {
    if ((mode !== 'City' && !projects) || city || cityError || !info) return
    let live = true
    ask<City>({ kind: 'city' })
      .then((v) => {
        if (live) setCity(v)
      })
      .catch((e) => {
        if (live) failed(why(e))
      })
    return () => {
      live = false
    }
  }, [info, projects, mode, city, cityError])
  const tool = (m: Tool) => {
    if (m === 'Rental') seen(true)
    if (m === 'City') plan(true)
    if (m !== 'City' && mode === 'City') plan(false)
    setMode(m)
  }
  const inspect = useCallback(async () => {
    const id = ++serial.current
    show({ key: selected })
    draw(null)
    try {
      const data = await ask<Inspection>({ kind: 'inspect', point: pin.point })
      if (serial.current === id) show({ key: selected, data })
    } catch (e) {
      if (serial.current === id) show({ key: selected, error: why(e) })
    }
  }, [selected, pin.point])
  useEffect(() => {
    // Only load a selected address. Moving the map or seeing a nearby address isn't a selection.
    if (!visible || !info || mode !== 'Site' || !addressSelected || checked) return
    const id = window.setTimeout(() => void inspect(), 180)
    return () => window.clearTimeout(id)
  }, [visible, info, mode, addressSelected, checked, inspect])
  const edit = () => {
    const title = pin.title === 'Dropped pin' ? 'Pin · ' + degrees(pin.point) : pin.title.slice(0, 90)
    const draft =
      original ??
      (pin.lot && pin.street
        ? lotDraft(pin.lot, pin.street)
        : {
            ...draftFor(),
            pin: rounded(pin.point),
            title,
            study: { ...emptyNotes, county },
            notes: county === 'Other' ? district + ' County · Verify with county records.' : '',
          })
    open({ kind: 'site', draft, coordinates: degrees(pin.point) })
  }
  if (!info)
    return (
      <div className="rr-card rg-block" role="status">
        <p>{status || 'Opening the area map…'}</p>
        {status && (
          <button
            className="rr-btn"
            onClick={() => {
              message('')
              retry((v) => v + 1)
            }}
          >
            Try again
          </button>
        )}
      </div>
    )
  const item = overview || block ? pin.title : original?.title || pin.title
  const coordinates = degrees(pin.point)
  // The local point-in-polygon check can finish well before the optional
  // online record check. Keep that local result visible if the latter fails.
  const reference = here?.reference || facts?.reference
  const pinSummary = [
    district && district + ' County',
    reference?.sqft
      ? 'Lot ~' +
        (reference.sqft >= 43560
          ? comma(+(reference.sqft / 43560).toFixed(2)) + ' ac'
          : comma(reference.sqft) + ' sq ft')
      : reference?.parcel && 'Parcel ' + reference.parcel,
  ]
    .filter(Boolean)
    .join(' · ')
  const record = mode === 'Site' && !overview && !block && (
    <div className="rg-card-content">
      {(addressSelected || checked) && (
        <PropertyName
          facts={facts}
          site={original}
          pending={!checked || pending}
          failed={!!checked?.error}
          retry={() => void inspect()}
        />
      )}
      <PinDetails
        reference={facts?.reference ? undefined : reference}
        footprint={here?.footprint || facts?.footprint}
      />
    </div>
  )
  const area =
    pin.source === 'County' ? info.region?.counties.find((c) => c.name + ' County' === pin.title) : undefined
  const overviewText = info.region
    ? (area?.points ?? info.region.addresses).toLocaleString('en-US') + ' address points'
    : 'Regional map'
  return (
    <div className="rg-grid">
      <MapPanel
        visible={visible}
        summary={pinSummary}
        title={facts?.matched || (address ? 'Near ' + address.title : item)}
        record={record}
        sub={
          overview ? (
            area || pin.source === 'Region' ? (
              overviewText
            ) : (
              'Select an address dot'
            )
          ) : block ? (
            'Street range only · no exact address'
          ) : item === coordinates ? (
            pin.source
          ) : (
            <>
              {district && <span className="rg-county">{district} County · </span>}
              {coordinates}
            </>
          )
        }
        details={mode === 'Site' ? 'Site details' : mode + ' tools'}
        search={
          <Locate
            saved={saved}
            select={(p) => {
              select(p)
              if (mode === 'City') tool('Site')
            }}
          />
        }
      >
        <RegionMap
          overview={overview}
          layers={layers}
          boundary={
            mode === 'Site'
              ? facts?.parcelOutline || facts?.lot?.outline || here?.reference?.outline
              : undefined
          }
          follow={follow}
          atlas={atlas}
          visible={visible}
          pin={pin}
          pins={pins}
          driving={mode === 'Drive'}
          stops={mode === 'Drive' ? trip.points : none}
          trip={mode === 'Drive' ? trip.result : null}
          layer={mode === 'Site' ? checked?.data?.layers.find((l) => l.key === layer) : undefined}
          select={(point) => select(point, point.source === 'Region')}
        />
        <div className="rg-legend" role="group" aria-label="Map layers">
          {info.region && (
            <>
              <button aria-pressed={layers.addresses} onClick={() => toggle('addresses')}>
                <i />
                Addresses
              </button>
              <button aria-pressed={layers.parcels} onClick={() => toggle('parcels')}>
                <i />
                Lot lines
              </button>
            </>
          )}
          <button aria-label="Show saved pins" aria-pressed={keep} onClick={() => mark((v) => !v)}>
            <i />
            Saved
          </button>
          <button aria-expanded={extra} onClick={() => more(!extra)}>
            <Layers size={15} />
            Layers
          </button>
        </div>
        {extra && (
          <div className="rg-legend rg-extra">
            {info.region && (
              <button aria-pressed={layers.buildings} onClick={() => toggle('buildings')}>
                <i />
                Buildings
              </button>
            )}
            {info.region && (
              <button
                className="rg-clear"
                aria-pressed={layers.noOutline}
                onClick={() => toggle('noOutline')}
              >
                <i />
                No building outline
              </button>
            )}
            <button
              aria-pressed={lots}
              onClick={() => {
                if (!lots) select({ ...cities.find((c) => c.title === 'Nixa')!, zoom: 13 })
                display((v) => !v)
              }}
            >
              <i />
              Nixa lots
            </button>
            <button
              aria-pressed={projects}
              onClick={() => {
                plan((v) => !v)
                failed('')
              }}
            >
              <i />
              City projects
            </button>
          </div>
        )}
        {layers.noOutline && (
          <p className="rg-note rg-no-outline">
            <i />
            {area && !area.parcels ? (
              'No lot lines for this county yet. Turn on Buildings to see mapped structures.'
            ) : (
              <>
                Zoom to street level. Orange marks lots without a mapped building.{' '}
                {area ? area.withoutOutline.toLocaleString('en-US') + ' in this county. ' : ''}Check on site.
                Maps can miss buildings.
              </>
            )}
          </p>
        )}
        {projects && cityError && mode !== 'City' && <p className="rg-note">{cityError}</p>}
      </MapPanel>
      <div className="rr-card rg-right">
        <div className="rg-tools" role="group" aria-label="Area tools">
          {(Object.keys(tools) as Tool[]).map((m) => {
            const Icon = tools[m]
            return (
              <button key={m} aria-pressed={mode === m} onClick={() => tool(m)}>
                <Icon />
                {m}
              </button>
            )
          })}
        </div>
        {mode === 'Site' && overview && (
          <div className="rg-block rg-intro">
            <div className="rg-pin">
              <small>{area?.name ? pin.title : 'Southwest Missouri'}</small>
              <h2>{area || pin.source === 'Region' ? overviewText : pin.title}</h2>
            </div>
            {area && (
              <p>
                {area.buildings.toLocaleString('en-US')} building outlines ·{' '}
                {area.parcels ? area.parcels.toLocaleString('en-US') + ' mapped lots' : 'No lot lines yet'}
              </p>
            )}
            {area && area.points < area.buildings / 10 && (
              <p>Few addresses are mapped here. Search by street and ZIP or zoom in and tap a building.</p>
            )}
            <p>
              {layers.addresses
                ? 'Tap a circle to zoom in. Tap an address dot to see the property record.'
                : 'Turn on Addresses to see groups and individual homes.'}
            </p>
            <div className="rg-towns" aria-label="Jump to a city">
              {cities.map((p) => (
                <button type="button" className="rr-btn" key={p.title} onClick={() => select(p)}>
                  {p.title}
                </button>
              ))}
            </div>
            {info.region?.counties?.length && (
              <select
                aria-label="Jump to a county"
                value={area?.name || ''}
                onChange={(e) => {
                  const match = info.region?.counties.find((c) => c.name === e.target.value)
                  select(
                    match
                      ? {
                          title: match.name + ' County',
                          point: [match.x, match.y],
                          zoom: 10,
                          source: 'County',
                        }
                      : center,
                  )
                }}
              >
                <option value="">All 30 counties</option>
                {info.region.counties.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} County · {c.points.toLocaleString('en-US')} addresses
                  </option>
                ))}
              </select>
            )}
            {pin.source !== 'Region' && (
              <button className="rr-link rg-home" onClick={() => select(center)}>
                Show Southwest Missouri
              </button>
            )}
            <small>
              Counts include businesses and units. They don’t tell you which properties are for sale. Lot
              lines appear where maps are available.
            </small>
          </div>
        )}
        {mode === 'Site' && block && (
          <div className="rg-block">
            <div className="rg-pin">
              <small>Street range {pin.range} · U.S. Census Bureau</small>
              <h2>{pin.title}</h2>
            </div>
            <p>
              No exact address found. The map shows a section of road. Tap a building or address dot to check
              that spot.
            </p>
            <button className="rr-link" onClick={() => select(center)}>
              Show Southwest Missouri
            </button>
          </div>
        )}
        {mode === 'Site' && !overview && !block && (
          <div className="rg-block">
            <div className="rg-pin">
              <small>
                {district ? district + ' County' : original ? 'Saved site' : pin.source} ·{' '}
                {degrees(pin.point)}
              </small>
              <h2>{item}</h2>
              {pin.source === 'Parcel map' && (
                <p>The pin marks a spot inside the lot. Confirm the entrance before driving.</p>
              )}
              {facts?.matched && facts.matched !== item && <p>{facts.matched}</p>}
            </div>
            {record}
            {here?.choices && !addressSelected && (
              <div className="rg-excerpt">
                <small>Multiple addresses share this pin. Check the unit.</small>
                {here.choices.map((p) => (
                  <button className="rr-link rg-address" key={p.source + p.title} onClick={() => select(p)}>
                    {p.title}
                  </button>
                ))}
                {here.choices.length === 9 && <small>Search by unit to see more.</small>}
              </div>
            )}
            {pin.lot && (
              <p>
                {pin.lot.subdivision} · Lot {pin.lot.lot} · {pin.lot.sqft.toLocaleString('en-US')} sq ft
              </p>
            )}
            {address && (
              <div className="rg-excerpt">
                <small>
                  Nearest address · {address.feet < 5 ? 'within 5 ft' : 'about ' + address.feet + ' ft away'}
                </small>
                <button className="rr-link rg-address" onClick={() => select({ ...address, zoom: 17 })}>
                  {address.title}
                </button>
                <small>Tap to move to that address. It may be a different property.</small>
              </div>
            )}
            {!addressSelected && !checked && <p>Choose an address to see its property record here.</p>}
            <div className="rg-actions">
              <button className="rr-btn gold" onClick={() => report(pin, checked?.data)}>
                Property report
              </button>
              {!checked?.data && (
                <button className="rr-btn" disabled={pending} onClick={() => void inspect()}>
                  <ScanSearch />
                  {pending ? 'Checking…' : 'Check this site'}
                </button>
              )}
              <button className="rr-btn" onClick={edit}>
                {original ? <BookmarkCheck /> : <Bookmark />}
                {original ? 'Edit site' : 'Save site'}
              </button>
              {checked?.data && (
                <button className="rr-btn" onClick={() => tool('Drive')}>
                  <Route />
                  Plan drive
                </button>
              )}
            </div>
            {checked?.error && <p role="alert">{checked.error}</p>}
            {boundaries && (
              <div className="rg-excerpt">
                <small>2026 Census boundaries · verify locally</small>
                <p>
                  {cityLimits(boundaries)}
                  {boundaries.township && ' · ' + boundaries.township + ' Township'}
                </p>
                {boundaries.district && <p>{boundaries.district}</p>}
                {boundaries.districtEdge && <p>Near a school district boundary. Check with the district.</p>}
              </div>
            )}
            {checked?.data && <Checks result={checked.data} layer={layer} toggle={draw} />}
            <div className="rg-links">
              <a className="rr-link" {...external} href={streetView(pin.point)}>
                Street View <ArrowUpRight />
              </a>
              <a className="rr-link" {...external} href={driveTo(pin.point)}>
                Directions <ArrowUpRight />
              </a>
              <CopyPin pin={pin} title={item} checks={checked?.data} />
            </div>
            {!checked?.data && (
              <small>
                Map pins are for research. Confirm property boundaries, ownership and availability.
              </small>
            )}
            <button className="rr-link rg-home" onClick={() => select(center)}>
              Show Southwest Missouri
            </button>
          </div>
        )}
        {mode === 'Drive' && (
          <Drive state={trip} set={routing} pin={pin} enabled={info.route} select={select} saved={saved} />
        )}
        {mode === 'City' && (
          <RegionCity data={city} error={cityError} pin={pin} view={select} retry={() => failed('')} />
        )}
        {begin && (
          <div hidden={mode !== 'Rental'}>
            <Rental />
          </div>
        )}
      </div>
      <Sources info={info} />
    </div>
  )
}
