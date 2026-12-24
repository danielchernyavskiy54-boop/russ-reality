import { useEffect, useState, useRef, lazy, Suspense, type CSSProperties } from 'react'
import {
  Map as LibreMap,
  Marker,
  setWorkerUrl,
  setWorkerCount,
  ScaleControl,
  type StyleSpecification,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Minus, Plus, Maximize2, Minimize2 } from 'lucide-react'
import { streetStyle } from './desk/mapStyle'
import { packPins, missouriBounds, type Box, type Pin } from './idxSearch'
import { money } from './data'

export type MapProps = {
  viewport: Box | null
  bounds: Box | null | undefined
  pins: Pin[]
  onSelect: (id: string) => void
  onBounds: (box: Box) => void
  onStack: (box: Box) => void
  onList: () => void
}
const Lite = lazy(() => import('./StreetCanvas'))
const label = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
export const pinLabel = (p: Pin) => (p.count > 1 ? String(p.count) : label.format(p.price!))
export const pinHint = (p: Pin) =>
  p.count > 1 ? 'Zoom to ' + p.count + ' properties' : money(p.price!) + ', preview property'
// An offset price tag points back to the listing's location.
export function pricePointer([dx, dy]: [number, number]): CSSProperties {
  const distance = Math.hypot(dx, dy)
  if (distance <= 16) return {}
  return {
    '--pin-angle': Math.atan2(-dy, -dx) + 'rad',
    '--pin-length': distance + 'px',
  } as CSSProperties
}
export const zoomBox = (b: Box): Box =>
  [b[0] - 0.000003, b[1] - 0.000003, b[2] + 0.000003, b[3] + 0.000003].map((n) => +n.toFixed(6)) as Box
