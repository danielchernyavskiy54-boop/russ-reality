import { defaults, type Loan } from './math.ts'

export const surveyUrl = 'https://www.freddiemac.com/pmms'
export type Survey = {
  source: string
  date: string
  checked: string
  thirty: number
  fifteen: number
}

export function formatDay(day: string) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}

// A failed or cached refresh must never replace a newer, complete survey.
export function latestSurvey(current: Survey, next?: Partial<Survey> | null, now = Date.now()): Survey {
  if (
    !next ||
    next.source !== surveyUrl ||
    !validDay(next.date) ||
    !validDay(next.checked) ||
    next.date > next.checked ||
    next.checked > new Date(now).toISOString().slice(0, 10) ||
    next.date < current.date ||
    (next.date === current.date && next.checked < current.checked) ||
    ![next.thirty, next.fifteen].every((n) => typeof n === 'number' && n > 0 && n < 30)
  )
    return current
  return next as Survey
}

export function oldSurvey(survey: Survey, now = Date.now()) {
  return now - Date.parse(survey.date + 'T12:00:00Z') > 10 * 86400000
}

export function surveyRate(years: number, survey: Survey) {
  return years === 30 ? survey.thirty : years === 15 ? survey.fifteen : null
}

// Re-evaluate automatic terms at the point of use. A buyer's entered rate,
// including 0 or a number identical to the last survey, always stays fixed.
export function withRate<T extends Loan>(loan: T, survey: Survey): T {
  if (loan.customRate) return loan
  const rate = surveyRate(loan.years, survey) ?? defaults.rate
  return rate === loan.rate ? loan : { ...loan, rate }
}
