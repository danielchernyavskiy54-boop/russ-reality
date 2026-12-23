// Manual, local field research. Reads only the public city snapshot and aerials.
// No access to the office database, MLS credentials, or outreach channels.
// Scores describe image texture. A higher score does not imply a sale, vacancy, or even construction.
import jpeg from 'jpeg-js'
import { readFileSync } from 'node:fs'
import atlas from '../server/scout-data/nixa.json' with { type: 'json' }
import { askGemma } from '../server/scout-model.mjs'
import { choices, questions } from './scout-prompts.mjs'
export { categories, questions } from './scout-prompts.mjs'

function photo(area, year) {
  const bytes = readFileSync(new URL('../server/scout-data/' + area + '-' + year + '.jpg', import.meta.url))
  const shot = jpeg.decode(bytes, { maxResolutionInMP: 4, maxMemoryUsageInMB: 100, useTArray: true })
  if (shot.width !== shot.height) throw Error('Expected square aerials.')
  return shot
}

// Look for increases in long, straight contrast edges, downweighting changes in color and vegetation.
// Return a suggestion for a second look. It always needs comparison with the original images.
function texture({ data, width }, x, y, size) {
  const lum = (x, y) => {
    const o = 4 * (y * width + x)
    return 0.3 * data[o] + 0.6 * data[o + 1] + 0.1 * data[o + 2]
  }
  let score = 0
  for (let j = y + 10; j < y + size - 10; j += 2)
    for (let i = x + 10; i < x + size - 10; i += 2) {
      let best = 0
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, -1],
      ]) {
        let diff = 0,
          energy = 1
        for (let p = -7; p <= 7; p += 2) {
          const a = i + dx * p,
            b = j + dy * p
          const d = lum(a + dy * 2, b - dx * 2) - lum(a - dy * 2, b + dx * 2)
          diff += d
          energy += Math.abs(d)
        }
        best = Math.max(best, (Math.abs(diff) * Math.abs(diff)) / (8 * energy))
      }
      score += Math.max(0, best - 26)
    }
  return score / (size - 20) ** 2
}
export function candidate(a, b) {
  if (a.width !== b.width) throw Error('Mismatched photo sizes.')
  const size = Math.round(a.width * 0.24)
  let proposal = null,
    hi = -Infinity
  for (let y = 140; y <= 860; y += 90)
    for (let x = 140; x <= 860; x += 90) {
      const left = Math.round((x / 1000) * a.width - size / 2),
        top = Math.round((y / 1000) * a.width - size / 2)
      const old = texture(a, left, top, size),
        current = texture(b, left, top, size)
      const score = current - old
      if (score > hi) {
        hi = score
        proposal = { x, y, left, top, size }
      }
    }
  return proposal
}
// Encode a small, matching field of view as transient model input. The original files are unchanged.
function imageInput({ width, data }, { left, top, size }) {
  const pixels = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    const offset = ((y + top) * width + left) * 4
    pixels.set(data.subarray(offset, offset + size * 4), y * size * 4)
  }
  return jpeg.encode({ width: size, height: size, data: pixels }, 94).data.toString('base64')
}
export async function checkAerial(image) {
  const result = await askGemma('aerial', image, AbortSignal.timeout(120000))
  if (!choices.includes(result.feature) || typeof result.evidence !== 'string')
    throw Error('Unclear response. Review by hand.')
  // Even when the label is correct, a model may describe details in an empty crop.
  if (result.feature === 'unclear') return { feature: 'unclear', evidence: 'Check the original image.' }
  return { feature: result.feature, evidence: result.evidence.slice(0, 220) }
}

export function sample(area) {
  if (!Object.hasOwn(atlas.areas, area)) throw Error('Unknown area.')
  const a = photo(area, 2020),
    b = photo(area, 2024)
  const point = candidate(a, b)
  return { x: point.x, y: point.y, images: [imageInput(a, point), imageInput(b, point)] }
}
export async function draftQuestions(area) {
  if (!Object.hasOwn(atlas.areas, area)) throw Error('Unknown area.')
  const result = await askGemma('questions', area, AbortSignal.timeout(120000))
  return atlas.streets
    .filter((s) => s.area === area)
    .map(({ name }) => {
      const question = result[name]
      if (
        typeof question !== 'string' ||
        !/^[^\r\n?]{2,180}\?$/.test(question) ||
        question.trim().split(/\s+/).length > 20
      )
        throw Error('Incomplete draft. Review the source by hand.')
      return { street: name, question }
    })
}
if (import.meta.main) {
  const [mode, ...areas] = process.argv.slice(2)
  if (
    !['--locate', '--vision', '--questions', '--draft'].includes(mode) ||
    !areas.length ||
    !areas.every((k) => Object.hasOwn(atlas.areas, k))
  ) {
    console.error(
      'Choose --locate (CPU), --vision (local Gemma 4 31B), --questions (preview prompt), or --draft (local Gemma questions). Add area names from',
      Object.keys(atlas.areas).join(', '),
    )
    process.exitCode = 1
  } else if (mode === '--questions') {
    console.log(questions(areas))
  } else if (mode === '--draft') {
    for (const area of new Set(areas)) {
      console.log(JSON.stringify({ area, reviewRequired: true, questions: await draftQuestions(area) }))
    }
  } else {
    for (const area of areas) {
      const { x, y, images } = sample(area)
      const item = { area, x, y, reviewRequired: true }
      if (mode === '--vision') {
        // Analyze each year independently. An open-ended before/after question caused false positives.
        item.before = await checkAerial(images[0])
        item.after = await checkAerial(images[1])
      }
      console.log(JSON.stringify(item))
    }
  }
}
