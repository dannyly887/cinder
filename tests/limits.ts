import { describe, expect, it } from 'vitest'
import type { PlanInput, PlannedRun, Weekday } from '../src/types'
import { addDays, daysBetween, weekday } from '../src/lib/days'
import { buildRuns, GOALS, HARD_SHARE, mostAfter, RAMP_DAYS, raceDay, weekKm } from '../src/lib/plan'
import { isBig, title } from '../src/lib/runs'

// Each distance has its own test file, so they run side by side.
const weeks = (runs: PlannedRun[]) => [...new Set(runs.map((r) => r.week))].map((w) => runs.filter((r) => r.week === w))
const DAYS: [Weekday[], Weekday][] = [
  [[1, 3, 6], 6], [[0, 2, 5], 5], [[1, 2, 4, 6], 6], [[0, 1, 3, 4, 6], 6], [[0, 1, 2, 4, 5], 5], [[0, 1, 2, 3, 4, 5], 5], [[0, 1, 2, 3, 4, 5, 6], 6],
  [[5, 6], 6], [[4, 5, 6], 6], [[0, 1, 2, 3, 4], 2],
]

export function checkLimits(goal: number) {
  const cases: PlanInput[] = []
  for (const [days, longDay] of DAYS) {
    for (const [startKm, longestKm] of [[5, 2], [8, 3], [15, 6], [25, 9], [40, 12], [60, 18], [90, 26]]) {
      for (const n of [GOALS[goal].minWeeks, GOALS[goal].weeks, 15, 20]) {
        for (const raceDate of [null, addDays('2027-01-04', n * 7 - 2)]) {
          for (const recent of [null, { km: 5, seconds: 1500 }]) {
            cases.push({ goalKm: goal, goalSeconds: null, raceDate, weeks: n, start: '2027-01-04', startKm, longestKm, days, longDay, recent })
          }
        }
      }
    }
  }

  describe(`limits hold for ${cases.length} ${GOALS[goal].name} runners`, () => {
    const all = cases.map((input) => ({ input, runs: buildRuns(input) }))
    /** Collects what breaks a rule, so thousands of plans need one `expect`. */
    const broken = (check: (input: PlanInput, runs: PlannedRun[], bad: (why: string) => void) => void) => {
      const out: string[] = []
      for (const { input, runs } of all) check(input, runs, (why) => out.push(`${why} in ${JSON.stringify(input)}`))
      return out.slice(0, 5)
    }
    it('keeps every run within 10%, or half a km, of the longest in the 30 days before', () => {
      expect(broken((input, runs, bad) => {
        const done = [{ day: 0, km: input.longestKm }, ...runs.map((r) => ({ day: daysBetween(input.start, r.date) + 1, km: r.km }))]
        runs.forEach((r, i) => {
          const day = done[i + 1].day
          const longest = Math.max(...done.slice(0, i + 1).filter((d) => day - d.day <= RAMP_DAYS).map((d) => d.km))
          if (r.kind !== 'race' && r.km > mostAfter(longest) + 1e-6) bad(`${r.date} ${r.km}`)
        })
      })).toEqual([])
    })
    it('really builds up, however little someone runs now', () => {
      expect(broken((input, runs, bad) => {
        const early = weeks(runs).slice(0, -1)
        const top = Math.max(...early.map(weekKm))
        const longest = Math.max(...early.flat().map((r) => r.km))
        if (input.longestKm < goal / 2 && longest < input.longestKm + 1) bad(`longest stays at ${longest}`)
        // On few days, a big week can only grow as fast as its longest run allows.
        const room = input.startKm <= 40 && input.startKm / input.days.length < input.longestKm * 0.7
        if (input.days.length > 2 && room && top < input.startKm * 1.1) bad(`biggest week is ${top}`)
      })).toEqual([])
    })
    it('keeps hard running to a fifth of the week, tests aside', () => {
      expect(broken((_, runs, bad) => {
        for (const w of weeks(runs)) {
          const hard = w.reduce((a, r) => a + (r.kind === 'test' || r.kind === 'race' ? 0 : r.hardKm), 0)
          if (hard > weekKm(w) * HARD_SHARE + 1e-6) bad(`week ${w[0].week}: ${hard} of ${weekKm(w)}`)
        }
      })).toEqual([])
    })
    it('never puts big runs on back-to-back days, or two runs on one day', () => {
      expect(broken((_, runs, bad) => {
        if (new Set(runs.map((r) => r.date)).size !== runs.length) bad('two on a day')
        const big = runs.filter(isBig)
        big.slice(1).forEach((r, i) => { if (daysBetween(big[i].date, r.date) < 2) bad(r.date) })
      })).toEqual([])
    })
    it('only uses the chosen days, ends on race day and adds up', () => {
      expect(broken((input, runs, bad) => {
        if (runs.at(-1)?.date !== raceDay(input)) bad('race day')
        for (const r of runs) {
          if (r.kind !== 'race' && !input.days.includes(weekday(r.date))) bad(`day ${r.date}`)
          const steps = r.blocks.flatMap((b) => b.steps)
          const sum = r.blocks.reduce((a, b) => a + b.steps.reduce((x, s) => x + s.km * b.times, 0) - (b.steps.length > 1 ? b.steps[1].km : 0), 0)
          if (Math.abs(sum - r.km) > 1e-5) bad(`${r.date} ${title(r)}: ${sum} is not ${r.km}`)
          if (steps.some((s) => s.km <= 0)) bad(`${r.date} ${title(r)}: empty step`)
        }
      })).toEqual([])
    })
  })
}
