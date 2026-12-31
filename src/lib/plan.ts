import type { Day, PlanInput, PlannedRun, Recipe, Weekday } from '../types'
import { addDays, daysBetween, num, weekday } from './days'
import { buildStarter, sessionDays } from './starter'
import { easy, fit, half, hard, long, race, recipeKm, smaller, strides, test } from './runs'

// Fixed rules, no guessing: the same answers always give the same plan.
export const RAMP = 1.1 // No run goes more than 10% past the longest of the 30 days before it.
const STEP = 0.5 // Under 5 km, 10% is too little to notice, so half a km is allowed.
export const mostAfter = (longest: number) => Math.max(longest * RAMP, longest + STEP)
export const RAMP_DAYS = 30
export const HARD_SHARE = 0.2 // Hard running stays within a fifth of the week.

const I = (reps: number, m: number): Recipe => ({ effort: 'interval', reps, metres: m })
const T = (m: number, reps = 1): Recipe => ({ effort: 'tempo', reps, metres: m })
const G = (m: number, reps = 1): Recipe => ({ effort: 'goal', reps, metres: m })
/** A long run that ends with this many km at goal pace, in place of the week's second hard run. */
interface Finish { finish: number }
type Slot = Recipe | Finish | 'strides' | 'test'

interface Template {
  name: string
  minWeeks: number
  weeks: number
  longPeak: number
  minPeak: number
  /** Eight building weeks. Longer and shorter plans stretch or squeeze them. */
  first: Slot[]
  second: Slot[]
  light: [Slot, Slot]
  /** The weeks between the last big one and race week, as parts of the biggest week and long run. */
  taper: { total: number; long: number; slots: [Slot, Slot] }[]
  /** Marathon long runs take up more of the week. */
  longMore?: number
  /** The longest run to reach before the race, when 10% short of it is asking too much. */
  enough?: number
  raceWeek: Slot
}
export const GOALS: Record<number, Template> = {
  5: {
    name: '5K', minWeeks: 6, weeks: 8, longPeak: 14, minPeak: 22,
    first: ['strides', I(6, 400), I(8, 400), I(6, 600), I(5, 800), I(6, 800), I(5, 1000), I(4, 1000)],
    second: ['test', T(3000), T(3000), T(4000), G(600, 5), T(4000), G(1000, 4), G(1000, 3)],
    light: [I(6, 400), T(3000)], taper: [], raceWeek: G(400, 4),
  },
  10: {
    name: '10K', minWeeks: 6, weeks: 10, longPeak: 16, minPeak: 30,
    first: ['strides', I(6, 400), I(6, 600), I(5, 800), I(5, 1000), I(6, 800), I(5, 1000), I(4, 1000)],
    second: ['test', T(3000), T(4000), T(2000, 2), G(1000, 4), T(5000), G(2000, 3), G(1000, 5)],
    light: [I(6, 400), T(3000)], taper: [{ total: 0.69, long: 0.6, slots: [G(1000, 3), I(4, 400)] }], raceWeek: G(1000, 2),
  },
  21.0975: {
    name: 'Half marathon', minWeeks: 8, weeks: 12, longPeak: 20, minPeak: 40,
    first: ['strides', I(6, 800), I(5, 1000), I(5, 1000), I(4, 1200), I(5, 1000), T(2000, 3), I(4, 1000)],
    second: ['test', T(3000), T(4000), T(2000, 2), T(5000), G(5000), { finish: 4 }, { finish: 6 }],
    light: [I(6, 400), G(3000)], taper: [{ total: 0.69, long: 0.6, slots: [G(4000), I(4, 400)] }], raceWeek: G(2000),
  },
  42.195: {
    name: 'Marathon', minWeeks: 12, weeks: 16, longPeak: 32, minPeak: 62, longMore: 1.25, enough: 28,
    first: ['strides', I(6, 800), I(5, 1000), T(2000, 3), I(5, 1000), T(3000, 2), T(2000, 4), T(3000, 2)],
    second: ['test', T(4000), T(5000), G(6000), { finish: 5 }, G(8000), { finish: 8 }, { finish: 10 }],
    light: [I(6, 400), G(4000)],
    taper: [{ total: 0.8, long: 0.65, slots: [T(2000, 3), G(5000)] }, { total: 0.6, long: 0.42, slots: [G(4000), I(4, 400)] }],
    raceWeek: G(2000),
  },
}
export const MAX_WEEKS = 20

