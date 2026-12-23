import { useState } from 'react'
import { PhotoCheck } from './PhotoCheck'
import { ArrowUpRight, Check, ChevronDown, ChevronRight, Clipboard, Plus } from 'lucide-react'
import { useDesk } from './shared'
import { shortDate } from './model'
import { CountyHint } from './CountyMap'
import {
  builderFor,
  changeNotes,
  counties,
  goals,
  hasRecord,
  introduction,
  observations,
  providers,
  records,
  type ResearchNotes,
} from './research'

const external = { target: '_blank', rel: 'noreferrer' }

export function Copy({ value, label }: { value: string; label: string }) {
  const [state, set] = useState('')
  return (
    <>
      <button
        className="rr-link"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('Copied')
            setTimeout(() => set(''), 2200)
          } catch {
            set('manual')
          }
        }}
      >
        {state === 'Copied' ? <Check /> : <Clipboard />}
        {state === 'Copied' ? state : label}
      </button>
      {state === 'manual' && (
        <input
          readOnly
          aria-label="Select text to copy"
          value={value}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </>
  )
}
export const offices = {
  Christian: {
    parcel: 'https://christiangis.integritygis.com/H5/Index.html?viewer=christian',
    deeds: 'https://www.christiancountymo.gov/offices/recorders-office/',
    taxes: 'https://www.christiancountymo.gov/how-do-i/real-estate-tax/',
  },
  Greene: {
    parcel: 'https://greenecountymo.gov/assessor/search/',
    deeds: 'https://greenecountymo.gov/recorder/',
    taxes: 'https://greenecountymo.gov/collector/search/',
  },
}
const advice: Record<Exclude<ResearchNotes['observation'], ''>, string> = {
  'No building visible': 'Confirm the lot boundary, utilities and current plans before discussing a build.',
  'Building already there':
    'The map may be behind. Record the date and finish the site if it no longer fits.',
  'Roof or gutter damage': 'Check the date of the photo or visit. Ask whether repairs are already complete.',
  'Broken window or door':
    'Confirm what you saw from a public place or with permission. A broken window tells you nothing about occupancy.',
  'Siding or masonry damage':
    'Record the visible detail. Leave the cause and repair cost to a qualified professional.',
  'Work in progress': 'Check for a recent permit before suggesting more work.',
  'No visible issue': 'Keep the date so the next person knows when this was checked.',
  'Could not tell': 'A closer, permitted view is needed. Leave the condition open.',
}
export function SiteResearch({
  value,
  update,
  title,
  today,
  section,
}: {
  value: ResearchNotes
  update: (r: ResearchNotes) => void
  title: string
  today: string
  section?: 'condition' | 'records'
}) {
  const r = value
  const { data } = useDesk()
  const [expanded, expand] = useState<string>(section || '')
  const agency = r.county && r.county !== 'Other' ? offices[r.county] : undefined
  const patch = (changes: Partial<ResearchNotes>) => update(changeNotes(r, changes))
  const selected = builderFor(r)
  const draft = introduction(r)
  const header = (id: string, label: string, sub: string) => (
    <button
      type="button"
      className="sr-fold"
      onClick={() => expand(expanded === id ? '' : id)}
      aria-expanded={expanded === id}
    >
      <span>
        {label}
        <small>{sub}</small>
      </span>
      <ChevronDown />
    </button>
  )
  return (
    <div className="sr-record">
      {header(
        'records',
        'County records',
        r.owner
          ? 'Owner in notes · ' + r.owner + (hasRecord(r) ? ' · Checked ' + shortDate(r.checked) : '')
          : 'Add a parcel number or owner to these notes',
      )}
      {expanded === 'records' && (
        <div className="sr-fields">
          <label>
            County
            <select
              value={r.county}
              onChange={(e) => patch({ county: e.target.value as ResearchNotes['county'] })}
            >
              <option value="">Choose a county</option>
              {counties.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {title.includes(',') && (
            <CountyHint title={title} county={r.county} pick={(county) => patch({ county })} />
          )}
          {agency && (
            <>
              <p>
                Search the address on the county map. Match the lot to its legal description, then check the
                latest deed with the recorder.
              </p>
              {title.trim() && (
                <Copy key={title} value={title.replace(/, Nixa$/, '')} label="Copy site name" />
              )}
              <div className="sr-links">
                <a className="rr-link" {...external} href={agency.parcel}>
                  Parcel search <ArrowUpRight />
                </a>
                <a className="rr-link" {...external} href={agency.deeds}>
                  Recorder <ArrowUpRight />
                </a>
              </div>
            </>
          )}
          {r.county === 'Other' && (
            <p>Use the local county’s property and deed records. Enter the county in your notes.</p>
          )}
          {r.county && (
            <>
              <label>
                Parcel number
                <input
                  maxLength={60}
                  autoComplete="off"
                  value={r.parcel}
                  onChange={(e) => patch({ parcel: e.target.value })}
                />
              </label>
              <label>
                Owner of record
                <input
                  maxLength={120}
                  autoComplete="off"
                  value={r.owner}
                  onChange={(e) => patch({ owner: e.target.value, checked: '' })}
                />
              </label>
              <label>
                Source
                <select
                  value={r.record}
                  onChange={(e) => patch({ record: e.target.value as ResearchNotes['record'], checked: '' })}
                >
                  <option value="">Choose a source</option>
                  {records.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Record checked on
                <input
                  type="date"
                  value={r.checked}
                  max={today}
                  disabled={!r.record || !r.parcel.trim() || !r.owner.trim()}
                  onChange={(e) => patch({ checked: e.target.value })}
                />
              </label>
              <small>
                Use only information you’re allowed to keep. A name on a map may be out of date. Record checks
                don’t give permission to contact anyone.
              </small>
            </>
          )}
        </div>
      )}
      {header('condition', 'Site condition', r.observation || 'Record a field observation')}
      {expanded === 'condition' && (
        <div className="sr-fields">
          <PhotoCheck enabled={!!data.canReviewPhoto} />
          <label>
            What did you see?
            <select
              value={r.observation}
              onChange={(e) =>
                patch({
                  observation: e.target.value as ResearchNotes['observation'],
                  observed: e.target.value ? r.observed || today : '',
                })
              }
            >
              <option value="">No observation</option>
              {observations.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {r.observation && (
            <>
              <label>
                Observed on
                <input
                  type="date"
                  required
                  value={r.observed}
                  max={today}
                  onChange={(e) => patch({ observed: e.target.value })}
                />
              </label>
              <p>{advice[r.observation]}</p>
            </>
          )}
          <small>Use a visit or a photo you have permission to review. Add the details in Notes.</small>
        </div>
      )}
      {header(
        'builder',
        'Builder options',
        r.doNotContact ? 'Do not contact' : selected?.name || r.goal || 'Choose by the owner’s goal',
      )}
      {expanded === 'builder' && (
        <div className="sr-fields">
          <label className="rr-check">
            <input
              type="checkbox"
              checked={r.doNotContact}
              onChange={(e) => patch({ doNotContact: e.target.checked })}
            />
            Do not contact about this site
          </label>
          {!r.doNotContact && (
            <>
              <label>
                What does the owner want?
                <select
                  value={r.goal}
                  onChange={(e) => patch({ goal: e.target.value as ResearchNotes['goal'] })}
                >
                  <option value="">Not discussed</option>
                  {goals.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {r.goal && (
                <>
                  {providers
                    .filter((p) => p.goal === r.goal)
                    .map((p) => (
                      <div key={p.id} className="sr-firm">
                        <button
                          type="button"
                          aria-pressed={p.id === r.builder}
                          onClick={() => patch({ builder: p.id === r.builder ? '' : p.id })}
                        >
                          {p.id === r.builder ? <Check /> : <Plus />}
                          {p.name}
                        </button>
                        <small>{p.why}</small>
                        <a {...external} className="rr-link" href={p.href}>
                          View services <ArrowUpRight />
                        </a>
                      </div>
                    ))}
                  <small>
                    These companies publish relevant services. Confirm location, timing and interest with
                    them. No partnership is implied.
                  </small>
                </>
              )}
              {selected &&
                (!hasRecord(r) ? (
                  <button type="button" className="rr-link" onClick={() => expand('records')}>
                    Check the owner record first <ChevronRight />
                  </button>
                ) : (
                  <>
                    <label>
                      Owner approved an introduction to {selected.name} on
                      <input
                        type="date"
                        max={today}
                        value={r.permission}
                        onChange={(e) => patch({ permission: e.target.value })}
                      />
                    </label>
                    <small>
                      Leave blank unless the owner specifically agreed. Clearing this date removes the draft.
                    </small>
                  </>
                ))}
              {draft && (
                <div className="sr-firm">
                  <b>Introduction draft</b>
                  <p>{draft}</p>
                  <Copy key={draft} label="Copy draft" value={draft} />
                  <small>Nothing is sent from Scout.</small>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
