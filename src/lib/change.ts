import type { Day, Log, Plan, PlannedRun, TimedRun } from '../types'
import { addDays, dayDate, daysBetween, monday, num, plural, shortDate, weekday } from './days'
import { clock, fitness, outOfReach, predict } from './pace'
import { restage, runWalk } from './starter'
import { limit, longestBefore, mostAfter } from './plan'
import { easy, half, inText, isBig, isHard, test } from './runs'

// Everything that changes a plan. Each takes the runs and gives back new ones, so undo is putting the old ones back.
const sorted = (runs: PlannedRun[]) => [...runs].sort((a, b) => a.date.localeCompare(b.date))
const swapBody = (r: PlannedRun, body: ReturnType<typeof easy> | ReturnType<typeof runWalk>): PlannedRun => ({
  ...r, recipe: undefined, name: undefined, stage: undefined, minutes: undefined, ...body,
})

/** Moves a run. If that day already has one, the two trade places. */
export function move(runs: PlannedRun[], id: string, date: Day): PlannedRun[] {
  const run = runs.find((r) => r.id === id)
  if (!run) return runs
  const other = runs.find((r) => r.date === date && r.id !== id)
  return sorted(runs.map((r) => {
    if (r === run) return { ...r, date, week: r.week + weekShift(run.date, date) }
    if (r === other) return { ...r, date: run.date, week: r.week - weekShift(run.date, date) }
    return r
  }))
}
const mondayIndex = (d: Day) => Math.floor((Date.parse(`${d}T00:00:00Z`) / 86400000 + 3) / 7)
const weekShift = (a: Day, b: Day) => mondayIndex(b) - mondayIndex(a)

/** Two hard or long runs on back-to-back days that weren't before. */
export function clash(before: PlannedRun[], after: PlannedRun[]): string | null {
  const pairs = (runs: PlannedRun[]) => {
    const big = sorted(runs.filter((r) => isBig(r) && !r.skipped))
    return big.slice(1).flatMap((r, i) => (daysBetween(big[i].date, r.date) === 1 ? [[big[i], r] as const] : []))
  }
  const old = new Set(pairs(before).map(([a, b]) => a.id + b.id))
  const made = pairs(after).find(([a, b]) => !old.has(a.id + b.id))
  return made ? 'Puts two big runs back to back' : null
}

/** The most a run should be, when it is longer than that. Counts runs done, and planned ones from `today` on. */
export function tooLong(runs: PlannedRun[], id: string, done: { date: Day; km: number }[], today: Day): number | null {
  const run = runs.find((r) => r.id === id)
  if (!run || run.kind === 'race' || run.kind === 'walk') return null
  const longest = longestBefore([...done, ...runs.filter((r) => !r.skipped && r.date >= today && r.id !== id)], run.date)
  const most = half(mostAfter(longest))
  return longest && run.km > most ? most : null
}

export type Ease = 'easy' | 'rest'
/** For feeling ill, sore or worn out: easy and shorter, or nothing, for some days. */
export function easeOff(runs: PlannedRun[], done: { date: Day; km: number }[], from: Day, days: number, how: Ease): PlannedRun[] {
  const to = addDays(from, days)
  const eased = runs.map((r) => {
    if (r.date < from || r.date >= to || r.skipped || r.kind === 'race') return r
    if (how === 'easy' && r.kind === 'walk') return swapBody(r, runWalk((r.stage ?? 0) - 2))
    return how === 'rest' ? { ...r, skipped: true } : swapBody(r, easy(Math.max(3, half(r.km * 0.7))))
  })
  // Coming back: the first week after a full stop is easy too.
  const back = how === 'rest' && days >= 7 ? gentleWeek(eased, to) : eased
  // Run and walk sessions pick up from the last step, or below it after a longer break.
  const last = eased.filter((r) => r.kind === 'walk' && r.date < to && !r.skipped).at(-1)?.stage ?? 0
  const drop = how === 'easy' || days < 7 ? 1 : days < 14 ? 0 : -1
  return relimit(restage(back, to, last + drop), done, to)
}
const gentleWeek = (runs: PlannedRun[], from: Day) => {
  const to = addDays(from, 7)
  return runs.map((r) => (r.date >= from && r.date < to && isHard(r) && r.kind !== 'race' ? swapBody(r, easy(r.km)) : r))
}
/** Counts only runs really done, then what is still planned. After a long gap it starts from 70% of the old best. */
function relimit(runs: PlannedRun[], done: { date: Day; km: number }[], from: Day): PlannedRun[] {
  const next = runs.find((r) => r.date >= from && !r.skipped)
  if (!next) return runs
  const known = [...done]
  if (!known.some((d) => d.date < next.date && daysBetween(d.date, next.date) <= 30)) {
    const best = Math.max(5, ...(done.length ? done : runs.filter((r) => r.date < from)).map((r) => r.km))
    known.push({ date: addDays(next.date, -1), km: best * 0.7 })
  }
  return limit(runs, known, from)
}

