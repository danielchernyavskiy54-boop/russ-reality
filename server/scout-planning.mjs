import { askGemma } from './scout-model.mjs'
import { regionalPoint, rounded } from '../src/desk/region.ts'

// Only the city's public index and pages linked from it can be read. Browser requests
// carry a short project or event ID, never a URL, file, prompt or lead.
const base = 'https://www.nixa.com/'
const plain = (s) =>
  s
    .replace(/<[^>]{1,3000}>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => (+n > 31 && +n <= 65535 ? String.fromCharCode(+n) : ' '))
    .replace(
      /&(?:amp|nbsp|hellip|rsquo|ldquo|rdquo|quot);/gi,
      (x) => ({ '&amp;': '&', '&nbsp;': ' ', '&hellip;': '…', '&rsquo;': '’', '&quot;': '"' })[x] || ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()

async function page(path) {
  const r = await fetch(base + path, {
    signal: AbortSignal.timeout(7000),
    redirect: 'error',
    headers: { 'User-Agent': 'RussRealtyScout/1.0 (russrealty417.com)' },
  })
  if (!r.ok) throw Error('City page unavailable')
  const data = []
  let size = 0
  for await (const v of r.body) {
    size += v.length
    if (size > 2000000) throw Error('Page too large')
    data.push(v)
  }
  return Buffer.concat(data).toString('utf8')
}
export function projects(html) {
  const rows = new Map()
  for (const section of html.split(/<div\s+class="marker mark-p"\s+/).slice(1)) {
    const piece = section.slice(0, 1800).split('</div>')[0]
    const match = piece.match(
      /data-lat="([\d.]+)" data-lng="(-?[\d.]+)"[^>]*>\s*<h4 class="project-title">([\s\S]+?)<\/h4>\s*<a href="https:\/\/www\.nixa\.com\/project\/([a-z0-9-]+)\/?"/,
    )
    if (!match) continue
    const [, lat, lon, name, id] = match
    const point = rounded([+lon, +lat])
    if (!regionalPoint(point) || Math.abs(point[0] + 93.3) > 0.155 || Math.abs(point[1] - 37.04) > 0.16)
      continue
    const title = plain(name).slice(0, 96)
    if (title && id.length < 90)
      rows.set(id, { title, id, point, source: 'Nixa project', href: base + 'project/' + id + '/' })
  }
  return [...rows.values()].slice(0, 100)
}
export function meetings(xml) {
  const rows = []
  for (const m of xml.matchAll(
    /<loc>https:\/\/www\.nixa\.com\/events\/((?:city-council|pz-commission)-meeting-\d{1,5})\/<\/loc>\s*<lastmod>(\d{4}-\d\d-\d\d)/g,
  )) {
    const [, id, changed] = m
    rows.push({
      id,
      changed,
      href: base + 'events/' + id + '/',
      title: id.startsWith('pz-') ? 'Planning & zoning' : 'City council',
    })
  }
  rows.sort((a, b) => b.changed.localeCompare(a.changed))
  return rows.filter((r) => rows.filter((v) => v.title === r.title).indexOf(r) < 4)
}
export function agenda(html) {
  const text = html.split('<h1>')[1]?.split(/(?:<footer|id="event-minutes")/)[0] || ''
  const date = plain(text).match(
    /(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), [A-Z][a-z]+ \d{1,2}, 20\d\d/,
  )?.[0]
  if (!date) throw Error('Changed agenda layout')
  const lines = []
  for (const m of text.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)) {
    const line = plain(m[1])
    if (
      /^Approval of (?:the )?(?:meeting )?minutes/i.test(line) ||
      line.length < 18 ||
      line.length > 900 ||
      lines.includes(line)
    )
      continue
    if (
      /\b(?:re-?zon\w*|zoning|subdivision|lot[s]?|plat[s]?|redevelop\w*|development|annex\w*|housing|apartment\w*|residential|duplex\w*|commercial|sewer|water main|drainage|easement|stormwater|site plan|land use|construction|road extension|building permit\w*|infrastructure|capital improvement\w*|conditional use)\b/i.test(
        line,
      )
    )
      lines.push(line)
  }
  return { date, lines: lines.slice(0, 12) }
}
const topics = ['Lots & subdivisions', 'Zoning & land use', 'Housing', 'Roads & utilities', 'Other']
function category(text) {
  if (/\b(plat|lot|subdivision)/i.test(text)) return 0
  if (/rezon|zon(ing|e)|annex|conditional use/i.test(text)) return 1
  if (/housing|apartment|duplex|residential/i.test(text)) return 2
  if (/sewer|water|road|easement|infrastructure|drainage|capital improvement/i.test(text)) return 3
  return 4
}
// Keep the city's own words. Gemma may assign only one topic per excerpt.
export async function classify(lines) {
  const { categories: answers } = await askGemma(
    'agenda',
    lines.map((s) => s.slice(0, 560)),
    AbortSignal.timeout(78000),
  )
  if (
    !Array.isArray(answers) ||
    answers.length !== lines.length ||
    !answers.every((n) => Number.isInteger(n) && n >= 0 && n < topics.length)
  )
    throw Error('Incomplete')
  return answers
}

let last,
  checking = false
export async function cityData() {
  if (last && Date.now() - last.time < 900000) return last
  const [projectPage, events, permits] = await Promise.all(
    ['project-tracker/', 'events-sitemap.xml', 'building-permit-data-reports/'].map((path) =>
      page(path).catch(() => ''),
    ),
  )
  const reportMatches = [
    ...permits.matchAll(
      /href="(https:\/\/www\.nixa\.com\/wp-content\/uploads\/[A-Za-z0-9/_.-]+\.pdf)"[^>]*>([\s\S]{1,430}?)<\/a>/gi,
    ),
  ]
  const reports = reportMatches
    .map((m) => ({ href: m[1], title: plain(m[2]) }))
    .filter((r) => /\b202[6-9]\b/.test(r.title) && /permit|report/i.test(r.title))
  const found = {
    time: Date.now(),
    projects: projects(projectPage),
    meetings: meetings(events),
    reports: reports.slice(-36),
  }
  if (!found.projects.length && !found.meetings.length && !found.reports.length)
    throw Error('City pages unavailable')
  if (found.meetings.length && found.projects.length) last = found
  return found
}
export async function readCity(id) {
  const data = await cityData()
  const item = [...data.projects, ...data.meetings].find((v) => v.id === id)
  if (!item || !item.href.startsWith(base)) throw Error('Choose a city entry')
  const html = await page(item.href.slice(base.length))
  if (item.point) {
    const entry = html.split('<div class="pro_facts">')[1]?.slice(0, 1800) || ''
    const status = plain(entry.match(/<li class="[^"]*\bactive\b[^"]*">([\s\S]*?)<\/li>/)?.[1] || '')
    const text = plain(entry.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] || '')
    if (!text) throw Error('Open the city source')
    return { lines: [{ topic: status.slice(0, 60) || 'City project', text: excerpt(text) }] }
  }
  const { date, lines } = agenda(html)
  let tags
  if (lines.length && !checking) {
    checking = true
    try {
      tags = await classify(lines)
    } catch {
    } finally {
      checking = false
    }
  }
  return {
    date,
    ai: !!tags,
    lines: lines.map((line, i) => ({ text: excerpt(line), topic: topics[tags?.[i] ?? category(line)] })),
  }
}
function excerpt(s) {
  const words = s.split(' ')
  return words.slice(0, 24).join(' ') + (words.length > 24 ? '…' : '')
}
