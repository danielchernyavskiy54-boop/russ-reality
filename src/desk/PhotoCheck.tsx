import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { officeRequest } from '../officeApi'
import { photoHints, type PhotoHint } from './research'
import { canvasJpeg, photoCanvas } from './prepareJpeg'
import { cropRect, fullView, photoFocus, photoQuality, type Focus } from './photoFocus'

export function PhotoCheck({ enabled }: { enabled: boolean }) {
  const [photo, choose] = useState<HTMLCanvasElement>()
  const [view, focus] = useState(fullView)
  const [quality, warn] = useState('')
  const [waiting, toggle] = useState(false)
  const [hint, set] = useState('')
  const [error, fail] = useState('')
  const preview = useRef<HTMLCanvasElement>(null)
  const version = useRef(0)
  useEffect(
    () => () => {
      version.current++
    },
    [],
  )
  function adjust(next: Focus) {
    focus(next)
    set('')
    fail('')
  }
  async function load(file?: File) {
    const id = ++version.current
    choose(undefined)
    adjust(fullView)
    warn('')
    if (!file) return
    try {
      const original = await photoCanvas(file, 2400)
      if (version.current === id) choose(original)
    } catch (e) {
      if (version.current === id)
        fail(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : 'Could not open this photo. Try a JPEG, PNG or WebP.',
        )
    }
  }
  useLayoutEffect(() => {
    const target = preview.current
    if (!photo || !target) return
    try {
      const crop = cropRect(photo.width, photo.height, view)
      target.width = crop.outputWidth
      target.height = crop.outputHeight
      const ctx = target.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(photo, crop.left, crop.top, crop.width, crop.height, 0, 0, target.width, target.height)
      warn(
        photoQuality(target.width, target.height, ctx.getImageData(0, 0, target.width, target.height).data),
      )
    } catch {
      choose(undefined)
      fail('Could not preview this photo. Choose a different one.')
    }
  }, [photo, view])
  const run = async () => {
    if (!preview.current || !photo || waiting || !enabled) return
    const id = ++version.current
    toggle(true)
    set('')
    fail('')
    try {
      const jpeg = await canvasJpeg(preview.current)
      if (version.current !== id) return
      if (jpeg.size > 1000000) throw Error('Choose a smaller photo.')
      const result = await officeRequest<{ feature: PhotoHint }>('scout/review', jpeg)
      if (version.current === id)
        set(Object.hasOwn(photoHints, result.feature) ? photoHints[result.feature] : photoHints.unclear)
    } catch (e) {
      if (version.current === id)
        fail(
          e instanceof Error && e.name === 'Error'
            ? e.message
            : 'Photo check unavailable. Review the photo yourself.',
        )
    } finally {
      if (version.current === id) toggle(false)
    }
  }
  return (
    <div className="sr-focus">
      {!photo ? (
        <>
          <label>
            Optional exterior photo
            <input
              type="file"
              accept="image/jpeg,image/webp,image/png"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void load(file)
              }}
            />
          </label>
          <small>
            Use your own photo without people, plates or signs. Keep MLS and Street View images out.
          </small>
        </>
      ) : (
        <>
          <div className="sr-focus-tools">
            <div className="rr-choices" role="group" aria-label="Photo zoom">
              {([1, 2, 3] as const).map((zoom) => (
                <button
                  key={zoom}
                  disabled={waiting}
                  type="button"
                  aria-pressed={view.zoom === zoom}
                  onClick={() => adjust(zoom === 1 ? fullView : { ...view, zoom })}
                >
                  {zoom === 1 ? 'Full' : zoom + '×'}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={waiting}
              aria-label="Remove photo"
              className="rr-icon"
              onClick={() => void load()}
            >
              <X />
            </button>
          </div>
          <button
            className="sr-focus-frame"
            type="button"
            disabled={waiting}
            aria-label="Focus photo. Use the arrow keys to move."
            onClick={(e) => {
              const bounds = preview.current!.getBoundingClientRect()
              const x = e.detail ? (e.clientX - bounds.left) / bounds.width : 0.5
              const y = e.detail ? (e.clientY - bounds.top) / bounds.height : 0.5
              if (x >= 0 && x <= 1 && y >= 0 && y <= 1)
                adjust(photoFocus(photo.width, photo.height, view, x, y))
            }}
            onKeyDown={(e) => {
              const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
              const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
              if (dx || dy) {
                e.preventDefault()
                adjust(photoFocus(photo.width, photo.height, view, 0.5 + dx / 6, 0.5 + dy / 6))
              }
            }}
          >
            <canvas ref={preview} />
          </button>
          <small>
            {view.zoom === 1
              ? 'Tap a detail to zoom in.'
              : 'Tap to center a detail. Choose Full to zoom out.'}
          </small>
          {quality && (
            <p className="sr-quality" role="status">
              {quality}
            </p>
          )}
          {enabled ? (
            <>
              <button type="button" disabled={waiting} className="rr-btn" onClick={run}>
                {waiting ? 'Checking photo…' : 'Check photo with Gemma'}
              </button>
              <small>
                {waiting
                  ? 'The first check can take a minute while Gemma loads.'
                  : 'Only this view goes to the office server when you tap Check. Scout doesn’t save the photo.'}
              </small>
            </>
          ) : (
            <small>Photo checks are offline. This preview stays on your device.</small>
          )}
        </>
      )}
      {error && (
        <div role="alert" className="rr-issue">
          {error}
        </div>
      )}
      {hint && (
        <div role="status" className="sr-photo-answer">
          <p>{hint}</p>
          <small>Gemma can miss details. Check the original before recording what you saw.</small>
        </div>
      )}
    </div>
  )
}
