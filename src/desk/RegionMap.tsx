import { useEffect, useRef, useState, lazy, Suspense, type RefObject } from 'react'
import type { HitTest } from './RegionCanvas'
import { Crosshair, Minus, Plus, Undo2 } from 'lucide-react'
import {
  Map as LibreMap,
  LngLatBounds,
  ScaleControl,
  setWorkerUrl,
  setWorkerCount,
  setMaxParallelImageRequests,
  type GeoJSONSource,
  type MapTouchEvent,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  bounds,
  colors,
  markerPin,
  regionalCenter,
  type MapLayers,
  parcelRing,
  pinKey,
  regionalPoint,
  rounded,
  type Pin,
  type LayerRead,
  type Journey,
} from './region'
import type { Atlas, Point } from './scouting'
import { streetStyle, photos, overlayIds, type Backdrop } from './mapStyle'
import {
  clamp,
  rememberView,
  moveCamera,
  photoTiles,
  pointAt,
  projectPoint,
  worldSize,
  type CameraView,
} from './mapMotion'
import { useMapDrag } from './useMapDrag'

const RegionCanvas = lazy(() => import('./RegionCanvas'))
setWorkerUrl(workerUrl)
setWorkerCount(2)
setMaxParallelImageRequests(5)
type MapProps = {
  atlas: Atlas
  visible: boolean
  overview: boolean
  driving: boolean
  follow: boolean
  pin: Pin
  pins: Pin[]
  layers: MapLayers
  boundary?: Point[][]
  stops: Pin[]
  trip: Journey | null
  select: (p: Pin) => void
  layer?: LayerRead
}
const dot = (coordinates: Point): GeoJSON.Point => ({ type: 'Point', coordinates })
const geom = (
  geometry: GeoJSON.Geometry,
  properties: Record<string, string | number> = {},
): GeoJSON.Feature => ({ type: 'Feature', geometry, properties })
function put(map: LibreMap, id: string, features: GeoJSON.Feature[]) {
  void map.getSource<GeoJSONSource>(id)?.setData({ type: 'FeatureCollection', features })
}
export function ink(pin: Pin) {
  return pin.saved ? '#84d8bc' : pin.lot ? '#f7c376' : '#a9c7ff'
}
// Animated long jumps would fetch a series of intermediate aerials on the way.
const onPhoto = (map: LibreMap) =>
  ['recent', 'prior'].some((k) => map.getLayoutProperty(k, 'visibility') === 'visible')