function publicStyle(): StyleSpecification {
  const s = streetStyle()
  const base = s.sources.base
  if (base.type !== 'vector') throw Error('Unsupported street map')
  const root = window.location.origin + '/api/idx/'
  // Only the base cartography, including its roads and labels. No office tile
  // source, trace layer, aerial, address or parcel route belongs on this map.
  return {
    version: 8,
    glyphs: root + 'font/{fontstack}/{range}',
    sources: {
      base: {
        type: 'vector',
        tiles: [root + 'streets/{z}/{x}/{y}'],
        minzoom: 5,
        maxzoom: 15,
        bounds: missouriBounds,
      },
    },
    layers: s.layers.filter((l) => l.type === 'background' || ('source' in l && l.source === 'base')),
  }
}
export const area: Box = [-94.65, 36.48, -91.5, 38.5]
export default function SearchMap(props: MapProps) {
  const el = useRef<HTMLDivElement>(null)
  const [ready, set] = useState<LibreMap | null>(null)
  const [lite, fallback] = useState(false)
  const [wide, full] = useState(false)
  const [failed, warn] = useState(false)
  const live = useRef(props)
  live.current = props
  const fitted = useRef(false)
  const initialBounds = useRef('')
  const byUser = useRef(false)
  const sent = useRef('')
  const [layout, reflow] = useState(0)
  const fit = (map: LibreMap, box: Box, margin = 68, ms = 0) => {
    const [w, s, e, n] = box
    if (e === w && s === n) map.easeTo({ center: [w, s], zoom: 15, duration: ms })
    else
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: margin, maxZoom: 17, duration: ms, linear: true },
      )
  }
  useEffect(() => {
    if (!el.current || lite) return
    let map: LibreMap
    try {
      setWorkerUrl(workerUrl)
      setWorkerCount(2)
      map = new LibreMap({
        container: el.current,
        style: publicStyle(),
        center: [-93.28, 37.05],
        zoom: 8,
        minZoom: 5,
        maxZoom: 18,
        maxPitch: 0,
        renderWorldCopies: false,
        maxBounds: missouriBounds,
        attributionControl: false,
        dragRotate: false,
        touchPitch: false,
        pitchWithRotate: false,
        cooperativeGestures: false,
        clickTolerance: 5,
        fadeDuration: 100,
        trackResize: true,
        refreshExpiredTiles: false,
        pixelRatio: Math.min(2, window.devicePixelRatio || 1),
      })
    } catch {
      fallback(true)
      return
    }
    map.touchZoomRotate.disableRotation()
    map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 75 }), 'bottom-left')
    map.on('error', () => warn(true))
    map.on('webglcontextlost', () => fallback(true))
    map.on('click', () => live.current.onSelect(''))
    map.on('movestart', (event) => {
      if (event.originalEvent) byUser.current = true
      if (byUser.current) live.current.onSelect('')
    })
    map.on('moveend', () => {
      if (!byUser.current) return
      byUser.current = false
      const b = map.getBounds()
      const box: Box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
      sent.current = box.map((n) => n.toFixed(6)).join(',')
      live.current.onBounds(box)
    })
    const observer = new ResizeObserver(() => {
      map.resize()
      reflow((n) => n + 1)
    })
    observer.observe(el.current)
    set(map)
    return () => {
      observer.disconnect()
      map.remove()
    }
  }, [lite])
  const key = props.viewport?.map((n) => n.toFixed(6)).join(',') || ''
  useEffect(() => {
    if (!ready || lite) return
    if (key && props.viewport) {
      if (!fitted.current || key !== sent.current) fit(ready, props.viewport, 0)
      sent.current = key
      fitted.current = true
    } else if (!key && props.bounds !== undefined) {
      const target = props.bounds || area
      if (!sent.current && fitted.current && initialBounds.current === target.join(',')) return
      fit(ready, target)
      initialBounds.current = target.join(',')
      sent.current = ''
      fitted.current = true
    }
  }, [ready, key, props.bounds, lite])
  useEffect(() => {
    if (!ready || lite) return
    const markers: Marker[] = []
    const node = ready.getContainer()
    const visible = packPins(
      props.pins,
      (point) => {
        const pixel = ready.project(point)
        return [pixel.x, pixel.y]
      },
      [node.clientWidth, node.clientHeight],
    )
    for (const pin of visible) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'idxPin ' + (pin.count === 1 ? 'idxAmount' : 'idxGroup')
      btn.setAttribute('aria-label', pinHint(pin))
      btn.textContent = pinLabel(pin)
      if (pin.id) {
        for (const [name, value] of Object.entries(pricePointer(pin.offset)))
          btn.style.setProperty(name, value)
      }
      btn.onclick = (e) => {
        e.stopPropagation()
        if (pin.id) {
          live.current.onSelect(pin.id)
          return
        }
        if (!pin.box) return
        const [w, s, east, n] = pin.box
        if (ready.getZoom() > 16.8 || (east - w < 0.00002 && n - s < 0.00002)) {
          live.current.onStack(zoomBox(pin.box))
          return
        }
        byUser.current = true
        fit(ready, pin.box, 68, 260)
      }
      markers.push(
        new Marker({ element: btn, anchor: 'center', offset: pin.offset, subpixelPositioning: true })
          .setLngLat(pin.point)
          .addTo(ready),
      )
    }
    return () => {
      for (const m of markers) m.remove()
    }
  }, [ready, props.pins, lite, layout])
  useEffect(() => {
    if (!wide) return
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Escape') full(false)
    }
    document.addEventListener('keydown', stop)
    return () => document.removeEventListener('keydown', stop)
  }, [wide])
  const zoom = (delta: number) => {
    if (!ready) return
    byUser.current = true
    ready.zoomTo(ready.getZoom() + delta, { duration: 220 })
  }
  return (
    <>
      {lite ? (
        <Suspense fallback={<div className="idxMapWait">Opening streets…</div>}>
          <Lite {...props} wide={wide} toggle={() => full(!wide)} />
        </Suspense>
      ) : (
        <>
          <div ref={el} className="idxCanvas" role="region" aria-label="Map of properties for sale" />
          <div className="idxMapButtons">
            <button aria-label="Zoom in" onClick={() => zoom(1)}>
              <Plus size={20} />
            </button>
            <button aria-label="Zoom out" onClick={() => zoom(-1)}>
              <Minus size={20} />
            </button>
            <button
              aria-label={wide ? 'Exit expanded map' : 'Expand map'}
              className="idxScaleMap"
              aria-expanded={wide}
              onClick={() => full(!wide)}
            >
              {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          </div>
          {failed && (
            <div className="idxMapFail">
              Some streets didn’t load. <button onClick={props.onList}>Use list</button>
            </div>
          )}
        </>
      )}
      <div className="idxMapCredits">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap
        </a>
        <a href="https://protomaps.com" target="_blank" rel="noreferrer">
          Protomaps
        </a>
        <a href="/api/idx/font/license" target="_blank" rel="noreferrer">
          Licenses
        </a>
      </div>
    </>
  )
}
