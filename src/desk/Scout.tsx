import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  FileText,
  MapPin,
  MapPinned,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { officeRequest } from '../officeApi'
import { NoRows, Sheet, useDesk, type Panel } from './shared'
import { shiftDay, shortDate, when, stamp } from './model'
import {
  clusters,
  count,
  draftFor,
  emerging,
  inPeriod,
  isPin,
  location,
  matchesSite,
  months,
  periods,
  rankedStreets,
  reportUrl,
  sameView,
  sortedSites,
  steps,
  summary,
  type Atlas,
  type Period,
  type Point,
  type Site,
  type Street,
} from './scouting'
import { Aerial, PhotoControls } from './ScoutMap'
import { useFrame } from './useMapDrag'
import { frameView } from './mapMotion'
import { ResearchView } from './ScoutResearch'
import { SiteResearch } from './SiteResearch'
import { emptyNotes } from './research'
import { degrees, parcelPin, pinOf, type Pin, type Inspection } from './region'
import './scout.css'

const Region = lazy(() => import('./Region'))
const OwnerCheck = lazy(() => import('./OwnerCheck'))
const Property = lazy(() => import('./Property'))

export function SiteSheet({ draft, coordinates, question, section }: Extract<Panel, { kind: 'site' }>) {
  const { busy, save, data, people, open, go, show, flash, today } = useDesk()
  const [form, set] = useState(draft)
  const original = 'id' in draft ? draft : null
  const individual = (!form.street || isPin(form)) && !form.study?.reference.startsWith('work-')
  const [removing, remove] = useState(false)
  const [changed, edit] = useState(false)
  const [leaving, warn] = useState(false)
  const live = original && data.sites.find((s) => s.id === original.id)
  const stale = original && original.revision !== live?.revision
  const contact = people.find((p) => p.id === form.person)
  const withQuestion = [form.notes.trim(), question].filter(Boolean).join('\n')
  const patch = (values: Partial<Site>) => {
    set({ ...form, ...values })
    edit(true)
    warn(false)
    remove(false)
  }
  const finish = (note: string) => {
    open(null)
    flash(note)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!busy && !stale && form.title.trim())
      void save('crm/site', form, () => finish(original ? 'Site updated' : 'Site saved'))
  }
  const close = () => (changed && !stale ? warn(true) : open(null))
  return (
    <Sheet title={original ? 'Saved site' : 'Save a site'} close={close}>
      {stale && (
        <div className="rr-issue" role="alert">
          {live
            ? 'This site changed while you were editing. Copy any notes you want to keep.'
            : 'This site was removed.'}
          {live && (
            <button className="rr-link" onClick={() => open({ kind: 'site', draft: live })}>
              Open latest
            </button>
          )}
        </div>
      )}
      {leaving && (
        <div
          className="rr-task"
          role="alert"
          ref={(el) => {
            if (el) el.closest('dialog')?.scrollTo({ top: 0, behavior: 'instant' })
          }}
        >
          <b>Discard your edits?</b>
          <div className="rr-actions">
            <button className="rr-link" onClick={() => warn(false)}>
              Keep editing
            </button>
            <button className="rr-danger" onClick={() => open(null)}>
              Discard
            </button>
          </div>
        </div>
      )}
      <form className="rr-section sc-editor" onSubmit={submit}>
        <fieldset disabled={busy || !!stale}>
          {(form.street || form.pin) && (
            <div className="rr-line">
              <MapPin />
              <div>
                <b>{form.pin ? 'Area map pin' : isPin(form) ? 'Map pin · Nixa' : 'Whole street · Nixa'}</b>
                {(coordinates || form.pin) && (
                  <small>Approx. {coordinates || (form.pin && degrees(form.pin))}</small>
                )}
              </div>
              {original && !changed && (
                <button
                  className="rr-link"
                  type="button"
                  onClick={() => go('Scout', 'All', String(original.id))}
                >
                  Show on map <ArrowUpRight />
                </button>
              )}
            </div>
          )}
          {(coordinates || form.pin) && (
            <a
              className="rr-link sc-external"
              target="_blank"
              rel="noreferrer"
              href={
                'https://www.google.com/maps/search/?api=1&query=' +
                encodeURIComponent((coordinates || degrees(form.pin!)).replace(' ', ''))
              }
            >
              View pin in Google Maps <ArrowUpRight />
            </a>
          )}
          <label>
            Site name or address
            <input
              data-start={!original && !form.title ? true : undefined}
              value={form.title}
              required
              maxLength={100}
              placeholder="Street, city or landmark"
              onChange={(e) => patch({ title: e.target.value })}
            />
          </label>
          {individual && (
            <SiteResearch
              value={form.study || { ...emptyNotes, county: form.street ? 'Christian' : '' }}
              title={form.title}
              today={today}
              section={section}
              update={(study) => patch({ study })}
            />
          )}
          <label>
            Next step
            <select value={form.step} onChange={(e) => patch({ step: e.target.value as Site['step'] })}>
              {steps.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Follow-up date{' '}
            <input type="date" value={form.due} onChange={(e) => patch({ due: e.target.value })} />
          </label>
          <div className="sc-days">
            {['Today', 'Tomorrow', 'In a week', 'No date'].map((v, i) => {
              const value = i === 3 ? '' : shiftDay(today, [0, 1, 7][i])
              return (
                <button
                  type="button"
                  key={v}
                  aria-pressed={value === form.due}
                  onClick={() => patch({ due: value })}
                >
                  {v}
                </button>
              )
            })}
          </div>
          <label>
            Notes
            <textarea
              value={form.notes}
              rows={4}
              maxLength={1000}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="What did you notice? What still needs checking?"
            />
          </label>
          {question && !form.notes.includes(question) && withQuestion.length <= 1000 && (
            <button className="sc-add-question" type="button" onClick={() => patch({ notes: withQuestion })}>
              <span>
                <Plus />
                Add this question to notes
              </span>
              <small>{question}</small>
            </button>
          )}
          {people.length > 0 && (
            <label>
              Link an existing lead
              <select
                value={form.person ?? ''}
                onChange={(e) => patch({ person: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">No lead linked</option>
                {[...people]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.label} · #{p.id}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {contact && !changed && !form.study?.doNotContact && (
            <button type="button" className="rr-link" onClick={() => show(contact.id)}>
              Open {contact.name} <ArrowUpRight />
            </button>
          )}
          {original && (
            <label className="rr-check">
              <input
                type="checkbox"
                checked={form.done}
                onChange={(e) => patch({ done: e.target.checked })}
              />
              Finished researching this site
            </label>
          )}
          <button
            type="submit"
            className="rr-btn gold"
            disabled={busy || !form.title.trim() || (!!original && !changed)}
          >
            <Check />
            {original ? 'Save changes' : 'Save site'}
          </button>
        </fieldset>
      </form>
      <small>
        {original
          ? 'Updated by ' + original.actor + ' · ' + stamp(original.updated)
          : 'Shared with the office. A due date puts this on Today. No one gets contacted.'}
      </small>
      {original &&
        !stale &&
        (removing ? (
          <div className="rr-task">
            <b>Delete this site and its notes?</b>
            <p>Any linked lead stays in the office.</p>
            <div className="rr-actions">
              <button className="rr-btn" disabled={busy} onClick={() => remove(false)}>
                Keep site
              </button>
              <button
                className="rr-danger"
                disabled={busy}
                onClick={() =>
                  void save('crm/remove-site', { id: original.id, revision: original.revision }, () =>
                    finish('Site deleted'),
                  )
                }
              >
                Delete site
              </button>
            </div>
          </div>
        ) : (
          <button className="rr-danger" disabled={busy} onClick={() => remove(true)}>
            <Trash2 /> Delete site
          </button>
        ))}
    </Sheet>
  )
}

function Saved({ atlas, view, report }: { atlas: Atlas; view: (s: Site) => void; report: (p: Pin) => void }) {
  const { data, open, today } = useDesk()
  const [q, search] = useState('')
  const [filter, choose] = useState('Open')
  const sites = data.sites || []
  const results = sortedSites(
    sites.filter((s) => matchesSite(s, q) && (filter === 'All' || s.done === (filter === 'Finished'))),
  )
  return (
    <section className="rr-card sc-list">
      <div className="rr-head">
        <input
          aria-label="Search saved sites"
          type="search"
          placeholder="Find a site or note"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <div className="rr-choices">
          {['Open', 'Finished', 'All'].map((f) => (
            <button key={f} aria-pressed={f === filter} onClick={() => choose(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      {!results.length && (
        <NoRows title={sites.length ? 'No matching sites' : 'Your first site starts here'}>
          {sites.length
            ? 'Try another filter or search.'
            : 'Search for an address, then choose Save site to keep it here.'}
        </NoRows>
      )}
      {results.map((s) => {
        const street = atlas.streets.find((a) => a.id === s.street)
        return (
          <div key={s.id} className="sc-row">
            <button
              onClick={() =>
                open({
                  kind: 'site',
                  draft: s,
                  question: street?.ask,
                  coordinates:
                    street && isPin(s) ? location(atlas.areas[street.area], s.x!, s.y!) : undefined,
                })
              }
            >
              {s.done ? <CircleCheck /> : <MapPin />}
              <span>
                <b>{s.title}</b>
                {s.study?.owner && <small>Owner in notes · {s.study.owner}</small>}
                <small>
                  {s.step}
                  {s.study?.doNotContact ? ' · Do not contact' : s.study?.goal ? ' · ' + s.study.goal : ''}
                  {s.notes ? ' · ' + s.notes : ''}
                </small>
              </span>
              <span className={!s.done && s.due && s.due < today ? 'late' : ''}>
                {s.done ? 'Finished' : s.due ? when(s.due, today) : 'No date'}
              </span>
              <ChevronRight />
            </button>
            {pinOf(atlas, s) && (
              <button
                className="rr-icon"
                aria-label={'Property report for ' + s.title}
                title="Property report"
                onClick={() => report({ title: s.title, point: pinOf(atlas, s)!, source: 'Saved', saved: s })}
              >
                <FileText />
              </button>
            )}
            {(street || s.pin) && (
              <button
                className="rr-icon"
                aria-label={'Show ' + s.title + ' on map'}
                title="Show on map"
                onClick={() => view(s)}
              >
                <MapPinned />
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}

export const imagePath = (name: string) => '/api/office/scout/' + name + '.jpg'
type Photos = (name: string) => string
function Directory({
  atlas,
  src,
  choose,
  period,
  change,
  search,
  query,
}: {
  atlas: Atlas
  src: Photos
  choose: (s: Street) => void
  period: Period
  change: (v: Period) => void
  search: (q: string) => void
  query: string
}) {
  const { view, events, step, reset } = useFrame(frameView(1), 4)
  const pos = (x: number, y: number) => ({
    left: 50 + ((x - view.x) * view.zoom) / 10 + '%',
    top: 50 + ((y - view.y) * view.zoom) / 10 + '%',
  })
  const [group, select] = useState(-1)
  const [failed, fail] = useState(false)
  const ranked = rankedStreets(atlas.streets, period, query)
  const areas = clusters(ranked)
  const rows = areas[group] ? ranked.filter((s) => areas[group].streets.includes(s)) : ranked
  const sum = (ss: Street[]) => ss.reduce((n, s) => n + inPeriod(s, period), 0)
  return (
    <div className="sc-grid">
      <section className="rr-card sc-overview">
        <div className="sc-caption">
          <b>Nixa, Missouri</b>
          <span>{period === 'All' ? 'Jan–Oct' : 'Jul–Oct'} 2026</span>
        </div>
        {!failed ? (
          <div className="sc-city sc-movable" role="group" aria-label="Nixa permit map" {...events}>
            <img
              draggable={false}
              style={{ ...pos(0, 0), width: view.zoom * 100 + '%', height: view.zoom * 100 + '%' }}
              src={src('city-2024')}
              alt="2024 aerial view of Nixa"
              onError={() => fail(true)}
            />
            {areas.map((a, i) => (
              <button
                key={a.streets[0].id}
                data-map-marker=""
                style={pos(a.x, a.y)}
                aria-label={sum(a.streets) + ' permits near ' + a.streets[0].name}
                title={a.streets.map((s) => s.name).join(' · ')}
                aria-pressed={group === i}
                onClick={() => select(group === i ? -1 : i)}
              >
                {sum(a.streets)}
              </button>
            ))}
            <PhotoControls
              subject="city map"
              level={view.zoom}
              max={4}
              reset={view.zoom > 1 ? reset : undefined}
              zoom={(by) => step(by > 0 ? 2 : 0.5)}
            />
          </div>
        ) : (
          <p className="sc-pad">Aerial unavailable. Choose a street from the list.</p>
        )}
        <small className="sc-pad">
          Tap a count for nearby streets. Each count includes the full street.
          {!failed && <span className="sc-attribution">2024 aerial · USDA NAIP</span>}
        </small>
      </section>
      <section className="rr-card sc-results">
        <div className="sc-pad">
          <div className="sc-search">
            <Search />
            <input
              type="search"
              aria-label="Find a street or development"
              placeholder="Find a street or development"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                select(-1)
              }}
            />
          </div>
          <div className="rr-choices">
            {periods.map((p) => (
              <button
                key={p}
                aria-pressed={p === period}
                onClick={() => {
                  change(p)
                  select(-1)
                }}
              >
                {p}
              </button>
            ))}
          </div>
          {period === 'New since July' && (
            <small>Streets with permits in July–October and none recorded in January–June.</small>
          )}
          <div className="rr-line">
            <b aria-live="polite">
              {rows.length} {rows.length === 1 ? 'street' : 'streets'} · {sum(rows)}{' '}
              {sum(rows) === 1 ? 'permit' : 'permits'}
            </b>
            {group >= 0 && (
              <button className="rr-link" onClick={() => select(-1)}>
                All areas <X />
              </button>
            )}
          </div>
        </div>
        <div className="sc-scroll">
          {!rows.length && (
            <NoRows title="No streets found">Try a different period or a shorter name.</NoRows>
          )}
          {rows.map((s) => (
            <button key={s.id} onClick={() => choose(s)}>
              <span>{s.name}</span>
              <i>
                <i style={{ width: (100 * inPeriod(s, period)) / inPeriod(rows[0], period) + '%' }} />
              </i>
              <b>{inPeriod(s, period)}</b>
              <ChevronRight />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
function Brief({
  street,
  atlas,
  save,
  pin,
  focusChange,
  find,
}: {
  street: Street
  atlas: Atlas
  save: () => void
  pin: Site | undefined
  focusChange: () => void
  find: () => void
}) {
  const n = count(street)
  const change = atlas.areas[street.area].change
  const lots = atlas.research?.land.filter((l) => l.street === street.id).length || 0
  const high = Math.max(...street.months)
  const question =
    street.ask ||
    (emerging(street)
      ? 'Which plans cover this street, and who can confirm the current phase?'
      : 'Where can I check which lots have road access and utility connections?')
  return (
    <section className="rr-card sc-brief">
      <div className="sc-pad">
        <div className="sc-count">
          <strong>{n}</strong>
          <div>
            <h3>New residential {n === 1 ? 'permit' : 'permits'}</h3>
            <small>Jan–Oct 2026 · Entire street</small>
          </div>
        </div>
        <div className="sc-bars" aria-label="Monthly permits">
          {street.months.map((v, i) => (
            <a
              key={i}
              href={reportUrl(atlas, street, i)}
              target="_blank"
              rel="noreferrer"
              aria-label={months[i] + ' 2026, ' + v + ' permits. Open city report PDF.'}
              title={'Open ' + months[i] + ' permit report'}
            >
              <b>{v || '–'}</b>
              <i className={v ? '' : 'none'} style={{ height: Math.max(2, (v / high) * 45) }} />
              <span>{months[i]}</span>
            </a>
          ))}
        </div>
        <small className="sc-fine">
          <FileText /> Choose a month to open its city report.
        </small>
        <p>{street.body || summary(street)}</p>
        {lots > 0 && (
          <button className="rr-link sr-find-link" onClick={find}>
            Review {lots} {lots === 1 ? 'lot' : 'lots'} on this street <ChevronRight />
          </button>
        )}
        {street.projects && (
          <div className="sc-projects">
            <small>Nearby</small>
            {street.projects.map((p) => (
              <a key={p.href} href={p.href} rel="noreferrer" target="_blank">
                {p.name} <ArrowUpRight />
              </a>
            ))}
          </div>
        )}
      </div>
      {pin && (
        <button className="sc-pin-info sc-pad" onClick={save}>
          <MapPin />
          <span>
            <b>{pin.title}</b>
            <small>
              {pin.done ? 'Finished' : pin.step + ' · ' + (pin.due ? shortDate(pin.due) : 'No date')}
            </small>
          </span>
          <ChevronRight />
        </button>
      )}
      {change && (
        <button className="sc-cue sc-pad" onClick={focusChange}>
          <span>
            See a nearby change <ArrowUpRight />
          </span>
          <span>{change.text}</span>
        </button>
      )}
      <div className="sc-pad sc-ask">
        <h3>Ask about this street</h3>
        <p>{question}</p>
        {street.warning && <small>{street.warning}</small>}
      </div>
    </section>
  )
}
function Sources({ atlas }: { atlas: Atlas }) {
  const mapped = atlas.streets.reduce((n, s) => n + count(s), 0)
  return (
    <details className="sc-sources">
      <summary>
        <CircleHelp />
        Where these numbers come from <ChevronDown />
      </summary>
      <p>
        The{' '}
        <a href="https://www.nixa.com/building-permit-data-reports/" target="_blank" rel="noreferrer">
          city’s January–October 2026 reports
        </a>{' '}
        list {mapped + atlas.unmapped} distinct new residential construction permits (RNC). We could place{' '}
        {mapped} on {atlas.streets.length} streets. The other {atlas.unmapped} had no address. A permit can
        cover multiple homes. The city’s summary uses different categories. Reports after June omit applicant
        names.
      </p>
      <p>
        The{' '}
        <a
          href="https://imagery.msdis.missouri.edu/arcgis/rest/services/NAIP"
          target="_blank"
          rel="noreferrer"
        >
          USDA aerials
        </a>{' '}
        predate these permits. The gold line follows the approximate route on{' '}
        <a href="https://www.nixa.com/community-map/" target="_blank" rel="noreferrer">
          Nixa’s 2026 map
        </a>
        . Check the parcel, zoning, utilities and current availability separately. A photo cannot establish
        vacancy or intent to sell.
      </p>
      <p>
        Earlier image checks flagged places to compare. The notes describe visible changes in the surrounding
        area. They don’t tie a permit to a specific lot.
      </p>
    </details>
  )
}

export function ScoutBoard({
  atlas,
  src = imagePath,
  focus = '',
}: {
  atlas: Atlas
  src?: Photos
  focus?: string
}) {
  const { data, open } = useDesk()
  const sites = data.sites || []
  const target = sites.find((s) => String(s.id) === focus)
  const startNext = focus === 'next'
  const [screen, setScreen] = useState<
    'map' | 'directory' | 'saved' | 'find' | 'area' | 'owners' | 'property'
  >(
    focus === 'owners' || focus === 'trace'
      ? 'owners'
      : focus === 'area' || target?.pin
        ? 'area'
        : focus === 'saved'
          ? 'saved'
          : (focus === 'find' || startNext) && atlas.research
            ? 'find'
            : target
              ? 'map'
              : 'property',
  )
  const [more, expand] = useState(false)
  const [hasReport, loadReport] = useState(screen === 'property')
  const [reportRequest, request] = useState<{ pin: Pin; data?: Inspection }>()
  const report = (pin?: Pin, data?: Inspection) => {
    expand(false)
    loadReport(true)
    if (pin) request({ pin, data })
    setScreen('property')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const [jump, enter] = useState<Pin | undefined>(
    target?.pin ? { point: target.pin, title: target.title, source: 'Saved', saved: target } : undefined,
  )
  const [hasArea, showArea] = useState(screen === 'area')
  const [jumpData, transfer] = useState<Inspection>()
  const areaMap = (p?: Pin, data?: Inspection) => {
    expand(false)
    showArea(true)
    if (p) {
      enter({ ...p })
      transfer(data)
    }
    setScreen('area')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const [finder, narrow] = useState(screen === 'find' ? { query: '', visit: 1 } : null)
  const [period, setPeriod] = useState<Period>('All')
  const [query, search] = useState('')
  const [streetId, setStreet] = useState(target?.street || 'turtle')
  const [marked, mark] = useState(target?.id)
  const [spot, look] = useState(0)
  const street = atlas.streets.find((s) => s.id === streetId) || atlas.streets[0]
  const ranked = rankedStreets(atlas.streets, period, query)
  const choices = ranked.some((s) => s === street) ? ranked : rankedStreets(atlas.streets, 'All')
  const index = choices.indexOf(street)
  const frame = atlas.areas[street.area]
  const here = sites.filter((s) => (isPin(s) ? sameView(atlas, street.id, s.street) : s.street === street.id))
  const whole = here.find((s) => !isPin(s))
  const pin = here.find((s) => s.id === marked && isPin(s))
  const view = (s: Street, id?: number) => {
    mark(id)
    setStreet(s.id)
    setScreen('map')
    look(0)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const edit = (s: Site) =>
    open({
      kind: 'site',
      draft: s,
      question: atlas.streets.find((r) => r.id === s.street)?.ask,
      coordinates: isPin(s) ? location(frame, s.x!, s.y!) : undefined,
    })
  const drop = (p: Point) => {
    const existing = here.find((s) => s.x === p[0] && s.y === p[1])
    if (existing) return edit(existing)
    const draft = draftFor(street, p)
    let n = 1
    while (here.some((s) => s.title === street.name + ' · Pin ' + n)) n++
    draft.title = street.name + ' · Pin ' + n
    open({ kind: 'site', draft, question: street.ask, coordinates: location(frame, ...p) })
  }
  return (
    <div className="sc-board">
      <div className="sc-nav">
        <h1>Scout</h1>
        <div className="rr-choices sc-workspaces" role="group" aria-label="Scout tools">
          <button aria-pressed={screen === 'property'} onClick={() => report()}>
            Search
          </button>
          <button aria-pressed={screen === 'area'} onClick={() => areaMap()}>
            Area map
          </button>
          <button
            aria-pressed={screen === 'saved'}
            onClick={() => {
              expand(false)
              setScreen('saved')
            }}
          >
            Saved{sites.length ? ' · ' + sites.length : ''}
          </button>
          <button
            aria-expanded={more}
            aria-controls="sc-extra"
            aria-pressed={more || ['find', 'map', 'owners', 'directory'].includes(screen)}
            onClick={() => expand(!more)}
          >
            More <ChevronDown />
          </button>
        </div>
        {screen !== 'property' && (
          <button
            className="rr-link"
            aria-label="Add site"
            title="Add site"
            onClick={() => open({ kind: 'site', draft: draftFor() })}
          >
            <Plus />
            <span>Add site</span>
          </button>
        )}
      </div>
      <div
        hidden={!more}
        id="sc-extra"
        onKeyDown={(e) => {
          if (e.key === 'Escape') expand(false)
        }}
      >
        <div className="rr-card sc-extra">
          {atlas.research && (
            <button
              aria-pressed={screen === 'find'}
              onClick={() => {
                narrow((current) => current || { query: '', visit: 1 })
                setScreen('find')
                expand(false)
              }}
            >
              <b>Find sites</b>
              <small>New builds, lots and follow-ups</small>
            </button>
          )}
          <button
            aria-pressed={screen === 'map'}
            onClick={() => {
              setScreen('map')
              expand(false)
            }}
          >
            <b>Street photos · Nixa</b>
            <small>Compare two years of aerial photos</small>
          </button>
          <button
            aria-pressed={screen === 'directory'}
            onClick={() => {
              setScreen('directory')
              expand(false)
            }}
          >
            <b>City map · Nixa</b>
            <small>Browse local streets and permits</small>
          </button>
          <button
            aria-pressed={screen === 'owners'}
            onClick={() => {
              setScreen('owners')
              expand(false)
            }}
          >
            <b>Owner check</b>
            <small>Compare your records with county files</small>
          </button>
        </div>
      </div>
      {hasReport && (
        <div hidden={screen !== 'property'}>
          <Suspense fallback={<p role="status">Opening property search…</p>}>
            <Property atlas={atlas} request={reportRequest} areaMap={areaMap} />
          </Suspense>
        </div>
      )}
      {finder && atlas.research && (
        <div hidden={screen !== 'find'}>
          <ResearchView
            key={finder.visit}
            atlas={atlas}
            research={atlas.research}
            src={src}
            view={view}
            inspectLot={(lot) => areaMap(parcelPin(atlas, lot))}
            initial={finder.query}
            startNext={startNext && finder.visit === 1 && !finder.query}
          />
        </div>
      )}
      {hasArea && (
        <div hidden={screen !== 'area'}>
          <Suspense fallback={<p role="status">Opening the area map…</p>}>
            <Region
              atlas={atlas}
              start={jump}
              initialInspection={jumpData}
              visible={screen === 'area'}
              report={report}
            />
          </Suspense>
        </div>
      )}
      {screen === 'owners' ? (
        <Suspense fallback={<p role="status">Opening owner check…</p>}>
          <OwnerCheck />
        </Suspense>
      ) : screen === 'area' || screen === 'find' || screen === 'property' ? null : screen === 'directory' ? (
        <Directory
          atlas={atlas}
          src={src}
          choose={(s) => view(s)}
          period={period}
          change={setPeriod}
          search={search}
          query={query}
        />
      ) : screen === 'saved' ? (
        <Saved
          atlas={atlas}
          report={report}
          view={(s) => {
            const location = pinOf(atlas, s)
            if (s.pin && location) areaMap({ point: location, title: s.title, source: 'Saved', saved: s })
            else view(atlas.streets.find((r) => r.id === s.street)!, s.id)
          }}
        />
      ) : (
        <div className="sc-grid">
          <section className="rr-card sc-map">
            <div className="sc-caption">
              <button
                className="sc-title"
                onClick={() => setScreen('directory')}
                aria-label={'Choose street, ' + street.name}
              >
                <span>
                  {street.name}
                  <ChevronDown />
                </span>
                <small>Nixa, MO · {frame.size.toLocaleString('en-US')} m across</small>
              </button>
              <div className="sc-arrows">
                {choices.length > 1 && (
                  <>
                    <button
                      className="rr-icon"
                      aria-label="Previous street"
                      onClick={() => view(choices[(index + choices.length - 1) % choices.length])}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      className="rr-icon"
                      aria-label="Next street"
                      onClick={() => view(choices[(index + 1) % choices.length])}
                    >
                      <ChevronRight />
                    </button>
                  </>
                )}
              </div>
            </div>
            <Aerial
              key={street.id + '-' + (marked || 0)}
              street={street}
              src={src}
              frame={frame}
              sites={here}
              pin={pin}
              visit={edit}
              drop={drop}
              spot={spot}
              save={() =>
                whole ? edit(whole) : open({ kind: 'site', draft: draftFor(street), question: street.ask })
              }
              saved={!!whole}
            />
          </section>
          <Brief
            street={street}
            atlas={atlas}
            pin={pin}
            save={() => pin && edit(pin)}
            focusChange={() => look((n) => n + 1)}
            find={() => {
              narrow((current) => ({ query: street.name, visit: (current?.visit || 0) + 1 }))
              setScreen('find')
              window.scrollTo({ top: 0, behavior: 'instant' })
            }}
          />
        </div>
      )}
      {['map', 'directory', 'find'].includes(screen) && <Sources atlas={atlas} />}
    </div>
  )
}

export function Scout({ focus }: { focus: string }) {
  const [atlas, set] = useState<Atlas>()
  const [error, fail] = useState(false)
  const [retry, again] = useState(0)
  useEffect(() => {
    let active = true
    fail(false)
    officeRequest<Atlas>('scout')
      .then((a) => {
        if (active) set(a)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [retry])
  if (atlas) return <ScoutBoard atlas={atlas} focus={focus} />
  return error ? (
    <div role="alert" className="rr-issue">
      Scout didn’t load.{' '}
      <button className="rr-link" onClick={() => again((r) => r + 1)}>
        Try again
      </button>
    </div>
  ) : (
    <p role="status">Opening Scout…</p>
  )
}