const overviewZoom = (width: number) => Math.max(6.4, Math.min(7.2, Math.log2((width * 360) / (512 * 3.06))))
function findFocus(map: LibreMap, pin: Pin) {
  map.easeTo({
    center: pin.point,
    zoom:
      pin.source === 'Region'
        ? overviewZoom(map.getContainer().clientWidth)
        : (pin.zoom ?? Math.max(map.getZoom(), 16)),
    duration: onPhoto(map) ? 0 : 400,
  })
}
function routeFit(m: LibreMap, trip: Journey) {
  const box = new LngLatBounds()
  for (const p of trip.line) box.extend(p)
  m.fitBounds(box, { duration: onPhoto(m) ? 0 : 500, padding: 50, maxZoom: 17 })
}
function fillMap(
  el: RefObject<HTMLDivElement | null>,
  current: RefObject<MapProps>,
  onError: (s: string) => void,
) {
  const map = new LibreMap({
    container: el.current!,
    center: current.current.pin.point,
    cooperativeGestures: false,
    clickTolerance: 5,
    pixelRatio: Math.min(2, window.devicePixelRatio || 1),
    zoom:
      current.current.pin.source === 'Region'
        ? overviewZoom(el.current!.clientWidth)
        : (current.current.pin.zoom ?? 16),
    minZoom: 6,
    maxZoom: 19,
    maxBounds: [
      [bounds[0], bounds[1]],
      [bounds[2], bounds[3]],
    ],
    renderWorldCopies: false,
    style: streetStyle(),
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    maxPitch: 0,
    fadeDuration: 100,
    trackResize: true,
    refreshExpiredTiles: false,
  })
  map.touchZoomRotate.disableRotation()
  map.addControl(new ScaleControl({ unit: 'imperial', maxWidth: 84 }), 'bottom-left')
  map.on('error', (e) => {
    const src = 'sourceId' in e && e.sourceId
    onError(
      src === 'recent' || src === 'prior'
        ? 'Part of this photo is missing. Try the other year.'
        : 'Part of the map couldn’t load. Zoom in or try again.',
    )
  })
  // A double tap zooms without dropping a pin on the first tap. Cancel a
  // pending selection when the camera moves or the user leaves this map.
  let timer: number | undefined
  let action = 0
  let touchEnd = -Infinity
  const ring = document.createElement('span')
  ring.className = 'rg-touch'
  ring.ariaHidden = 'true'
  const cancel = () => {
    clearTimeout(timer)
    ring.remove()
    action++
  }
  // Some browsers synthesize a click after a very short drag. The map's
  // mouse click tolerance doesn't see the distance travelled by a finger.
  let finger: MapTouchEvent['point'] | undefined
  // A browser can deliver a synthetic click on mouse-up at the end of a
  // pan. Also reject drags that loop back to the original down position.
  let press: MapTouchEvent['point'] | undefined
  let dragged = false
  map.on('mousedown', (e) => {
    cancel()
    press = e.point
    dragged = false
  })
  map.on('dragstart', () => {
    dragged = true
  })
  const checkTouch = (event: MapTouchEvent) => {
    if (event.points.length !== 1 || (finger && finger.dist(event.point) >= 5)) finger = undefined
  }
  map.on('touchstart', (e) => {
    cancel()
    press = undefined
    dragged = false
    finger = e.points.length === 1 ? e.point : undefined
  })
  map.on('touchmove', checkTouch)
  map.on('touchend', (e) => {
    checkTouch(e)
    touchEnd = performance.now()
  })
  map.on('touchcancel', () => {
    finger = undefined
    cancel()
  })
  map.on('movestart', cancel)
  map.on('dblclick', cancel)
  map.on('remove', cancel)
  const interactive = [
    'pins',
    'groups',
    'lot-fill',
    'numbers',
    'address-dots',
    'address-counts',
    'house-numbers',
  ]
  map.on('mouseenter', interactive, () => {
    map.getCanvas().style.cursor = 'pointer'
  })
  map.on('mouseleave', interactive, () => {
    map.getCanvas().style.cursor = ''
  })
  map.on('click', (e) => {
    cancel()
    const tapped = performance.now() - touchEnd < 650
    if (
      dragged ||
      (tapped ? !finger : !press || press.dist(e.point) >= 5) ||
      e.originalEvent.detail > 1 ||
      !map.getLayer('pins')
    )
      return
    const { pins, pin, stops } = current.current
    const { x, y } = e.point
    // MapLibre allows 500 ms between taps. Give instant visual feedback
    // while waiting for a possible second tap before changing the selection.
    const later = (work: () => void) => {
      ring.style.left = x + 'px'
      ring.style.top = y + 'px'
      el.current?.append(ring)
      timer = window.setTimeout(
        () => {
          ring.remove()
          work()
        },
        tapped ? 510 : 300,
      )
    }
    const hits = map.queryRenderedFeatures(
      [
        [x - 7, y - 7],
        [x + 7, y + 7],
      ],
      { layers: ['pins', 'numbers', 'groups'] },
    )
    const lots = map.queryRenderedFeatures(e.point, { layers: ['lot-fill'] })
    const hit = hits.find((f) => f.layer.id === 'numbers') ?? hits[0] ?? lots[0]
    const id = action
    if (hit?.layer.id === 'groups' && hit.geometry.type === 'Point') {
      const center = hit.geometry.coordinates as Point
      const group = hit.properties.cluster_id as number
      later(async () => {
        const source = map.getSource<GeoJSONSource>('places')
        if (!source) return
        const zoom = await source.getClusterExpansionZoom(group).catch(() => null)
        if (id !== action || !current.current.visible || current.current.pins !== pins || zoom === null)
          return
        map.easeTo({ center, zoom: Math.max(map.getZoom() + 1, zoom), duration: onPhoto(map) ? 0 : 300 })
      })
      return
    }
    let record: Pin | undefined = hit && (hit.layer.id === 'numbers' ? stops : pins)[hit.properties.i]
    if (!record && current.current.layers.addresses) {
      // Select the closest actual marker, not whichever nearby feature was
      // drawn last. A crowded block needs another zoom before picking a home.
      const radius = tapped ? 8 : 4
      const nearby = map
        .queryRenderedFeatures(
          [
            [x - radius, y - radius],
            [x + radius, y + radius],
          ],
          {
            layers: ['address-dots', 'address-counts'],
          },
        )
        .flatMap((f) => {
          if (f.geometry.type !== 'Point') return []
          const coords = f.geometry.coordinates as Point
          return [{ coords, dist: map.project(coords).dist(e.point), id: f.layer.id, tags: f.properties }]
        })
        .sort((a, b) => a.dist - b.dist)
      const first = nearby[0]
      if (
        first &&
        (first.id === 'address-counts' ||
          (map.getZoom() < 18 && nearby.length > 1 && nearby[1].dist - first.dist < 2))
      ) {
        later(() => {
          if (current.current.visible)
            map.easeTo({
              center: first.coords,
              zoom: Math.min(19, Math.floor(map.getZoom()) + 2.25),
              duration: onPhoto(map) ? 0 : 290,
            })
        })
        return
      }
      if (first) record = markerPin(first.tags)
      if (!record) {
        const number = map.queryRenderedFeatures(e.point, { layers: ['house-numbers'] })[0]
        if (number) record = markerPin(number.properties)
      }
    }
    const point = rounded([e.lngLat.lng, e.lngLat.lat])
    if (!record && !regionalPoint(point)) return
    const picked: Pin = record
      ? { ...record }
      : { point, title: 'Dropped pin', source: 'Map', zoom: map.getZoom() }
    later(() => {
      if (
        current.current.visible &&
        current.current.pin === pin &&
        (!record || current.current.pins === pins)
      )
        current.current.select(picked)
    })
  })
  return map
}
export function RegionMap(props: MapProps) {
  const { pin, pins, atlas, stops, trip, layer, visible } = props
  const current = useRef(props)
  current.current = props
  const el = useRef<HTMLDivElement>(null)
  const [map, ready] = useState<LibreMap | null>(null)
  const [sitePhoto, showSite] = useState<Backdrop>('base')
  const [drivePhoto, showDrive] = useState<Backdrop>('base')
  const [problem, warn] = useState('')
  const [fetching, loading] = useState(true)
  const [simple, fallback] = useState(false)
  const photo = props.driving && !simple ? drivePhoto : sitePhoto
  const show = props.driving && !simple ? showDrive : showSite
  const views = useRef<CameraView[]>([])
  const [back, canGoBack] = useState(false)
  const first = useRef(pin)
  function previous() {
    if (!map || views.current.length < 2) return
    map.stop()
    const target = views.current.at(-2)!
    // moveend records the actual target after bounds and photo zoom limits.
    views.current = views.current.slice(0, -2)
    map.jumpTo({ center: target.center, zoom: target.zoom })
  }
  useEffect(() => {
    if (simple) return
    let m: LibreMap
    try {
      m = fillMap(el, current, warn)
    } catch {
      fallback(true)
      return
    }
    const moved = () => {
      if (!current.current.visible || !el.current?.offsetWidth) return
      const center = m.getCenter()
      views.current = rememberView(views.current, { center: [center.lng, center.lat], zoom: m.getZoom() })
      canGoBack(views.current.length > 1)
    }
    moved()
    m.on('moveend', moved)
    m.once('load', () => {
      ready(m)
      loading(false)
    })
    const timer = setTimeout(() => {
      if (!m.isStyleLoaded()) warn('This map is taking a while. Check your connection or reload.')
    }, 15000)
    const observer = new ResizeObserver(() => {
      if (el.current?.offsetWidth) m.resize()
    })
    observer.observe(el.current!)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
      m.off('moveend', moved)
      m.remove()
    }
  }, [simple])
  useEffect(() => {
    if (map && visible) map.resize()
  }, [visible, map])
  useEffect(() => {
    if (props.follow && first.current !== pin && pin.source === 'Region') {
      showSite('base')
      map?.setMinZoom(6)
    }
    if (!map) return
    put(map, 'focus', props.overview || pin.source === 'Census street' ? [] : [geom(dot(pin.point))])
    // Direct taps select in place. Only search results, saved jumps and
    // explicit recenter commands should change the visible neighborhood.
    if (props.follow && first.current !== pin) findFocus(map, pin)
    first.current = pin
  }, [map, pin, props.follow, props.overview])
  useEffect(() => {
    if (!map) return
    for (const key of Object.keys(overlayIds) as (keyof MapLayers)[]) {
      for (const id of overlayIds[key])
        map.setLayoutProperty(id, 'visibility', props.layers[key] ? 'visible' : 'none')
    }
  }, [map, props.layers])
  useEffect(() => {
    if (!map) return
    put(
      map,
      'boundary',
      props.boundary && props.layers.parcels ? [geom({ type: 'Polygon', coordinates: props.boundary })] : [],
    )
  }, [map, props.boundary, props.layers.parcels])
  useEffect(() => {
    if (!map) return
    const lots: GeoJSON.Feature[] = []
    // Keep one marker per location when a lot is also a saved site.
    const places = new Map<string, GeoJSON.Feature>()
    pins.forEach((v, i) => {
      const ring = parcelRing(atlas, v)
      if (ring.length > 3) lots.push(geom({ type: 'Polygon', coordinates: [ring] }, { i }))
      places.set(pinKey(v.point), geom(dot(v.point), { i, ink: ink(v) }))
    })
    put(map, 'lots', lots)
    put(map, 'places', [...places.values()])
  }, [map, pins, atlas])
  useEffect(() => {
    if (!map) return
    put(
      map,
      'overlay',
      pin.roadLine
        ? [geom({ type: 'LineString', coordinates: pin.roadLine }, { ink: '#ffcc76' })]
        : layer?.shapes.map((g) => geom(g as GeoJSON.Geometry, { ink: colors[layer.key] })) || [],
    )
    if (layer?.shapes.length && map.getZoom() < 15) findFocus(map, { ...pin, zoom: 16 })
    if (pin.roadLine?.length) {
      const extent = new LngLatBounds()
      for (const p of pin.roadLine) extent.extend(p)
      map.fitBounds(extent, { padding: 64, maxZoom: 17, duration: onPhoto(map) ? 0 : 300 })
    }
  }, [map, layer, pin])
  useEffect(() => {
    if (!map) return
    const features = stops.map((s, i) => geom(dot(s.point), { i, order: String(i + 1) }))
    if (trip) {
      features.push(geom({ type: 'LineString', coordinates: trip.line }))
      routeFit(map, trip)
    }
    put(map, 'drive', features)
  }, [map, trip, stops])
  useEffect(() => {
    if (!map) return
    warn('')
    const idle = () => loading(false)
    const before = (event: { sourceId?: string }) => {
      if (event.sourceId === photo) loading(true)
    }
    map.on('idle', idle)
    map.on('sourcedataloading', before)
    for (const k of ['recent', 'prior'])
      map.setLayoutProperty(k, 'visibility', k === photo ? 'visible' : 'none')
    map.setMinZoom(photo === 'base' ? 6 : 10)
    return () => {
      map.off('idle', idle)
      map.off('sourcedataloading', before)
    }
  }, [photo, map])
  const step = (d: number) => {
    if (map) map.zoomTo(map.getZoom() + d, { duration: photo === 'base' ? 300 : 0 })
  }
  return (
    <>
      <div className="rg-map">
        {!simple ? (
          <div
            ref={el}
            className="rg-canvas"
            data-testid="regional-map"
            aria-label="Southwest Missouri map"
          />
        ) : (
          <PhotoGrid
            follow={props.follow}
            layers={props.layers}
            pins={pins}
            overview={props.overview}
            visible={visible}
            pin={pin}
            photo={photo}
            select={props.select}
            warn={warn}
          />
        )}
        <div className="rr-choices rg-years" role="group" aria-label="Map view">
          {(Object.keys(photos) as Backdrop[]).map((k) => (
            <button
              key={k}
              aria-label={k === 'base' ? 'Streets' : photos[k] + ' aerial'}
              aria-pressed={photo === k}
              onClick={() => {
                warn('')
                show(k)
              }}
            >
              {photos[k]}
            </button>
          ))}
        </div>
        {problem ? (
          <button className="rg-warning" onClick={() => warn('')} title="Dismiss">
            {problem}
          </button>
        ) : null}
        {!simple && fetching && !problem && (
          <span className="rg-progress" role="status">
            {photo === 'base' ? 'Loading map…' : 'Loading ' + photos[photo] + ' imagery…'}
          </span>
        )}
        {!simple && (
          <MapControls
            back={back ? previous : undefined}
            step={step}
            route={!!trip}
            reset={() => {
              if (!map) return
              if (trip) routeFit(map, trip)
              else if (props.overview) props.select(regionalCenter)
              else findFocus(map, { ...pin, zoom: map.getZoom() })
            }}
            overview={props.overview}
          />
        )}
        <div className="rg-credit">
          {photo !== 'base' && <span>{photo === 'recent' ? 'MO 2024 · MSDIS' : 'NAIP 2020 · USDA'} · </span>}
          {props.layers.buildings && <span>FEMA · Overture · </span>}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            © OpenStreetMap
          </a>{' '}
          ·{' '}
          <a href="https://protomaps.com" target="_blank" rel="noreferrer">
            Protomaps
          </a>
        </div>
      </div>
      {simple && (
        <small className="rg-note">Drag to move. Tap a circle to zoom in or select an address dot.</small>
      )}
    </>
  )
}

