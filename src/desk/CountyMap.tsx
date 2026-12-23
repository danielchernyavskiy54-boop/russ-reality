import { useEffect, useState } from 'react'
import { useDesk } from './shared'
import { officeRequest } from '../officeApi'
import { countyAdvice, validCountyIndex, type CountyIndex, type LocalCounty } from './county'
import { locationFields } from './ownerRecords'

type MapData = CountyIndex | null
// One address-only map per open workspace. No site, name, or file is sent.
export function createCountyLoader() {
  let loading: Promise<MapData> | undefined
  return () => {
    loading ??= officeRequest<CountyIndex>('scout/counties')
      .then((data) => (validCountyIndex(data) ? data : null))
      .catch(() => null)
      .then((data) => {
        if (!data) loading = undefined
        return data
      })
    return loading
  }
}

export function useCountyIndex() {
  const { loadCounties } = useDesk()
  const [index, set] = useState<MapData>()
  useEffect(() => {
    let live = true
    if (!loadCounties) set(null)
    else
      loadCounties().then((data) => {
        if (live) set(data)
      })
    return () => {
      live = false
    }
  }, [loadCounties])
  return index
}

export function MapSources({ index }: { index: CountyIndex }) {
  return (
    <details className="sr-map-sources">
      <summary>County map sources</summary>
      <small>
        Scout matches the street and city to a single address point from Springfield or Nixa and checks
        Missouri county boundaries. Coverage is partial. Map prepared {index.asOf}. Verify the parcel with the
        county.
      </small>
      <small>{index.notice}</small>
    </details>
  )
}

export function CountyHint({
  title,
  county,
  pick,
}: {
  title: string
  county: string
  pick: (county: LocalCounty) => void
}) {
  const index = useCountyIndex()
  const advice = countyAdvice(index, { ...locationFields(title), county })
  if (!index || (!advice.county && !advice.issue)) return null
  return (
    <div className="sr-county-hint">
      {advice.issue ? (
        <small>{advice.issue}</small>
      ) : !county ? (
        <button type="button" className="rr-link" onClick={() => pick(advice.county!)}>
          Use {advice.county} County
        </button>
      ) : null}
      <MapSources index={index} />
    </div>
  )
}
