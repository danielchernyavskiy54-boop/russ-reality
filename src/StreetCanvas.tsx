// Dashboard's CPU renderer, restricted to public streets. Works without WebGL.
import { useLayoutEffect, useRef, useState, useEffect } from 'react'
import { Minus, Plus, Minimize2, Maximize2 } from 'lucide-react'
import RegionCanvas, { type HitTest } from './desk/RegionCanvas'
import { regionalCenter } from './desk/region'
import {
  clamp,
  projectPoint,
  unprojectPoint,
  moveCamera,
  worldSize,
  pointAt,
  type CameraView,
} from './desk/mapMotion'
import { useMapDrag } from './desk/useMapDrag'
import { packPins, missouriBounds, type Box, type Pin } from './idxSearch'
import { area, pinHint, pinLabel, pricePointer, zoomBox, type MapProps } from './SearchMap'
const layers = { addresses: false, parcels: false, noOutline: false, buildings: false }
function fit([w, s, e, n]: Box, width: number, height: number, pad = 68): CameraView {
  const [a, b] = projectPoint([w, s]),
    [c, d] = projectPoint([e, n])
  return {
    center: unprojectPoint([(a + c) / 2, (b + d) / 2]),
    zoom: clamp(
      Math.log2(
        Math.min(
          (width - 2 * pad) / Math.max(0.000001, c - a),
          (height - 2 * pad) / Math.max(0.000001, b - d),
        ) / 512,
      ),
      5,
      16.8,
    ),
  }
}
export default function StreetCanvas({
  viewport,
  bounds,
  pins,
  onSelect,
  onBounds,
  onStack,
  onList,
  wide,
  toggle,
}: MapProps & { wide: boolean; toggle: () => void }) {
  const el = useRef<HTMLDivElement>(null),
    pick = useRef<HitTest | null>(null),
    fitted = useRef('')
  const [dim, resize] = useState([0, 0])
  const [w, h] = dim
  const live = useRef<CameraView>({ center: regionalCenter.point, zoom: 8 })
  const [view, paint] = useState(live.current),
    [still, settle] = useState(live.current)
  const [problem, warn] = useState('')
  const draw = (next: CameraView) => {
    live.current = next
    paint(next)
  }
  const commit = (next = live.current) => {
    draw(next)
    settle(next)
    const [west, south] = pointAt(next, -w / 2, h / 2),
      [east, north] = pointAt(next, w / 2, -h / 2)
    const box: Box = [west, south, east, north]
    fitted.current = box.map((n) => n.toFixed(6)).join(',')
    onBounds(box)
  }
  const move = (step: number) => commit({ ...live.current, zoom: clamp(live.current.zoom + step, 5, 18) })
  const touch = useMapDrag((a, b) => draw(moveCamera(live.current, a, b, missouriBounds, 5)), commit)
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([entry]) => resize([entry.contentRect.width, entry.contentRect.height]))
    ro.observe(el.current!)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!w || !h || (!viewport && bounds === undefined)) return
    const key = viewport?.map((n) => n.toFixed(6)).join(',') || 'all/' + (bounds || area).join(',')
    if (key === fitted.current) return
    fitted.current = key
    const next = fit(viewport || bounds || area, w, h, viewport ? 0 : 68)
    draw(next)
    settle(next)
  }, [viewport, bounds, w, h])
  useEffect(() => {
    const node = el.current!
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      const step = clamp(-event.deltaY / 230, -1, 1)
      move(step)
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
  })
  const select = (pin: Pin) => {
    if (pin.id) {
      onSelect(pin.id)
      return
    }
    if (!pin.box) return
    const target = fit(pin.box, w, h)
    if (view.zoom > 16.6 || target.zoom <= view.zoom) onStack(zoomBox(pin.box))
    else commit(target)
  }
  const [cx, cy] = projectPoint(view.center),
    scale = worldSize(view.zoom)
  const [sx, sy] = projectPoint(still.center)
  const settledScale = worldSize(still.zoom)
  return (
    <>
      <div
        ref={el}
        {...touch}
        className="idxCanvas idxNoGL"
        role="region"
        aria-label="Map of properties for sale"
        onClick={(e) => {
          if (e.target === el.current) onSelect('')
        }}
      >
        <RegionCanvas
          publicStreets
          visible
          streets
          view={view}
          settled={still}
          screen={dim}
          layers={layers}
          pick={pick}
          pin={regionalCenter}
          pins={[]}
          warn={warn}
        />
        {packPins(
          pins,
          (point) => {
            const [x, y] = projectPoint(point)
            return [w / 2 + (x - sx) * settledScale, h / 2 + (y - sy) * settledScale]
          },
          [w, h],
        ).map((pin, i) => {
          const [x, y] = projectPoint(pin.point)
          return (
            <button
              data-map-marker=""
              className={'idxPin ' + (pin.id ? 'idxAmount' : 'idxGroup')}
              key={i}
              aria-label={pinHint(pin)}
              onClick={() => select(pin)}
              style={{
                left: w / 2 + (x - cx) * scale + pin.offset[0],
                top: h / 2 + (y - cy) * scale + pin.offset[1],
                ...(pin.id ? pricePointer(pin.offset) : {}),
              }}
            >
              {pinLabel(pin)}
            </button>
          )
        })}
      </div>
      <div className="idxMapButtons">
        <button aria-label="Zoom in" onClick={() => move(1)}>
          <Plus size={20} />
        </button>
        <button aria-label="Zoom out" onClick={() => move(-1)}>
          <Minus size={20} />
        </button>
        <button
          aria-label={wide ? 'Exit expanded map' : 'Expand map'}
          className="idxScaleMap"
          aria-expanded={wide}
          onClick={toggle}
        >
          {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      </div>
      {problem && (
        <div className="idxMapFail">
          {problem} <button onClick={onList}>Use list</button>
        </div>
      )}
    </>
  )
}
