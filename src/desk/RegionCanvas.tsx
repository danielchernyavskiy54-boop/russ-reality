import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { bounds, markerPin, type MapLayers, type Pin } from './region'
import { photoTiles, projectPoint, unprojectPoint, worldSize, type CameraView } from './mapMotion'
import { tilePath } from './mapStyle'
import { missouriBounds } from '../idxSearch'

type Tile = { x: number; y: number; z: number; data: VectorTile; source: 'base' | 'region' }
export type HitTest = (x: number, y: number) => Pin | CameraView | undefined

// The same private vector tiles work over the street or aerial view on devices
// without WebGL. Reproject cached features while dragging. Only fetch at rest.
export default function RegionCanvas({
  visible,
  screen,
  view,
  settled,
  layers,
  pick,
  pin,
  pins,
  warn,
  streets,
  publicStreets = false,
  daylight = false,
}: {
  publicStreets?: boolean
  daylight?: boolean
  visible: boolean
  screen: number[]
  view: CameraView
  settled: CameraView
  layers: MapLayers
  streets: boolean
  pick: RefObject<HitTest | null>
  pin: Pin
  pins: Pin[]
  warn: (s: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tiles, update] = useState<Tile[]>([])
  const [w, h] = screen
  const remaining = useRef(new Map<string, Tile>())
  useEffect(() => {
    if (!visible || !w || !h) return
    const stop = new AbortController()
    const cache = remaining.current
    const coords = photoTiles(
      { ...settled, zoom: Math.min(15, settled.zoom) },
      w,
      h,
      publicStreets ? missouriBounds : bounds,
    )
    const sources: Tile['source'][] = publicStreets ? ['base'] : streets ? ['base', 'region'] : ['region']
    const wanted = coords.flatMap((c) => sources.map((source) => ({ ...c, source })))
    const visibleTiles: Tile[] = []
    const needed = new Set(wanted.map((t) => [t.source, t.z, t.x, t.y].join('/')))
    for (const url of cache.keys()) if (!needed.has(url)) cache.delete(url)
    void Promise.allSettled(
      wanted.map(async ({ x, y, z, source }) => {
        const url = [source, z, x, y].join('/')
        let tile = cache.get(url)
        if (!tile) {
          const path = publicStreets ? '/api/idx/streets/' + [z, x, y].join('/') : tilePath + url
          const r = await fetch(path, { signal: stop.signal, cache: 'no-store' })
          if (!r.ok) throw Error()
          const bytes = new Uint8Array(await r.arrayBuffer())
          if (stop.signal.aborted) return
          tile = { x, y, z, source, data: new VectorTile(new PbfReader(bytes)) }
          cache.set(url, tile)
        }
        visibleTiles.push(tile)
      }),
    ).then((results) => {
      if (stop.signal.aborted) return
      update(visibleTiles)
      if (results.some((r) => r.status === 'rejected'))
        warn('Part of the map couldn’t load. Zoom in or try again.')
    })
    return () => stop.abort()
  }, [visible, settled, w, h, warn, streets])

  useLayoutEffect(() => {
    const node = canvas.current
    if (!node || !visible || !w || !h) return
    const ctx = node.getContext('2d')
    if (!ctx) return
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    node.width = Math.round(w * ratio)
    node.height = Math.round(h * ratio)
    ctx.scale(ratio, ratio)
    const [cx, cy] = projectPoint(view.center)
    const size = worldSize(view.zoom)
    const hits: { x: number; y: number; result: Pin | CameraView; radius: number }[] = []
    const project = ([u, v]: number[]) => [(u - cx) * size + w / 2, (v - cy) * size + h / 2]
    ctx.lineJoin = 'round'
    ctx.textAlign = 'center'
    ctx.font = '600 11px system-ui,sans-serif'
    const dot = (x: number, y: number, r: number, fill: string, border: string) => {
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.lineWidth = 1.45
      ctx.fillStyle = fill
      ctx.strokeStyle = border
      ctx.fill()
      ctx.stroke()
    }
    const labels: { text: string; x: number; y: number; priority: number }[] = []
    if (streets) {
      ctx.fillStyle = daylight ? '#f2f3ed' : '#263832'
      ctx.fillRect(0, 0, w, h)
    }
    for (const name of [
      ...(daylight ? ['landcover', 'landuse'] : []),
      'water',
      'roads',
      'places',
      'buildings',
      'lots',
      'districts',
      'sites',
    ]) {
      const base = ['water', 'roads', 'places', 'landuse', 'landcover'].includes(name)
      if (
        base
          ? !streets
          : name === 'buildings'
            ? !layers.buildings
            : name === 'lots'
              ? !layers.parcels
              : !layers.addresses
      )
        continue
      for (const tile of tiles) {
        if ((tile.source === 'base') !== base) continue
        const layer = tile.data.layers[name]
        if (!layer) continue
        const n = 2 ** tile.z
        const [left, top] = project([tile.x / n, tile.y / n])
        const span = size / n
        if (left > w + 30 || left + span < -30 || top > h + 30 || top + span < -30) continue
        const unit = span / layer.extent
        for (let i = 0; i < layer.length; i++) {
          const f = layer.feature(i)
          const kind = f.properties.kind
          if (name === 'places' && (kind !== 'locality' || f.type !== 1 || !f.properties.name)) continue
          if (
            name === 'roads' &&
            (f.type !== 2 || (view.zoom < 10 && !['highway', 'major_road'].includes(String(kind))))
          )
            continue
          if (name === 'water' && f.type !== 3) continue
          if (
            name.startsWith('land') &&
            (f.type !== 3 ||
              ![
                'wood',
                'forest',
                'park',
                'nature_reserve',
                'recreation_ground',
                'grass',
                'golf_course',
              ].includes(String(kind)))
          )
            continue
          const shape = f.loadGeometry()
          if (f.type === 1) {
            const p = shape[0][0]
            const x = left + p.x * unit,
              y = top + p.y * unit
            if (x < -25 || x > w + 25 || y < -25 || y > h + 25) continue
            if (name === 'places') {
              labels.push({
                text: String(f.properties.name),
                x,
                y,
                priority: Number(f.properties.min_zoom) || 12,
              })
            } else if (name === 'districts') {
              dot(x, y, 16, '#172b2d', '#8fd4c9')
              ctx.fillStyle = '#e1fffa'
              ctx.fillText(String(f.properties.text), x, y + 4)
              const center = unprojectPoint([
                (tile.x + p.x / layer.extent) / n,
                (tile.y + p.y / layer.extent) / n,
              ])
              hits.push({ x, y, radius: 22, result: { center, zoom: Math.min(view.zoom + 2.25, 18) } })
            } else {
              const result = markerPin(f.properties)
              if (!result) continue
              dot(x, y, 4, '#97e3d8', '#0d252a')
              hits.push({ x, y, radius: 12, result })
              if (view.zoom >= 16.5) {
                const text =
                  Number(f.properties.count) > 1 ? f.properties.count + ' here' : String(f.properties.number)
                ctx.strokeStyle = '#0e1b24'
                ctx.fillStyle = '#fcfcff'
                ctx.lineWidth = 2.7
                ctx.strokeText(text, x, y + 18)
                ctx.fillText(text, x, y + 18)
              }
            }
          } else {
            ctx.beginPath()
            for (const line of shape) {
              for (let j = 0; j < line.length; j++) {
                const x = left + line[j].x * unit,
                  y = top + line[j].y * unit
                if (j === 0) ctx.moveTo(x, y)
                else ctx.lineTo(x, y)
              }
            }
            if (name.startsWith('land')) {
              ctx.fillStyle = '#d6e8cf'
              ctx.fill('evenodd')
              continue
            }
            if (name === 'water') {
              ctx.fillStyle = daylight ? '#a8d4e8' : '#22465e'
              ctx.fill('evenodd')
              continue
            }
            if (name === 'roads') {
              const major = kind === 'highway' || kind === 'major_road'
              ctx.lineWidth = major ? 1.7 : view.zoom > 14 ? 2.4 : 0.9
              ctx.strokeStyle = daylight ? (major ? '#dfbb78' : '#d6d8cd') : major ? '#a49369' : '#66747c'
              ctx.stroke()
              continue
            }
            ctx.lineWidth = name === 'lots' ? 1.4 : 1
            if (name === 'lots' && layers.noOutline && f.properties.noOutline === 1) {
              ctx.fillStyle = '#ff9c5469'
              ctx.fill('evenodd')
            }
            ctx.strokeStyle = name === 'lots' ? '#f6c573d9' : '#c1deeda6'
            ctx.stroke()
          }
        }
      }
    }
    // Give address counts priority. Move the label away from a dot or skip
    // it if the same city appears in adjacent vector tiles.
    if (streets && view.zoom < 15) {
      const written: { x: number; y: number; text: string }[] = []
      ctx.strokeStyle = daylight ? '#ffffff' : '#122425'
      ctx.lineWidth = 3
      ctx.fillStyle = daylight ? '#34433f' : '#f3f5f4'
      for (const label of labels.sort((a, b) => a.priority - b.priority)) {
        const { x, text } = label
        if (written.some((p) => p.text === text) || x < 20 || x > w - 20) continue
        const y = [0, 31, -31]
          .map((d) => d + label.y)
          .find(
            (v) =>
              v > 12 &&
              v < h - 6 &&
              !hits.some((p) => Math.abs(p.x - x) < 45 && Math.abs(p.y - v) < 25) &&
              !written.some((p) => Math.abs(p.x - x) < 76 && Math.abs(p.y - v) < 18),
          )
        if (y === undefined) continue
        written.push({ x, y, text })
        ctx.strokeText(text, x, y)
        ctx.fillText(text, x, y)
      }
    }
    if (pin.roadLine) {
      ctx.beginPath()
      pin.roadLine.forEach((p, i) => {
        const [x, y] = project(projectPoint(p))
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.lineWidth = 4
      ctx.strokeStyle = '#ffcc76'
      ctx.stroke()
    }
    for (const result of pins) {
      const [x, y] = project(projectPoint(result.point))
      if (x < 0 || y < 0 || x > w || y > h) continue
      dot(x, y, 5.5, result.lot ? '#f7c376' : result.saved ? '#84d8bc' : '#a9c7ff', '#122437')
      hits.unshift({ x, y, result, radius: 12 })
    }
    pick.current = (x, y) => {
      const matches = hits
        .map((t) => ({ ...t, d: Math.hypot(t.x - x, t.y - y) }))
        .filter((t) => t.d <= t.radius)
        .sort((a, b) => a.d - b.d)
      const best = matches[0]
      if (best && matches[1] && matches[1].d - best.d < 2 && view.zoom < 18 && 'point' in best.result)
        return { center: best.result.point, zoom: Math.min(18, view.zoom + 2) }
      return best?.result
    }
    return () => {
      pick.current = null
    }
  }, [w, h, tiles, view, visible, layers, pick, pin, pins, streets, daylight])
  return (
    <canvas
      aria-hidden="true"
      ref={canvas}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  )
}