// How far each building week is between the starting and biggest week, and the same for the long run.
const VOLUME = [0, 2, 5, 7, 10, 13, 14, 12].map((n) => n / 14)
const LONG = [0, 1, 2, 3, 4.5, 6, 7, 7].map((n) => n / 7)
const LONG_SHARE = [0, 1, 0.65, 0.55, 0.45, 0.4, 0.4, 0.4]
const between = (list: number[], x: number) => {
  const a = Math.min(Math.floor(x), list.length - 1)
  return list[a] + (list[Math.min(a + 1, list.length - 1)] - list[a]) * (x - a)
}

/** Days for hard runs: never next to each other or to the long run, spread as evenly as the week allows. */
export function hardDays(days: Weekday[], longDay: Weekday): Weekday[] {
  const gap = (a: number, b: number) => (b - a + 7) % 7 || 7
  const free = days.filter((d) => d !== longDay && gap(d, longDay) > 1 && gap(longDay, d) > 1)
    .sort((a, b) => gap(longDay, a) - gap(longDay, b))
  let best: Weekday[] = []
  let score = 0
  const consider = (pick: Weekday[]) => {
    const stops = [longDay, ...pick, longDay]
    const gaps = stops.slice(1).map((d, i) => gap(stops[i], d))
    const s = gaps.some((g) => g < 2) ? 0 : gaps.reduce((a, b) => a * b, 1)
    if (s >= score && s > 0) { best = pick; score = s }
  }
  if (days.length >= 5) for (const a of free) for (const b of free) if (gap(longDay, a) < gap(longDay, b)) consider([a, b])
  if (!best.length && days.length >= 3) for (const a of free) consider([a])
  return best
}

const isRecipe = (s: Slot): s is Recipe => typeof s === 'object' && 'reps' in s
const isFinish = (s: Slot): s is Finish => typeof s === 'object' && 'finish' in s

/** Makes sessions bigger or smaller for someone who runs more or less than 40 km a week. */
function scale(s: Slot, by: number): Slot {
  if (isFinish(s)) return { finish: Math.max(1, Math.round(s.finish * by)) }
  if (!isRecipe(s)) return s
  if (s.reps === 1) return { ...s, metres: Math.max(1000, Math.round((s.metres * by) / 500) * 500) }
  return { ...s, reps: Math.max(2, Math.round(s.reps * by)) }
}

interface Week { total: number; long: number; slots: Slot[]; rest?: boolean }
/** The weeks after a race, as parts of a normal week. */
const RECOVERY = [0.3, 0.5, 0.7]

function weekList(input: PlanInput, t: Template): Week[] {
  const { startKm, days } = input
  const two = days.length >= 5
  const room = input.weeks - 1 - t.taper.length
  const recover = Math.max(0, Math.min(input.recover ?? 0, RECOVERY.length, room - 1))
  const before = room - recover
  const light = (n: number) => n % 4 === 0 && n < before
  const lightWeeks = Array.from({ length: before }, (_, i) => i + 1).filter(light)
  const building = before - lightWeeks.length
  const peak = input.peakKm ?? Math.max(startKm * 1.35, t.minPeak)
  const from = Math.min(startKm, peak)
  // Someone already running further keeps more of their long run.
  const longPeak = input.peakLongKm ?? Math.max(t.longPeak, Math.min(input.longestKm, t.longPeak * 1.3))
  const firstLong = Math.min(half(mostAfter(input.longestKm)), longPeak)
  const share = Math.min(1, LONG_SHARE[days.length] * (t.longMore ?? 1))
  const by = Math.min(1.6, Math.max(0.4, startKm / 40))
  const longFor = (km: number, total: number) => half(Math.min(km, total * share))

  const out: Week[] = RECOVERY.slice(RECOVERY.length - recover).map((part, i) => {
    const total = Math.round(from * part)
    return { total, long: longFor(input.longestKm, total), slots: [], rest: i === 0 && recover > 1 }
  })
  let big = { total: from, long: input.longestKm }
  let b = 0
  for (let n = 1; n <= before; n++) {
    if (light(n)) {
      const easeTo = n === 4 ? 0.8 : 0.75
      const last = n === lightWeeks.at(-1)
      out.push({
        total: Math.round(big.total * easeTo),
        long: half(big.long * easeTo),
        slots: last && lightWeeks.length > 1 ? (two ? ['strides', 'test'] : ['test']) : two ? t.light : [t.light[0]],
      })
      continue
    }
    const x = building > 1 ? (b * 7) / (building - 1) : 7
    const k = Math.round(x)
    const wanted = Math.round(from + between(VOLUME, x) * (peak - from))
    const total = b ? Math.min(wanted, Math.ceil(big.total * RAMP)) : wanted
    big = { total, long: longFor(firstLong + between(LONG, x) * (longPeak - firstLong), total) }
    // With a recent result there is nothing to test yet, so the first week has a short tempo.
    const second = b === 0 && input.recent ? T(3000) : t.second[k]
    const first = t.first[k]
    const one = isFinish(second) ? (k === 7 ? first : second) : k % 2 ? first : second
    out.push({ ...big, slots: two ? [first, second] : [one] })
    b++
  }
  for (const w of t.taper) {
    out.push({ total: Math.round(big.total * w.total), long: half(big.long * w.long), slots: two ? w.slots : [w.slots[0]] })
  }
  out.push({ total: Math.round(big.total * 0.38), long: 0, slots: [t.raceWeek] })
  return out.map((w) => ({ ...w, slots: w.slots.map((s) => scale(s, by)) }))
}