function MapControls({
  overview,
  back,
  reset,
  step,
  route = false,
}: {
  overview?: boolean
  back?: () => void
  reset: () => void
  step: (by: number) => void
  route?: boolean
}) {
  const label = route ? 'Show route' : overview ? 'Show region' : 'Center on pin'
  return (
    <div className="rg-zoom">
      {back && (
        <button className="rr-icon" aria-label="Previous map view" title="Previous map view" onClick={back}>
          <Undo2 />
        </button>
      )}
      <button className="rr-icon" title={label} aria-label={label} onClick={reset}>
        <Crosshair />
      </button>
      <button className="rr-icon" aria-label="Zoom in" onClick={() => step(1)}>
        <Plus />
      </button>
      <button className="rr-icon" aria-label="Zoom out" onClick={() => step(-1)}>
        <Minus />
      </button>
    </div>
  )
}

// No WebGL. Move the tiles already on screen during the gesture. Only fetch
// the new frame once the user is done, even during a long pinch.
function PhotoGrid({
  pin,
  layers,
  pins,
  overview,
  follow,
  photo,
  select,
  warn,
  visible,
}: Pick<MapProps, 'pin' | 'follow' | 'select' | 'visible' | 'layers' | 'pins' | 'overview'> & {
  photo: Backdrop
  warn: (s: string) => void
}) {
  const area = useRef<HTMLDivElement>(null)
  const pick = useRef<HitTest | null>(null)
  const [screen, resize] = useState([0, 0])
  const minZoom = photo === 'base' ? 6 : 10
  const [view, paint] = useState<CameraView>(() => ({
    center: pin.point,
    zoom:
      pin.source === 'Region'
        ? overviewZoom(Math.min(740, window.innerWidth - 24))
        : clamp(pin.zoom ?? 16, minZoom, 18),
  }))
  const live = useRef(view)
  const [history, save] = useState([view])
  const settled = history[history.length - 1]
  const prevPin = useRef(pin)
  const pending = useRef<number | undefined>(undefined)
  const cancel = () => clearTimeout(pending.current)
  const show = (next: CameraView) => {
    cancel()
    live.current = next
    paint(next)
  }
  function commit(next = live.current) {
    show(next)
    save((items) => rememberView(items, next))
  }
  function previous() {
    if (history.length < 2) return
    show(history[history.length - 2])
    save(history.slice(0, -1))
  }
  function step(by: number) {
    commit({ ...view, zoom: clamp(view.zoom + by, minZoom, 18) })
  }
  const drag = useMapDrag((from, to) => show(moveCamera(live.current, from, to, bounds, minZoom)), commit)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width) resize([width, height])
    })
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (follow && prevPin.current !== pin)
      commit({
        center: pin.point,
        zoom:
          pin.source === 'Region'
            ? overviewZoom(area.current?.clientWidth || 360)
            : clamp(pin.zoom ?? 16, minZoom, 18),
      })
    else if (live.current.zoom < minZoom) commit({ ...live.current, zoom: minZoom })
    prevPin.current = pin
    return cancel
  }, [pin, follow, visible, photo])
  const scale = worldSize(view.zoom)
  const [cx, cy] = projectPoint(view.center)
  const position = ([x, y]: Point) => ({
    left: 'calc(50% + ' + Math.round((x - cx) * scale) + 'px)',
    top: 'calc(50% + ' + Math.round((y - cy) * scale) + 'px)',
  })
  const tiles =
    screen[0] && photo !== 'base' && settled.zoom >= 10
      ? photoTiles(settled, screen[0], screen[1], bounds)
      : []
  return (
    <>
      <div
        ref={area}
        className="rg-simple sc-movable"
        tabIndex={0}
        role="group"
        aria-label="Southwest Missouri map. Use arrow keys to move."
        {...drag}
        onPointerDown={(e) => {
          cancel()
          drag.onPointerDown(e)
        }}
        onKeyDown={(e) => {
          const offset =
            e.key === 'ArrowLeft'
              ? [-70, 0]
              : e.key === 'ArrowRight'
                ? [70, 0]
                : e.key === 'ArrowUp'
                  ? [0, -70]
                  : e.key === 'ArrowDown'
                    ? [0, 70]
                    : undefined
          if (offset)
            commit(
              moveCamera(
                view,
                { x: offset[0], y: offset[1], span: 0 },
                { x: 0, y: 0, span: 0 },
                bounds,
                minZoom,
              ),
            )
          else if (e.key === '+' || e.key === '=') step(1)
          else if (e.key === '-') step(-1)
          else return
          e.preventDefault()
        }}
        onClick={(e) => {
          cancel()
          if (e.detail > 1) return
          const r = e.currentTarget.getBoundingClientRect()
          const hit = pick.current?.(e.clientX - r.left, e.clientY - r.top)
          if (hit) {
            pending.current = window.setTimeout(() => {
              if ('center' in hit) commit(hit)
              else select(hit)
            }, 510)
            return
          }
          const point = rounded(
            pointAt(view, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2),
          )
          if (regionalPoint(point))
            pending.current = window.setTimeout(
              () => select({ title: 'Dropped pin', source: 'Map', point, zoom: view.zoom }),
              510,
            )
        }}
      >
        {tiles.map(({ x, y, z }) => {
          const n = 2 ** z
          const url = '/api/office/scout/map/' + photo + '/' + z + '/' + x + '/' + y
          const size = Math.ceil(scale / n)
          return (
            <img
              key={url}
              alt=""
              draggable={false}
              src={url}
              style={{ ...position([x / n, y / n]), width: size, height: size }}
              onError={() => warn('Part of this photo is missing. Try the other year.')}
            />
          )
        })}
        <Suspense fallback={null}>
          <RegionCanvas
            streets={photo === 'base' || settled.zoom < 10}
            {...{ view, visible, screen, settled, pin, pins, layers, pick, warn }}
          />
        </Suspense>
        {!overview && !pin.roadLine && <i style={position(projectPoint(pin.point))} />}
      </div>
      <MapControls
        overview={overview}
        back={history.length > 1 ? previous : undefined}
        step={step}
        reset={() => (overview ? select(regionalCenter) : commit({ ...view, center: pin.point }))}
      />
    </>
  )
}
