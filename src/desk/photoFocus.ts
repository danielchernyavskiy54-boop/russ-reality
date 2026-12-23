export type Focus = { x: number; y: number; zoom: 1 | 2 | 3 }
export const fullView: Focus = { x: 0.5, y: 0.5, zoom: 1 }

// Draw the preview itself at review resolution. The JPEG comes from the
// visible canvas so the model never gets the pixels outside this crop.
export function cropRect(width: number, height: number, focus: Focus) {
  const axis = (length: number, center: number) => {
    const size = Math.max(1, Math.round(length / focus.zoom))
    const start = Math.max(0, Math.min(length - size, Math.round(length * center - size / 2)))
    return { size, start }
  }
  const w = axis(width, focus.x),
    h = axis(height, focus.y)
  const scale = Math.min(1, 800 / Math.max(w.size, h.size))
  return {
    left: w.start,
    top: h.start,
    width: w.size,
    height: h.size,
    outputWidth: Math.max(1, Math.round(w.size * scale)),
    outputHeight: Math.max(1, Math.round(h.size * scale)),
  }
}

export function photoFocus(width: number, height: number, from: Focus, x: number, y: number): Focus {
  const rect = cropRect(width, height, from)
  return {
    zoom: from.zoom === 1 ? 2 : from.zoom,
    x: (rect.left + x * rect.width) / width,
    y: (rect.top + y * rect.height) / height,
  }
}

// These are prompts for a better input, not assessments of the property.
export function photoQuality(width: number, height: number, rgba: Uint8ClampedArray) {
  let low = 0,
    high = 0,
    sum = 0,
    squared = 0
  const n = rgba.length / 4
  for (let i = 0; i < rgba.length; i += 4) {
    const light = (54 * rgba[i] + 183 * rgba[i + 1] + 19 * rgba[i + 2]) / 256
    if (light < 35) low++
    if (light > 232) high++
    sum += light
    squared += light * light
  }
  if (low > 0.8 * n) return 'Most of this view is dark. Try a brighter photo.'
  if (high > 0.8 * n) return 'Most of this view is very bright. Try a photo with less glare.'
  if (squared / n - (sum / n) ** 2 < 12 ** 2)
    return 'There’s little contrast here. Choose a clearer view of the exterior.'
  if (Math.min(width, height) < 200) return 'This view has little detail. Zoom out or choose a larger photo.'
  return ''
}