export interface Advice {
  id: string
  text: string
  action: string
  /** The run it is about, when it may just not be logged yet. */
  runId?: string
  /** A run logged as extra that was probably the planned one. */
  count?: { logId: string; run: PlannedRun }
  /** What to change. Nothing happens until it is tapped. */
  apply: () => Partial<Pick<Plan, 'runs' | 'basis' | 'goalSeconds'>>
}

const live = (logs: Log[]) => logs.filter((l) => !l.deleted)
export function advice(plan: Plan, allLogs: Log[], today: Day): Advice[] {
  const logs = live(allLogs).sort((a, b) => a.date.localeCompare(b.date))
  const logged = new Set(logs.map((l) => l.runId))
  const out: Advice[] = []

  const missed = plan.runs.filter((r) => r.date < today && !r.skipped && !logged.has(r.id) && r.kind !== 'race')
  const ids = new Set(missed.map((r) => r.id))
  const first = missed[0]
  const weekOff = !!first && daysBetween(first.date, today) >= 7 && !logs.some((l) => l.date >= first.date)
  if (first && (missed.length > 3 || (missed.length > 1 && weekOff))) {
    out.push({
      id: `rebuild-${today}`,
      text: `${plural(missed.length, 'run')} missed since ${shortDate(first.date)}. `
        + (plan.input.starter ? 'The plan can pick up from the last run you did, and build again.'
          : 'The next week can go easy, and long runs can restart from what you’ve run lately.'),
      action: 'Rebuild',
      apply: () => {
        const skipped = plan.runs.map((r) => (ids.has(r.id) ? { ...r, skipped: true } : r))
        const last = plan.runs.filter((r) => r.kind === 'walk' && logged.has(r.id)).at(-1)?.stage ?? 0
        return { runs: relimit(restage(gentleWeek(skipped, today), today, last), logs, today) }
      },
    })
  } else {
    const spare = logs.filter((l) => !l.runId)
    for (const m of missed) {
      const near = spare.find((l) => l.date === m.date)
      if (near && m.kind !== 'test' && !plan.settled.includes(`count-${near.id}`)) {
        out.push({
          id: `count-${near.id}`,
          text: `You logged ${num(near.km)} km as an extra run on ${dayDate(m.date)}. Was it the planned ${inText(m)}?`,
          action: 'Yes, count it',
          count: { logId: near.id, run: m },
          apply: () => ({}),
        })
        continue
      }
      out.push({
        id: `missed-${m.id}`,
        text: `${dayDate(m.date)}: ${inText(m)} isn’t logged. If you missed it, drop it. Don’t squeeze it in later.`,
        action: 'Drop it',
        runId: m.id,
        apply: () => ({ runs: plan.runs.map((r) => (r.id === m.id ? { ...r, skipped: true } : r)) }),
      })
    }
  }

  const done = [{ date: addDays(plan.input.start, -1), km: plan.input.longestKm }, ...logs.map((l) => ({ date: l.date, km: l.km }))]
  // A big week shows by its end, so it still counts on the Monday and Tuesday after.
  const weekOf = [monday(today), ...(weekday(today) < 2 ? [addDays(monday(today), -7)] : [])]
  for (const from of weekOf.filter((d) => d >= plan.input.start)) {
    const total = (list: { date: Day; km: number }[]) => list.filter((x) => monday(x.date) === from).reduce((a, x) => a + x.km, 0)
    const [ran, planned] = [total(logs), total(plan.runs)]
    if (ran > planned * 1.25 && ran - planned >= 5) {
      out.unshift({
        id: `much-${from}`,
        text: `You ran ${num(ran)} km ${from === weekOf[0] ? 'this' : 'last'} week, and the plan had ${num(planned)}. `
          + 'Big jumps raise the risk of injury. The next 3 days can go easier.',
        action: 'Ease off',
        apply: () => ({ runs: easeOff(plan.runs, done, today, 3, 'easy') }),
      })
    }
  }
  const gentle = logs.filter((l) => ['easy', 'strides', 'long', 'walk'].includes(l.kind) && daysBetween(l.date, today) < 14).slice(-3)
  const lastEasy = gentle.at(-1)
  if (lastEasy?.feel === 'hard' && gentle.filter((l) => l.feel === 'hard').length > 1) {
    out.unshift({
      id: `tired-${lastEasy.id}`,
      text: 'Your easy runs have felt too hard lately. Slow down until you can talk. The next 7 days can go easier too.',
      action: 'Ease off',
      apply: () => ({ runs: easeOff(plan.runs, done, today, 7, 'easy') }),
    })
  }

  const goalKm = plan.input.goalKm
  const real = outOfReach(plan.basis, plan.goalSeconds, goalKm)
  if (real && plan.basis && plan.goalSeconds) {
    const easier = Math.ceil(real / 60) * 60
    out.unshift({
      id: `goal-${plan.basis.km}-${plan.basis.seconds}-${plan.goalSeconds}`,
      text: `${clock(plan.goalSeconds)} is well ahead of your ${resultName(plan.basis)}. Training for ${clock(easier)} would be safer.`,
      action: `Aim for ${clock(easier)}`,
      apply: () => ({ goalSeconds: easier }),
    })
  }

  const tested = logs.filter((l) => l.kind === 'test' && l.seconds).at(-1)
  // A race entered since then says more than an older test.
  if (tested?.seconds && (!plan.basis?.date || tested.date >= plan.basis.date)) {
    const result: TimedRun = { km: 5, seconds: tested.seconds, date: tested.date }
    const guess = predict(fitness(result), goalKm)
    if (plan.basis?.seconds !== result.seconds || plan.basis.km !== 5) {
      // Comes before anything about missed runs, because every pace depends on it.
      out.unshift({
        id: `paces-${tested.id}-${tested.seconds}`,
        text: `Your ${clock(result.seconds)} 5K predicts ${clock(guess)} for ${goalName(goalKm)}. Your paces can follow it.`,
        action: 'Use it',
        apply: () => ({ basis: result }),
      })
    }
  }

  const hardLogs = logs.filter((l) => ['intervals', 'tempo', 'goal'].includes(l.kind))
  const [a, b] = hardLogs.slice(-2)
  if (a && b && plan.basis && a.feel === 'hard' && b.feel === 'hard') {
    const slower: TimedRun = { ...plan.basis, seconds: Math.round(plan.basis.seconds * 1.02) }
    out.push({
      id: `slower-${b.id}`,
      text: 'Your last two hard runs felt too hard. Paces can come down about 2%.',
      action: 'Slow them',
      apply: () => ({ basis: slower }),
    })
  }
  const lastThree = hardLogs.slice(-3)
  const lastTest = addDays(raceOf(plan), -14)
  const next = plan.runs.find((r) => r.recipe && !r.skipped && !logged.has(r.id) && r.date >= today && r.date <= lastTest)
  if (lastThree.length === 3 && lastThree.every((l) => l.feel === 'easy') && next) {
    out.push({
      id: `test-${lastThree[2].id}`,
      text: `Your last three hard runs felt easy. A 5K test on ${dayDate(next.date)} would show if your paces should go up.`,
      action: 'Add the test',
      apply: () => ({ runs: limit(plan.runs.map((r) => (r.id === next.id ? swapBody(r, test()) : r)), logs, next.date) }),
    })
  }
  return out.filter((x) => !plan.settled.includes(x.id))
}
const raceOf = (p: Plan) => p.runs.find((r) => r.kind === 'race')?.date ?? '9999-12-31'
const NAMES: Record<number, string> = { 5: 'a 5K', 10: 'a 10K', 21.0975: 'a half marathon', 42.195: 'a marathon' }
/** "30:00 5K". */
export const resultName = (r: TimedRun) => `${clock(r.seconds)} ${goalName(r.km).replace(/^a /, '')}`
export const goalName = (km: number) => NAMES[km] ?? `${num(km)} km`