/** Trims the week's hard running until it fits. Tests are left whole. */
function trim(slots: Slot[], total: number): Slot[] {
  const list = [...slots]
  const size = (s: Slot) => (isRecipe(s) ? recipeKm(s) : isFinish(s) ? s.finish : 0)
  while (list.reduce((a, s) => a + size(s), 0) > total * HARD_SHARE + 1e-6) {
    const i = list.reduce((m, s, j) => (size(s) > size(list[m]) ? j : m), 0)
    const s = list[i]
    if (isFinish(s)) list[i] = s.finish > 1 ? { finish: s.finish - 1 } : 'strides'
    else if (isRecipe(s)) list[i] = smaller(s) ?? 'strides'
  }
  return list
}

/** Splits easy distance over the days: whole km first, the extra to the first and last of them. */
function share(km: number, days: Weekday[], inOrder: boolean, least: number): Map<Weekday, number> {
  const use = days.slice(0, Math.max(0, Math.min(days.length, Math.floor(km / least))))
  const order = inOrder || use.length < 3 ? use : [use[0], use[use.length - 1], ...use.slice(1, -1)]
  const each = Math.floor(km / (use.length || 1))
  let left = km - each * use.length
  const out = new Map<Weekday, number>()
  for (const d of order) {
    const extra = Math.min(1, Math.max(0, left))
    left -= extra
    out.set(d, half(each + extra))
  }
  return out
}

export function raceDay(input: PlanInput): Day {
  return input.raceDate ?? addDays(input.start, (input.weeks - 1) * 7 + input.longDay)
}

export function buildRuns(input: PlanInput): PlannedRun[] {
  if (input.starter) return buildStarter(input, raceDay(input))
  const t = GOALS[input.goalKm]
  const days = [...input.days].sort((a, b) => a - b)
  const hards = hardDays(days, input.longDay)
  const raceOn = raceDay(input)
  const runs: PlannedRun[] = []

  const known = [{ date: addDays(input.start, -1), km: input.longestKm }]
  weekList(input, t).forEach((w, i) => {
    const raceWeek = i + 1 === input.weeks
    const dateOf = (d: Weekday) => addDays(input.start, i * 7 + d)
    /** The week's runs, with hard running kept to a fifth of `total`. */
    const week = (total: number): PlannedRun[] => {
      const out: PlannedRun[] = []
      const put = (d: Weekday, body: ReturnType<typeof easy>) => {
        // Nothing on the day before the race, or after it.
        if (daysBetween(dateOf(d), raceOn) > 1) out.push({ id: crypto.randomUUID(), date: dateOf(d), week: i + 1, ...body })
      }
      const slots = trim(w.slots, total)
      const finish = slots.find(isFinish)
      let rest = w.total - w.long
      const used = new Set<Weekday>(raceWeek ? [] : [input.longDay])
      slots.filter((s) => !isFinish(s)).forEach((s, j) => {
        const d = hards[j]
        if (d === undefined || (raceWeek && daysBetween(dateOf(d), raceOn) < 3)) return
        // Someone who can't run a session's full length yet gets a shorter one, and keeps the rest of the week.
        const most = mostAfter(longestBefore([...known, ...runs, ...out], dateOf(d)) || input.longestKm)
        const quick = strides(Math.max(3, Math.min(half((w.total / 40) * 7), 7)))
        const full = s === 'test' ? test() : isRecipe(s) ? hard(s) : quick
        const body = s === 'test' && full.km > most ? quick : full
        put(d, body)
        used.add(d)
        rest -= Math.min(body.km, half(most))
      })
      if (!raceWeek) put(input.longDay, long(w.long, finish ? Math.min(finish.finish, Math.floor(w.long / 2)) : 0))
      const open = days.filter((d) => !used.has(d) && !(w.rest && d < 3) && (!raceWeek || daysBetween(dateOf(d), raceOn) > 1))
      const most = raceWeek ? Infinity : w.long
      for (const [d, km] of share(Math.max(0, rest), open, raceWeek, w.total < 15 ? 2 : 3)) put(d, easy(Math.min(km, most)))
      out.sort((a, b) => a.date.localeCompare(b.date))
      return limit(out, [...known, ...runs])
    }
    // The limits can leave a week shorter than planned, and then its hard running has to come down too.
    let total = w.total
    let out = week(total)
    const hardKm = (list: PlannedRun[]) => list.reduce((a, r) => a + (r.kind === 'test' ? 0 : r.hardKm), 0)
    while (hardKm(out) > weekKm(out) * HARD_SHARE + 1e-6 && total > 1) {
      total = Math.min(total - 1, weekKm(out))
      out = week(total)
    }
    runs.push(...out)
  })
  runs.push({ id: crypto.randomUUID(), date: raceOn, week: input.weeks, ...race(input.goalKm) })
  return runs
}

