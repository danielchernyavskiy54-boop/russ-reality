import { useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Hammer,
  LandPlot,
  ListChecks,
  MapPinned,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { NoRows, useDesk } from './shared'
import { shortDate } from './model'
import { draftFor, location, months, type Atlas, type Site, type Street } from './scouting'
import { lotDraft } from './region'
import {
  emptyNotes,
  lotKey,
  lotName,
  lotResults,
  trend,
  unreviewed,
  workKey,
  type Lot,
  type Research,
} from './research'
import { ScoutNext } from './ScoutNext'
import { PhotoControls } from './ScoutMap'
import { frameView, type FrameView } from './mapMotion'
import { useFrame } from './useMapDrag'
import { remainingLots } from './scoutQueue'
import './research.css'

const communityMap = 'https://www.nixa.com/community-map/'
const projectTracker = 'https://www.nixa.com/project-tracker/'
const projectFor = (area: string) => {
  if (area.startsWith('Riverton Park')) return 'riverton-park-subdivision'
  if (area.includes('Cloverhill')) return 'village-of-cloverhill-at-wicklow'
  if (area.startsWith('Forest Heights')) return 'forest-heights-phase-5'
  if (area.startsWith('Oakhurst')) return 'oakhurst-subdivision'
  if (area.startsWith('Meadowbrook')) return 'meadowbrook-subdivision'
  if (area.startsWith('Kelby Creek')) return 'kelby-creek-phase-4'
}
const external = { target: '_blank', rel: 'noreferrer' }
const fmt = (v: number) => v.toLocaleString('en-US')
function ResearchPhoto({
  initial,
  subject,
  label,
  children,
  tag,
  note,
  open,
}: {
  initial: FrameView
  subject: string
  label: string
  children: ReactNode
  tag: string
  note?: string
  open?: () => void
}) {
  const max = initial.zoom * 2.5
  const { view, events, reset, step } = useFrame(initial, max)
  const size = 1000 / view.zoom
  return (
    <div className="sr-photo sc-movable" role="group" aria-label={label} {...events}>
      <svg
        className="sr-image"
        aria-label={label}
        preserveAspectRatio="xMidYMid slice"
        viewBox={[view.x - size / 2, view.y - size / 2, size, size].join(' ')}
      >
        {children}
      </svg>
      {note && <small>{note}</small>}
      <div className="sr-tag">Nixa · {tag}</div>
      {open && (
        <button
          className="rr-icon sr-explore"
          aria-label="Open lot on area map"
          title="Open lot on area map"
          onClick={open}
        >
          <MapPinned />
        </button>
      )}
      <PhotoControls
        subject={subject}
        level={view.zoom}
        max={max}
        reset={reset}
        zoom={(by) => step(by > 0 ? 2 : 0.5)}
      />
    </div>
  )
}
type Props = {
  atlas: Atlas
  research: Research
  src: (key: string) => string
  view: (street: Street, id?: number) => void
  inspectLot?: (item: Lot) => void
  initial: string
  startNext?: boolean
}
function Pager({
  index,
  size,
  choose,
  name,
}: {
  index: number
  size: number
  choose: (i: number) => void
  name: string
}) {
  return (
    <div className="sr-pager">
      <button
        className="rr-icon"
        disabled={size < 2}
        aria-label={'Previous ' + name}
        onClick={() => choose((index + size - 1) % size)}
      >
        <ChevronLeft />
      </button>
      <span>
        {index + 1} / {size}
      </span>
      <button
        className="rr-icon"
        disabled={size < 2}
        aria-label={'Next ' + name}
        onClick={() => choose((index + 1) % size)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
function Land({ atlas, research, src, view, initial, inspectLot, target }: Props & { target?: Street }) {
  const { data, open } = useDesk()
  const [q, set] = useState(target?.name || initial)
  const [filter, change] = useState<'All' | 'Not saved' | 'Saved'>(target ? 'Not saved' : 'All')
  const [key, select] = useState('')
  const [subdivision, filterArea] = useState('')
  const [failed, fail] = useState('')
  const areas = [...new Set(research.land.map((l) => l.subdivision))].sort()
  const matches =
    filter === 'Not saved'
      ? remainingLots(atlas, data.sites || [], q)
      : lotResults(atlas, q, data.sites || [], filter)
  const results = matches.filter(
    (r) =>
      (!subdivision || r.lot.subdivision === subdivision) &&
      (!target || target.name !== q || r.street.id === target.id),
  )
  const index = Math.max(
    0,
    results.findIndex(({ lot }) => lotKey(lot) === key),
  )
  const current = results[index]
  const search = (query: string) => {
    set(query)
    select('')
  }
  const controls = (
    <div className="sr-filters">
      <div className="sr-search">
        <Search />
        <input
          type="text"
          aria-label="Find land"
          placeholder="Find a lot"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {q && (
          <button aria-label="Clear land search" onClick={() => search('')}>
            <X />
          </button>
        )}
      </div>
      <select
        aria-label="Filter land"
        value={filter}
        onChange={(e) => {
          change(e.target.value as typeof filter)
          select('')
        }}
      >
        <option value="All">All lots</option>
        <option>Not saved</option>
        <option value="Saved">Saved lots</option>
      </select>
    </div>
  )
  if (!current)
    return (
      <section className="rr-card">
        {controls}
        <NoRows title="No matching lots">
          <button
            className="rr-link"
            onClick={() => {
              search('')
              change('All')
              filterArea('')
            }}
          >
            Show all {research.land.length} lots
          </button>
        </NoRows>
      </section>
    )
  const { lot, street, saved } = current
  const frame = atlas.areas[street.area]
  const area = street.area
  const address = lotName(lot, street)
  const project = projectFor(lot.subdivision)
  const nearby = results.filter((r) => r.street.area === area && r !== current)
  const coordinates = location(frame, lot.x, lot.y)
  const save = () =>
    open({
      kind: 'site',
      coordinates,
      draft: saved || lotDraft(lot, street),
    })
  return (
    <div className="sc-grid sr-land">
      <section className="rr-card">
        {controls}
        <div className="sr-picker">
          <select aria-label="Choose mapped lot" value={lotKey(lot)} onChange={(e) => select(e.target.value)}>
            {results.map(({ lot: item, street: road, saved: marked }) => (
              <option key={lotKey(item)} value={lotKey(item)}>
                {lotName(item, road)}
                {marked ? ' · Saved' : ''}
              </option>
            ))}
          </select>
          <Pager
            name="lot"
            size={results.length}
            index={index}
            choose={(i) => select(lotKey(results[i].lot))}
          />
        </div>
        <ResearchPhoto
          key={lotKey(lot)}
          subject="lot"
          label={'Approximate outline of lot ' + lot.lot + ' on a 2024 aerial'}
          initial={frameView(Math.max(1, frame.size / 310), lot.x, lot.y)}
          tag={failed === area ? 'Lot map' : '2024 aerial'}
          note={failed === area ? 'Photo unavailable. Lot outlines only.' : undefined}
          open={inspectLot ? () => inspectLot(lot) : undefined}
        >
          <image width="1000" height="1000" href={src(area + '-2024')} onError={() => fail(area)} />
          {nearby.map((other) => (
            <path
              key={lotKey(other.lot)}
              d={other.lot.outline}
              vectorEffect="non-scaling-stroke"
              className="sr-neighbor"
              onClick={() => select(lotKey(other.lot))}
            >
              <title>{lotName(other.lot, other.street)}</title>
            </path>
          ))}
          <path className="sr-selected" d={lot.outline} vectorEffect="non-scaling-stroke" />
        </ResearchPhoto>
        <div className="sr-caption">
          <span>
            <i />
            Lot {lot.lot} · approximate
          </span>
          <span className="sr-desktop">USDA NAIP</span>
          <button className="rr-link sr-mobile" onClick={save}>
            {saved ? 'Saved lot' : 'Review lot'}
            <ChevronRight />
          </button>
        </div>
        <label className="sr-areas">
          Subdivision
          <select
            value={subdivision}
            onChange={(e) => {
              filterArea(e.target.value)
              search('')
            }}
          >
            <option value="">All mapped areas</option>
            {areas.map((name) => (
              <option key={name} value={name}>
                {name} · {research.land.filter((l) => l.subdivision === name).length}
              </option>
            ))}
          </select>
        </label>
      </section>
      <section className="rr-card sr-detail" aria-live="polite">
        <div className="sr-intro">
          <span className="sr-kicker">
            <LandPlot />
            No home mapped
          </span>
          <h2>{address}</h2>
          <p>{lot.subdivision}</p>
        </div>
        <div className="sr-facts">
          <div>
            <small>Lot</small>
            <b>{lot.lot}</b>
          </div>
          <div>
            <small>Mapped area</small>
            <b>~{fmt(lot.sqft)} sq ft</b>
          </div>
          <div>
            <small>City zoning</small>
            <b>R-1</b>
          </div>
        </div>
        <div className="sr-why">
          {saved?.study?.observation && (
            <div className="sr-noted">
              <b>{saved.study.observation}</b>
              <small>
                Recorded for {shortDate(saved.study.observed)} · {saved.actor}
              </small>
            </div>
          )}
          <h3>Why check here?</h3>
          <p>
            Nixa’s map shows no residential building on this lot. We found no matching new home permit in the
            January–October reports.
          </p>
          <p>
            The lot may already be owned by a builder or under construction. Check the parcel and current use
            first.
          </p>
        </div>
        <button className={'rr-btn' + (saved ? '' : ' gold')} onClick={save}>
          {saved ? <BookmarkCheck /> : <Bookmark />}
          {saved ? 'Open saved lot' : 'Review & save lot'}
        </button>
        {inspectLot && (
          <button className="rr-btn sc-inspect" onClick={() => inspectLot(lot)}>
            <MapPinned />
            Check on area map
          </button>
        )}
        <div className="sr-links">
          <button className="rr-link" onClick={() => view(street, saved?.id)}>
            <MapPinned />
            Street history
          </button>
          <a
            className="rr-link"
            {...external}
            href={project ? 'https://www.nixa.com/project/' + project + '/' : communityMap}
          >
            {project ? 'City project' : 'City map'}
            <ArrowUpRight />
          </a>
        </div>
        <details className="sr-more">
          <summary>
            How the map was checked
            <ChevronDown />
          </summary>
          <p>
            Of {fmt(research.addresses)} address points on {atlas.streets.length} streets,{' '}
            {research.land.length} passed the initial check. The gold outline shows the selected lot. White
            outlines show other matching lots.
          </p>
          <p>
            The{' '}
            <a href={communityMap} {...external}>
              city map
            </a>{' '}
            uses separate layers for addresses ({shortDate(research.dates.addresses)}), lots (
            {shortDate(research.dates.lots)}) and residential buildings ({shortDate(research.dates.houses)}).
            Those are 2026 map updates. The USDA NAIP photo is from 2024.
          </p>
          <p>
            {atlas.unmapped} new home permits had no usable address. An older photo and a missing map entry
            can’t prove that land is empty, buildable or for sale.
          </p>
        </details>
      </section>
    </div>
  )
}

function Activity({ atlas, research, src }: Props) {
  const { data, open } = useDesk()
  const activity = research.work
    .map((area) => ({
      ...area,
      records: [...area.records].sort((a, b) => b.month - a.month),
    }))
    .sort((a, b) => b.records[0].month - a.records[0].month || a.name.localeCompare(b.name))
  const [index, select] = useState(0)
  const [unavailable, fail] = useState(false)
  const area = activity[index]
  const key = workKey(area)
  const saved = data.sites?.find((s) => s.study?.reference === key)
  const save = () =>
    open({
      kind: 'site',
      draft: saved || {
        ...draftFor(),
        title: area.name + ', Nixa · area review',
        step: 'Check site condition',
        study: { ...emptyNotes, county: 'Christian', reference: key },
        notes:
          'Street-level permit activity only. ' +
          area.records.map((p) => months[p.month] + ' 2026 · ' + p.id).join(', '),
      },
    })
  return (
    <div className="sc-grid sr-activity">
      <section className="rr-card">
        <div className="sr-picker">
          <select
            aria-label="Choose a street with renovation activity"
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            {activity.map((s, i) => (
              <option value={i} key={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <Pager name="renovation street" size={activity.length} index={index} choose={select} />
        </div>
        <ResearchPhoto
          key={area.name}
          subject="renovation area"
          label={area.name + ' in Nixa. Entire street only.'}
          initial={frameView(1000 / 320, ...area.center)}
          tag={unavailable ? 'Street line' : '2024 aerial'}
        >
          <image width="1000" height="1000" href={src('city-2024')} onError={() => fail(true)} />
          <circle
            fill="#e9be6a20"
            stroke="#ffe2acaa"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
            cx={area.center[0]}
            cy={area.center[1]}
            r="27"
          />
          <path className="sr-road" d={area.path} vectorEffect="non-scaling-stroke" />
          <path className="sr-road light" d={area.path} vectorEffect="non-scaling-stroke" />
        </ResearchPhoto>
        <div className="sr-caption">
          <span>
            <i />
            Whole street
          </span>
          <span>USDA NAIP</span>
        </div>
      </section>
      <section className="rr-card sr-detail">
        <div className="sr-intro">
          <span className="sr-kicker">
            <Hammer />
            Reported work
          </span>
          <h2>{area.name}</h2>
          <p>Nixa, Missouri · 2026</p>
        </div>
        <div className="sr-permits">
          {area.records.map((record) => (
            <a key={record.id} {...external} href={atlas.reports[record.month] + '#page=' + record.page}>
              <FileText />
              <div>
                <b>{record.id.startsWith('RALT') ? 'Residential alteration' : 'Residential addition'}</b>
                <small>
                  {months[record.month]} 2026 · {record.id} · Page {record.page}
                </small>
              </div>
              <ArrowUpRight />
            </a>
          ))}
        </div>
        <p>
          A permit tells you someone planned work on this street. It doesn’t tell you which homes need repairs
          or who wants to sell.
        </p>
        <button className="rr-btn gold" onClick={save}>
          {saved ? <BookmarkCheck /> : <Bookmark />}
          {saved ? 'Open saved area' : 'Save area'}
        </button>
        <div className="sr-why">
          <h3>Spotted something in person?</h3>
          <p>
            Start a separate site for the address. Record what you saw and when, then set a reminder to check
            it.
          </p>
          <button
            className="rr-link"
            onClick={() =>
              open({
                kind: 'site',
                draft: {
                  ...draftFor(),
                  step: 'Check site condition',
                  study: { ...emptyNotes, county: 'Christian' },
                },
                section: 'condition',
              })
            }
          >
            <Plus />
            Record an observation
          </button>
        </div>
      </section>
    </div>
  )
}

function Development({ atlas, view, watchedOnly }: Props & { watchedOnly: string }) {
  const { data, busy, save, flash, open } = useDesk()
  const [watching, filter] = useState(!!watchedOnly)
  const rows = atlas.streets
    .map((s) => {
      const item = data.sites?.find((site) => site.street === s.id && site.x === null)
      const through = !item?.done ? item?.study?.watchThrough || 0 : 0
      return { s, item, through, pending: unreviewed(s, through), ...trend(s) }
    })
    .sort(
      (a, b) =>
        b.pending - a.pending || b.delta - a.delta || b.recent - a.recent || a.s.name.localeCompare(b.s.name),
    )
  const reports = atlas.reports.length
  const watched = rows.filter(({ through }) => !!through)
  const [a, b, c, d] = months.slice(reports - 4, reports)
  const list = watching
    ? watched.sort((a, b) => Number(b.s.id === watchedOnly) - Number(a.s.id === watchedOnly))
    : rows
  function watch(street: Street, existing?: Site, stop = false) {
    const draft = existing || { ...draftFor(street), step: 'Review new permits' as const }
    const study = { ...(draft.study || emptyNotes), watchThrough: stop ? 0 : reports }
    if (existing?.done) {
      open({ kind: 'site', draft: existing })
      return
    }
    void save('crm/site', { ...draft, study }, () =>
      flash(stop ? 'Stopped watching. Your notes are saved.' : 'Watching ' + street.name),
    )
  }
  const active = rows.filter(({ recent }) => recent > 0).length
  const highest = Math.max(1, ...atlas.streets.flatMap((s) => s.months))
  return (
    <section className="rr-card sr-build">
      <div className="sr-overview">
        <div>
          <span className="sr-kicker">
            <Building2 />
            Nixa · New residential permits
          </span>
          <h2>
            {active} streets with permits in {c}–{d}
          </h2>
        </div>
        <div className="rr-choices">
          <button aria-pressed={!watching} onClick={() => filter(false)}>
            All streets
          </button>
          <button aria-pressed={watching} onClick={() => filter(true)}>
            Watching · {watched.length}
          </button>
        </div>
      </div>
      <p>
        Watch a street to see new permits when another city report is added to Scout. Reports are checked
        manually. Tap a street for its map and history.
      </p>
      {!list.length ? (
        <NoRows title="No streets on watch">
          <button className="rr-link" onClick={() => filter(false)}>
            Browse streets
          </button>
        </NoRows>
      ) : (
        <div className="sr-trends">
          <div className="sr-trend heading">
            <span>Street · 2026</span>
            <span className="sr-history">Jan–{d} by month</span>
            <span>
              {a}–{b}
            </span>
            <span>
              {c}–{d}
            </span>
            <span>Change</span>
            <span />
          </div>
          {list.map(({ s, item, previous, recent, delta, through, pending }) => (
            <div key={s.id} className="sr-entry">
              <div className="sr-trend">
                <button className="sr-goto" onClick={() => view(s)}>
                  {s.name}
                  {pending > 0 && <small>{pending} new since review</small>}
                </button>
                <div
                  className="sr-history"
                  role="img"
                  aria-label={'Monthly permits for ' + s.name + ': ' + s.months.join(', ')}
                >
                  {s.months.map((n, i) => (
                    <i
                      key={i}
                      className={n ? 'has-data' : ''}
                      title={months[i] + ' · ' + n}
                      style={{ height: Math.max(2, Math.round((30 * n) / highest)) }}
                    />
                  ))}
                </div>
                <span>{previous}</span>
                <span>{recent}</span>
                <b className={delta > 0 ? 'gain' : ''}>
                  {delta > 0 ? '+' : ''}
                  {delta || '—'}
                </b>
                <button
                  className={'rr-btn' + (through ? ' on' : '')}
                  disabled={busy}
                  aria-label={(item?.done ? 'Reopen ' : through ? 'Stop watching ' : 'Watch ') + s.name}
                  title={item?.done ? 'Open finished site' : through ? 'Stop watching' : 'Watch this street'}
                  aria-pressed={!!through}
                  onClick={() => watch(s, item, !!through)}
                >
                  {through || item?.done ? <BookmarkCheck /> : <Bookmark />}
                  <span>{item?.done ? 'Finished' : through ? 'Watching' : 'Watch'}</span>
                </button>
              </div>
              {(!!s.projects?.length || !!through) && (
                <div className="sr-project">
                  {s.projects?.map((p) => (
                    <a key={p.name} href={p.href} {...external}>
                      Nearby · {p.name}
                      <ArrowUpRight />
                    </a>
                  ))}
                  {!!through && item && (
                    <>
                      <button onClick={() => open({ kind: 'site', draft: item, question: s.ask })}>
                        Notes &amp; reminder
                      </button>
                      {through < reports && (
                        <button disabled={busy} onClick={() => watch(s, item)}>
                          Mark reviewed through {d}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <a className="rr-link" href={projectTracker} {...external}>
        Nixa project tracker <ArrowUpRight />
      </a>
    </section>
  )
}

export function ResearchView(props: Props) {
  const [mode, choose] = useState<'Next up' | 'Land' | 'New builds' | 'Renovations'>(
    props.startNext ? 'Next up' : 'Land',
  )
  const [target, focus] = useState<Street>()
  const [watchedOnly, onlyWatched] = useState('')
  const [landVisit, restart] = useState(0)
  const [visited, showLand] = useState(!props.startNext)
  function switchTo(item: typeof mode, street?: Street, watch = '') {
    if (item === 'Land') {
      showLand(true)
      if (street) {
        focus(street)
        restart((n) => n + 1)
      }
    }
    onlyWatched(watch)
    choose(item)
    if (street || watch) window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const { research } = props
  return (
    <div className="sr-discover">
      <div className="sr-modes">
        {(['Next up', 'Land', 'New builds', 'Renovations'] as const).map((item, i) => {
          const Icon = [ListChecks, LandPlot, Building2, Hammer][i]
          return (
            <button key={item} onClick={() => switchTo(item)} aria-pressed={mode === item}>
              <Icon />
              {item}
            </button>
          )
        })}
        <small>
          {mode === 'Next up'
            ? ''
            : mode === 'Land'
              ? research.land.length + ' lots to check'
              : mode === 'New builds'
                ? 'Through October 2026'
                : research.work.reduce((n, w) => n + w.records.length, 0) +
                  ' permits on ' +
                  research.work.length +
                  ' streets'}
        </small>
      </div>
      {mode === 'Next up' && (
        <ScoutNext
          atlas={props.atlas}
          src={props.src}
          street={(s) => switchTo('Land', s)}
          permits={(id) => switchTo('New builds', undefined, id)}
        />
      )}
      {visited && (
        <div hidden={mode !== 'Land'}>
          <Land {...props} target={target} key={landVisit} />
        </div>
      )}
      {mode === 'New builds' && <Development {...props} watchedOnly={watchedOnly} />}
      {mode === 'Renovations' && <Activity {...props} />}
    </div>
  )
}
