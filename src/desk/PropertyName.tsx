import { mapEditions, type PropertyFacts } from './region'
import type { Site } from './scouting'
import { comma, dateLabel, propertyRecord, savedOwnerFor, sizeLabel } from './property'
import './propertyName.css'

export function buildingNote(ref?: PropertyFacts['reference']) {
  if (ref?.buildings === undefined) return
  if (!ref.buildings)
    return ref.edge
      ? 'A building touches or is near the lot line. Check the boundary.'
      : 'No building outline on this lot. Verify on site.'
  return (
    ref.buildings.toLocaleString('en-US') +
    (ref.buildings === 1 ? ' building outline' : ' building outlines') +
    ' inside the lot' +
    (ref.edge ? ' · Check the edges' : '')
  )
}

export function PinDetails({
  reference,
  footprint,
}: {
  reference?: PropertyFacts['reference']
  footprint?: PropertyFacts['footprint']
}) {
  if (!reference && !footprint) return null
  const id = reference?.parcel
  return (
    <div className="sp-pin-details">
      {reference && (
        <>
          {id && (
            <span>
              Parcel under pin <b>{id}</b>
            </span>
          )}
          {reference.mapId && (
            <span>
              Local map ID <b>{reference.mapId}</b>
            </span>
          )}
          {reference.lot && (
            <span>
              Lot <b>{reference.lot}</b>
              {reference.subdivision && ' · ' + reference.subdivision}
            </span>
          )}
          {reference.sqft && (
            <span>
              Mapped lot <b>{sizeLabel(reference.sqft).replace('About ', '')}</b>
            </span>
          )}
          {buildingNote(reference) && <span>{buildingNote(reference)}</span>}
          <small>{mapEditions[reference.layer]} · Approximate boundaries</small>
        </>
      )}
      {footprint && (
        <span>
          Building footprint <b>~{comma(footprint.sqft)} sq ft</b>
        </span>
      )}
      {footprint && <small>Ground covered by the building. Living space may differ.</small>}
    </div>
  )
}

export default function PropertyName({
  facts,
  site,
  pending,
  failed,
  retry,
}: {
  facts?: PropertyFacts
  site?: Site
  pending?: boolean
  failed?: boolean
  retry: () => void
}) {
  const record = propertyRecord(facts)
  const saved = savedOwnerFor(site, record.parcel || facts?.reference?.parcel)
  const showSaved = saved && saved.name.toLowerCase() !== record.name?.toLowerCase()
  return (
    <div className="sp-identity" aria-live="polite" aria-atomic="true">
      {pending ? (
        <span>Checking the property record…</span>
      ) : failed ? (
        <span>Property record unavailable.</span>
      ) : record.name ? (
        <div>
          <small>{record.label}</small>
          <strong>{record.name}</strong>
          {record.status === 'tax' && <span>{record.note}</span>}
        </div>
      ) : (
        <div>
          <small>Property owner</small>
          <span>{record.note}</span>
          {record.status === 'retry' && (
            <button type="button" className="rr-link" onClick={retry}>
              Retry record
            </button>
          )}
        </div>
      )}
      {showSaved && (
        <div>
          <small>Owner in saved notes</small>
          <strong>{saved.name}</strong>
          {(saved.date || saved.source) && (
            <span>{[saved.source, saved.date && dateLabel(saved.date)].filter(Boolean).join(' · ')}</span>
          )}
        </div>
      )}
      {record.parcel && (
        <span>
          {record.status === 'partial'
            ? 'Parcel under pin'
            : facts?.county === 'Greene'
              ? '2023 parcel'
              : 'Parcel'}{' '}
          <b>{record.parcel}</b>
        </span>
      )}
      {!pending &&
        !failed &&
        facts?.reference &&
        (record.parcel || facts.reference.layer === 'nixa' ? (
          buildingNote(facts.reference) && <span>{buildingNote(facts.reference)}</span>
        ) : (
          <PinDetails reference={facts.reference} />
        ))}
    </div>
  )
}
