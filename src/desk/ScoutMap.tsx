import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronsLeftRight,
  Crosshair,
  MapPin,
  MapPinPlus,
  Minus,
  Plus,
  Route,
  X,
} from 'lucide-react'
import { isPin, type Frame, type Point, type Site, type Street } from './scouting'

import { clamp, frameView } from './mapMotion'
import { useFrame } from './useMapDrag'

export function PhotoControls({
  subject,
  reset,
  zoom,
  level,
  max,
}: {
  subject: string
  reset?: () => void
  zoom: (d: number) => void
  level: number
  max: number
}) {
  return (
    <div className="sc-zoom">
      {reset && (
        <button aria-label={'Center on ' + subject} title={'Center on ' + subject} onClick={reset}>
          <Crosshair />
        </button>
      )}
      <button
        aria-label={'Zoom in' + (subject === 'street' ? '' : ' on ' + subject)}
        onClick={() => zoom(1)}
        disabled={level >= max}
      >
        <Plus />
      </button>
      <button
        aria-label={'Zoom out' + (subject === 'street' ? '' : ' on ' + subject)}
        onClick={() => zoom(-1)}
        disabled={level <= 1}
      >
        <Minus />
      </button>
    </div>
  )
}

type Props = {
  street: Street
  frame: Frame
  src: (name: string) => string
  sites: Site[]
  pin?: Site
  visit: (s: Site) => void
  drop: (p: Point) => void
  save: () => void
  saved: boolean
  spot: number
}
export function Aerial({ street, frame, src, sites, pin, visit, drop, save, saved, spot }: Props) {
  const map = useRef<HTMLDivElement>(null)
  const action = useRef<HTMLButtonElement>(null)
  const { view, set, events, reset } = useFrame(pin ? frameView(2, pin.x!, pin.y!) : frameView(1), 3)
  const [split, slide] = useState(pin ? 0 : 40)
  const [road, show] = useState(true)
  const [place, placing] = useState<Point | null>(null)
  const [failed, fail] = useState(false)
  const [loaded, ready] = useState(0)
  const [spotlight, highlight] = useState(false)
  const { zoom, x, y } = view
  const metres = frame.size / zoom > 2000 ? 500 : 100
  const pos = (a: number, b: number) => ({
    left: 50 + ((a - x) * zoom) / 10 + '%',
    top: 50 + ((b - y) * zoom) / 10 + '%',
  })
  const change = frame.change
  useEffect(() => {
    if (!spot || !change) return
    const next = frameView(2, change.x, change.y)
    set(next)
    slide(Math.round(50 + ((change.x - next.x) * next.zoom) / 10))
    show(false)
    placing(null)
    highlight(true)
    map.current?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [spot, change])
  const pinning = !!place
  useEffect(() => {
    if (zoom === 1) highlight(false)
  }, [zoom])
  useEffect(() => {
    if (pinning) action.current?.focus({ preventScroll: true })
  }, [pinning])
  const framePoint = (cx: number, cy: number): Point => {
    const b = map.current!.getBoundingClientRect()
    return [
      Math.round(clamp(x + (((cx - b.left) / b.width - 0.5) * 1000) / zoom, 0, 1000)),
      Math.round(clamp(y + (((cy - b.top) / b.height - 0.5) * 1000) / zoom, 0, 1000)),
    ]
  }
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      placing(null)
      return
    }
    const step = e.shiftKey ? 5 : 30
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0
    const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0
    if (!dx && !dy) return
    e.preventDefault()
    if (place)
      placing([
        Math.round(clamp(place[0] + dx, x - 500 / zoom, x + 500 / zoom)),
        Math.round(clamp(place[1] + dy, y - 500 / zoom, y + 500 / zoom)),
      ])
  }
  const style = { width: 100 * zoom + '%', height: 100 * zoom + '%', ...pos(0, 0) }
  const available = loaded >= 2 && !failed
  const label = street.name + ' in Nixa, MO'
  const togglePlace = () => {
    if (place) placing(null)
    else {
      placing([Math.round(x), Math.round(y)])
      highlight(false)
    }
  }
  const pick = (point: Point) => {
    placing(null)
    drop(point)
  }
  return (
    <>
      <div className="sc-buttons">
        {place ? (
          <>
            <button className="rr-btn" onClick={togglePlace}>
              <X />
              Cancel
            </button>
            <button className="rr-btn gold" onClick={() => pick(place)}>
              <Check />
              Use crosshair
            </button>
          </>
        ) : (
          <>
            <button className="rr-btn" onClick={save}>
              {saved ? <BookmarkCheck /> : <Bookmark />}
              {saved ? 'Street saved' : 'Save street'}
            </button>
            <button className="rr-btn gold" disabled={!available} onClick={togglePlace}>
              <MapPinPlus />
              Drop pin
            </button>
          </>
        )}
      </div>
      <div ref={map} className={'sc-aerial' + (zoom > 1 ? ' enlarged' : '') + (place ? ' placing' : '')}>
        {[2024, 2020].map((year) => (
          <div
            className="sc-layer"
            key={year}
            style={year === 2020 ? { clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' } : {}}
          >
            <img
              alt={year + ' aerial around ' + label}
              style={style}
              draggable={false}
              src={src(street.area + '-' + year)}
              onError={() => fail(true)}
              onLoad={() => ready((v) => v + 1)}
            />
          </div>
        ))}
        {!available ? (
          <div role="status" className="sc-wait">
            {failed ? 'Photos unavailable. Reopen the map to try again.' : 'Loading both photos…'}
          </div>
        ) : (
          <>
            {road && (
              <svg style={style} aria-hidden="true" className="sc-line" viewBox="0 0 1000 1000">
                <path d={street.path} vectorEffect="non-scaling-stroke" />
                <path d={street.path} vectorEffect="non-scaling-stroke" />
              </svg>
            )}
            {spotlight && change && <span className="sc-spot" style={pos(change.x, change.y)} />}
            {!place && (
              <div
                className="sc-pan"
                role="group"
                aria-label="Drag to pan. Pinch or double-tap to zoom. Arrow keys move the photo."
                {...events}
              />
            )}
            {!place && (
              <div className="sc-divider" style={{ left: split + '%' }}>
                <span>
                  <ChevronsLeftRight />
                </span>
                <input
                  style={{ left: 'calc(-' + split + '% - 18px)' }}
                  type="range"
                  className="sc-slider"
                  min={0}
                  max={100}
                  value={split}
                  aria-label="Compare aerial photos"
                  aria-valuetext={split + '% 2020, ' + (100 - split) + '% 2024'}
                  onChange={(e) => slide(+e.target.value)}
                />
              </div>
            )}
            {!place &&
              sites
                .filter((s) => isPin(s))
                .map((s) => (
                  <button
                    key={s.id}
                    title={s.title}
                    aria-label={'Open ' + s.title}
                    className={'sc-pin' + (s.done ? ' finished' : '')}
                    style={pos(s.x!, s.y!)}
                    onClick={() => visit(s)}
                  >
                    <MapPin />
                  </button>
                ))}
            {place && (
              <>
                <button
                  ref={action}
                  className="sc-drop"
                  onKeyDown={keys}
                  aria-label="Select pin location. Tap the photo, or use arrows and Enter."
                  onClick={(e) => pick(e.detail ? framePoint(e.clientX, e.clientY) : place)}
                />
                <span className="sc-target" style={pos(...place)}>
                  <Crosshair />
                </span>
                <span className="sc-instruction">Tap the spot you want to save</span>
              </>
            )}
            {split > 13 && <span className="sc-year before">2020</span>}
            {split < 87 && <span className="sc-year after">2024</span>}
            {!place && (
              <PhotoControls
                subject="street"
                level={zoom}
                max={3}
                reset={
                  zoom > 1 || pin
                    ? () => {
                        reset()
                        highlight(false)
                      }
                    : undefined
                }
                zoom={(by) => {
                  set(frameView(clamp(zoom + by, 1, 3), x, y))
                  if (zoom + by <= 1) highlight(false)
                }}
              />
            )}
            <div className="sc-scale">
              <span style={{ width: ((metres * zoom) / frame.size) * 100 + '%' }}>{metres} m</span>
            </div>
          </>
        )}
      </div>
      <div className="sc-map-controls">
        <div className="rr-choices">
          {[100, 50, 0].map((v, i) => (
            <button
              key={v}
              disabled={!available || !!place}
              aria-pressed={v === 50 ? split !== 0 && split !== 100 : split === v}
              onClick={() => slide(v)}
            >
              {['2020', 'Compare', '2024'][i]}
            </button>
          ))}
        </div>
        <button
          className="sc-road"
          disabled={!available}
          aria-pressed={road}
          title="Toggle approximate 2026 street line"
          onClick={() => show(!road)}
        >
          <Route />
          2026 street
        </button>
      </div>
    </>
  )
}
