export async function photoCanvas(file: File, limit: number) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 16000000)
    throw Error('Choose a JPEG, PNG or WebP up to 16 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Could not open this photo.')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    bitmap.close()
  }
}
export async function canvasJpeg(canvas: HTMLCanvasElement) {
  const bytes = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
  if (!bytes || bytes.size > 3000000) throw Error('Choose a smaller property photo.')
  return bytes
}

export async function prepareJpeg(file: File, limit = 1800) {
  return canvasJpeg(await photoCanvas(file, limit))
}
