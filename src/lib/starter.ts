import type { Block, Day, PlanInput, PlannedRun, Step, Weekday } from '../types'
import { addDays, daysBetween } from './days'

// For someone new to running: timed runs with walking breaks, building to 5 km. Distances are only estimates.
/** Seconds of running, seconds of walking between, and how many times. */
const STAGES: [number, number, number][] = [
  [60, 120, 8], [90, 120, 7], [120, 120, 6], [180, 120, 5], [240, 120, 5],
  [360, 120, 4], [480, 120, 3], [720, 120, 2], [900, 60, 2], [1200, 0, 1],
]
export const STARTER_WEEKS = STAGES.length
export const span = (seconds: number) => (seconds % 60 ? `${seconds} sec` : `${seconds / 60} min`)

const step = (name: string, seconds: number, effort: 'easy' | 'walk'): Step =>
  ({ name, seconds, effort, km: Math.round((seconds / (effort === 'walk' ? 600 : 480)) * 1000) / 1000 })
type Body = Pick<PlannedRun, 'kind' | 'km' | 'hardKm' | 'blocks' | 'name' | 'stage' | 'minutes'>
export function runWalk(at: number): Body {
  const stage = Math.max(0, Math.min(at, STAGES.length - 1))
  const [run, walk, times] = STAGES[stage]
  const main: Block = { times, steps: [step('Run', run, 'easy'), ...(times > 1 ? [step('Walk', walk, 'walk')] : [])] }
  const seconds = 600 + run * times + walk * (times - 1)
  const km = 1 + (run * times) / 480 + (walk * (times - 1)) / 600
  return {
    kind: 'walk', stage, hardKm: 0, km: Math.round(km * 10) / 10, minutes: Math.round(seconds / 60),
    name: times > 1 ? `${times} × run ${span(run)}, walk ${span(walk)}` : `Steady run, ${span(run)}`,
    blocks: [{ times: 1, steps: [step('Warm up', 300, 'walk')] }, main, { times: 1, steps: [step('Cool down', 300, 'walk')] }],
  }
}

/** Up to three of the chosen days, never two in a row, spread as evenly as they allow. */
export function sessionDays(days: Weekday[]): Weekday[] {
  let best: Weekday[] = []
  let score = 0
  for (let mask = 1; mask < 1 << days.length; mask++) {
    const pick = days.filter((_, i) => mask & (1 << i))
    if (pick.length > 3) continue
    const gaps = pick.map((d, i) => (pick[(i + 1) % pick.length] - d + 7) % 7 || 7)
    const s = gaps.some((g) => g < 2) ? 0 : pick.length * 1000 + gaps.reduce((a, b) => a * b, 1)
    if (s > score) { best = pick; score = s }
  }
  return best
}

export function buildStarter(input: PlanInput, raceOn: Day): PlannedRun[] {
  const runs: PlannedRun[] = []
  const days = sessionDays([...input.days].sort((a, b) => a - b))
  for (let w = 0; w < input.weeks; w++) {
    const stage = Math.floor((w * (STAGES.length - 1)) / Math.max(1, input.weeks - 1))
    for (const d of days) {
      const date = addDays(input.start, w * 7 + d)
      if (daysBetween(date, raceOn) > 1) runs.push({ id: crypto.randomUUID(), date, week: w + 1, ...runWalk(stage) })
    }
  }
  runs.push({
    id: crypto.randomUUID(), date: raceOn, week: input.weeks, kind: 'race', km: 5, hardKm: 5, name: 'Your first 5K',
    blocks: [{ times: 1, steps: [{ name: 'Run', km: 5, effort: 'easy' }] }],
  })
  return runs
}

/** Holds the runs from a day on to `stage`, then lets them climb one step a week until they're back on plan. */
export function restage(runs: PlannedRun[], from: Day, stage: number): PlannedRun[] {
  const first = runs.find((r) => r.kind === 'walk' && r.date >= from && !r.skipped)
  if (!first) return runs
  return runs.map((r) => {
    if (r.kind !== 'walk' || r.date < from || r.skipped) return r
    const most = Math.max(0, stage) + r.week - first.week
    return (r.stage ?? 0) > most ? { ...r, ...runWalk(most) } : r
  })
}
