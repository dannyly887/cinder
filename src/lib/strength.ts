import type { Day, Plan } from '../types'
import { addDays, daysBetween } from './days'
import { isBig, isHard } from './runs'

// Where lifting fits around the running. Worked out from the runs as they stand, so it follows when one moves.

/** Lifting days for the week starting on `start`. Best first: after a hard run, then well clear of the next big one. */
export function strengthDays(plan: Pick<Plan, 'runs' | 'strength'>, start: Day): Day[] {
  const runs = plan.runs.filter((r) => !r.skipped)
  const on = (d: Day) => runs.find((r) => r.date === d)
  const race = runs.find((r) => r.kind === 'race')
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  // One light day is plenty the week before the race, and none in the last six days.
  const toRace = race ? daysBetween(start, race.date) : 99
  const want = toRace >= 0 && toRace < 14 ? Math.min(1, plan.strength ?? 0) : plan.strength ?? 0
  const scored = days.flatMap((d) => {
    const today = on(d)
    const next = on(addDays(d, 1))
    if (today?.kind === 'long' || today?.kind === 'race' || today?.kind === 'test' || (next && isBig(next))) return []
    if (race && daysBetween(d, race.date) < 7) return []
    return [{ d, score: today && isHard(today) ? 0 : today ? 1 : 2 }]
  }).sort((a, b) => a.score - b.score || a.d.localeCompare(b.d))
  // Leaves a day between lifts, unless the week has no room for that.
  const out: Day[] = []
  for (const apart of [2, 1]) {
    for (const { d } of scored) {
      if (out.length < want && !out.includes(d) && out.every((x) => Math.abs(daysBetween(x, d)) >= apart)) out.push(d)
    }
  }
  return out.sort()
}
