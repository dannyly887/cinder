import type { Day, Log, Plan, TimedRun } from '../types'
import { addDays, daysBetween, plural } from './days'
import { half } from './runs'

export const DISTANCES = [5, 10, 21.0975, 42.195]
/** 21.3 on a watch is still a half marathon. */
export const nearest = (km: number) => DISTANCES.find((d) => Math.abs(km - d) / d < 0.03)

/** The newest all-out result: a test or race from the last 90 days, or the one the plan already uses. */
export function latestResult(logs: Log[], plan: Plan | null, today: Day): TimedRun | null {
  const found = logs.flatMap((l): TimedRun[] => {
    if (!l.seconds || daysBetween(l.date, today) > 90) return []
    if (l.kind === 'test') return [{ km: 5, seconds: l.seconds, date: l.date }]
    const km = l.kind === 'race' ? nearest(l.km) : undefined
    return km ? [{ km, seconds: l.seconds, date: l.date }] : []
  }).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0]
  const basis = plan?.basis ?? null
  return found && (!basis?.date || (found.date ?? '') >= basis.date) ? found : basis
}

export interface Now { startKm: number; longestKm: number; text: string }
/** What someone has really been running, once there are two weeks of it. Null means there isn't enough to go on. */
export function runningNow(logs: Log[], today: Day): Now | null {
  const month = logs.filter((l) => l.date <= today && daysBetween(l.date, today) < 28)
  const first = month.reduce((d, l) => (l.date < d ? l.date : d), today)
  const span = daysBetween(first, today) + 1
  if (month.length < 4 || span < 14) return null
  // Older runs mean the month was a whole one, gaps included.
  const older = logs.some((l) => l.date < addDays(today, -27))
  const startKm = Math.max(5, Math.round((month.reduce((a, l) => a + l.km, 0) / (older ? 28 : span)) * 7))
  const longestKm = Math.max(2, half(Math.max(...logs.filter((l) => l.date <= today && daysBetween(l.date, today) <= 30).map((l) => l.km))))
  return { startKm, longestKm, text: `From your ${plural(month.length, 'run')} in the last 4 weeks.` }
}

export interface Trend { points: { date: Day; pace: number }[]; now: number; before: number | null }
/** Pace on easy days, where getting faster at the same effort means getting fitter. */
export function easyTrend(logs: Log[], today: Day): Trend | null {
  const runs = logs.filter((l) => l.seconds && l.km >= 2 && ['easy', 'strides', 'long'].includes(l.kind))
    .sort((a, b) => a.date.localeCompare(b.date))
  if (runs.length < 3) return null
  const mean = (list: Log[]) => (list.length ? list.reduce((a, l) => a + (l.seconds ?? 0), 0) / list.reduce((a, l) => a + l.km, 0) : null)
  const age = (l: Log) => daysBetween(l.date, today)
  const now = mean(runs.filter((l) => age(l) < 28))
  if (now === null) return null
  return {
    points: runs.map((l) => ({ date: l.date, pace: (l.seconds ?? 0) / l.km })),
    now, before: mean(runs.filter((l) => age(l) >= 28 && age(l) < 56)),
  }
}
