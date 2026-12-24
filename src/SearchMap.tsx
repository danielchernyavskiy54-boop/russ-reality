import { useEffect, useState, useRef, lazy, Suspense } from 'react'
import { Map as LibreMap, Marker, setWorkerUrl, setWorkerCount, ScaleControl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Minus, Plus, Maximize2, Minimize2, Moon, Sun } from 'lucide-react'
import MapOutline from './MapOutline'
import { buyerMapStyle } from './buyerMapStyle'
import {
  mapHomes,
  packPrices,
  missouriBounds,
  type Box,
  type Pin,
  type Point,
  type LabelBox,
  type Located,
} from './idxSearch'
import { money } from './data'

export type MapProps = {
  viewport: Box | null
  bounds: Box | null | undefined
  pins: Pin[]
  outline: Point[] | null
  onOutline: (area: string) => void
  emphasis: string
  hover: (id: string) => void
  onSelect: (id: string, above?: boolean) => void
  onBounds: (box: Box) => void
  onList: () => void
}
const Lite = lazy(() => import('./StreetCanvas'))
const label = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
export const pinLabel = (p: Located) => label.format(p.price)
export const pinHint = (p: Located) => money(p.price) + ', preview property'
export function upperPreview(button: HTMLButtonElement) {
  const frame = button.closest('.idxMapSlot')?.getBoundingClientRect()
  if (!frame) return false
  return button.getBoundingClientRect().top - frame.top > Math.max(frame.height * 0.49, frame.height - 212)
}
export const area: Box = [-93.487, 36.992, -93.119, 37.302]
let lastDark = false
export default function SearchMap(props: MapProps) {
  const el = useRef<HTMLDivElement>(null)
  const [ready, set] = useState<LibreMap | null>(null)
  const [lite, fallback] = useState(false)
  const [wide, full] = useState(false)
  const [dark, shade] = useState(lastDark)
  const [failed, warn] = useState(false)
  const live = useRef(props)
  live.current = props
  const fitted = useRef(false)
  const initialBounds = useRef('')
  const byUser = useRef(false)
  const sent = useRef('')
  const [layout, reflow] = useState(0)
  const [names, protect] = useState<LabelBox[]>([])
  const fit = (map: LibreMap, box: Box, margin = 85) => {
    const [w, s, e, n] = box
    if (e === w && s === n) map.jumpTo({ center: [w, s], zoom: 15 })
    else
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        {
          padding: margin ? { left: 51, right: 51, top: margin, bottom: margin } : 0,
          maxZoom: 17,
          duration: 0,
          linear: true,
        },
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
        style: buyerMapStyle(lastDark),
        center: [-93.296, 37.17],
        zoom: 10,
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
    map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 70 }), 'bottom-left')
    map.on('error', () => warn(true))
    map.on('webglcontextlost', () => fallback(true))
    map.on('click', () => live.current.onSelect(''))
    map.on('movestart', (e) => {
      if (e.originalEvent) byUser.current = true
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
    // The road source supplies these town labels. Reserve their screen space
    // before placing price tags so a buyer can tell where they are.
    let lastNames = ''
    map.on('idle', () => {
      if (!map.getLayer('towns')) return
      const boxes: LabelBox[] = []
      for (const f of map.queryRenderedFeatures({ layers: ['towns'] })) {
        if (f.geometry.type !== 'Point') continue
        const [lon, lat] = f.geometry.coordinates
        const { x, y } = map.project([lon, lat])
        boxes.push({
          x: Math.round(x),
          y: Math.round(y + (map.getZoom() < 9 ? 26 : 0)),
          w: Math.min(140, 8 * String(f.properties.name).length + 10),
          h: 21,
        })
      }
      const key = JSON.stringify(boxes)
      if (key !== lastNames) {
        lastNames = key
        protect(boxes)
      }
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
    const shown = packPrices(
      mapHomes(props.pins),
      (point) => {
        const { x, y } = ready.project(point)
        return [x, y]
      },
      [node.clientWidth, node.clientHeight],
      props.emphasis,
      names,
    )
    for (const p of shown) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'idxPin ' + (p.tag ? 'idxAmount' : 'idxDot')
      btn.setAttribute('aria-label', pinHint(p))
      if (p.id === props.emphasis) btn.classList.add('idxHot')
      if (p.tag) btn.textContent = pinLabel(p)
      btn.onmouseenter = () => live.current.hover(p.id)
      btn.onmouseleave = () => live.current.hover('')
      btn.onclick = (e) => {
        e.stopPropagation()
        live.current.onSelect(p.id, upperPreview(btn))
      }
      markers.push(
        new Marker({ element: btn, anchor: 'center', offset: p.offset, subpixelPositioning: true })
          .setLngLat(p.point)
          .addTo(ready),
      )
    }
    return () => {
      for (const marker of markers) marker.remove()
    }
  }, [ready, props.pins, lite, layout, props.emphasis, names])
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
          <Lite {...props} dark={dark} wide={wide} toggle={() => full(!wide)} />
        </Suspense>
      ) : (
        <>
          <div ref={el} className="idxCanvas" role="region" aria-label="Map of properties for sale" />
          {ready && (
            <MapOutline
              outline={props.outline}
              onOutline={props.onOutline}
              attachedTo={ready.getCanvasContainer()}
              project={(p) => {
                const { x, y } = ready.project(p)
                return [x, y]
              }}
              locate={(p) => {
                const { lng, lat } = ready.unproject(p)
                return [lng, lat]
              }}
              onMove={(paint) => {
                ready.on('move', paint)
                return () => {
                  ready.off('move', paint)
                }
              }}
            />
          )}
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
      <div className="idxViewTools">
        <button
          aria-label="Dark map"
          aria-pressed={dark}
          title={dark ? 'Light map' : 'Dark map'}
          onClick={() => {
            lastDark = !dark
            shade(lastDark)
            if (ready && !lite) ready.setStyle(buyerMapStyle(lastDark))
          }}
        >
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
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