/** Shortens anything that goes too far past the longest run of the 30 days before it. */
export function limit(runs: PlannedRun[], done: { date: Day; km: number }[], from: Day = ''): PlannedRun[] {
  const past = [...done]
  return runs.map((r) => {
    if (r.date < from || r.skipped) return r
    const longest = longestBefore(past, r.date)
    const out = longest ? fit(r, mostAfter(longest)) : r
    past.push({ date: out.date, km: out.km })
    return out
  })
}
export function longestBefore(done: { date: Day; km: number }[], date: Day): number {
  const near = done.filter((d) => d.date < date && daysBetween(d.date, date) <= RAMP_DAYS)
  return near.reduce((m, d) => Math.max(m, d.km), 0)
}

/** What the rules can't make safe, said plainly. */
export function problems(input: PlanInput, runs: PlannedRun[]): string[] {
  const out: string[] = []
  if (input.starter) {
    const n = sessionDays(input.days).length
    if (n > 2) return []
    return [`These days leave room for ${n === 1 ? 'one run' : 'two runs'} a week. Three, with a day off between, works better.`]
  }
  const t = GOALS[input.goalKm]
  const weeks = input.weeks - (input.recover ?? 0)
  if (weeks < t.minWeeks) {
    const name = t.name.replace(/^[HM]/, (c) => c.toLowerCase())
    out.push(`That leaves ${weeks} weeks${input.recover ? ' after the easy ones' : ''}. `
      + `A ${name} plan needs at least ${t.minWeeks}. Pick a later race.`)
  }
  if (!hardDays(input.days, input.longDay).length) {
    out.push('These days leave no room for a hard run with easy days around it, so every run is easy.')
  }
  const raceOn = raceDay(input)
  const longest = longestBefore(runs.filter((r) => r.kind !== 'race'), raceOn)
  if (longest < (t.enough ?? input.goalKm / RAMP)) {
    out.push(`Your longest run in the month before the race would be ${num(longest)} km, a big jump to ${num(input.goalKm)}. `
      + 'A later race, a shorter one, or more days a week would make it safer.')
  }
  return out
}
/** Says why a chosen peak can't be reached. */
export function shortOfPeak(input: PlanInput, runs: PlannedRun[]): string[] {
  const train = runs.filter((r) => r.week < input.weeks)
  const each = Array.from({ length: input.weeks - 1 }, (_, i) => weekKm(train.filter((r) => r.week === i + 1)))
  const top = Math.max(0, ...each)
  const longest = Math.max(0, ...train.map((r) => r.km))
  const out: string[] = []
  if (input.peakKm && top < input.peakKm * 0.95) {
    out.push(`Your biggest week would be ${num(top)} km, not ${num(input.peakKm)}. `
      + `Getting there from ${num(input.startKm)} km needs more weeks or more days.`)
  }
  if (input.peakLongKm && longest < input.peakLongKm * 0.95) {
    out.push(`Your longest run would be ${num(longest)} km, not ${num(input.peakLongKm)}. `
      + 'It grows about 10% at a time, and stays in proportion to the week. A bigger week or more weeks would help.')
  }
  return out
}
export const weekKm = (runs: PlannedRun[]) => runs.reduce((a, r) => a + (r.skipped ? 0 : r.km), 0)
export const planWeek = (start: Day, date: Day) => Math.floor(daysBetween(start, date) / 7) + 1
export { weekday }
