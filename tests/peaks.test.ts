import { describe, expect, it } from 'vitest'
import type { Log, Plan, PlanInput, PlannedRun, Weekday } from '../src/types'
import { advice } from '../src/lib/change'
import { target } from '../src/lib/pace'
import { buildRuns, shortOfPeak, weekKm } from '../src/lib/plan'
import { afterRace, runningNow } from '../src/lib/recent'
import { isHard } from '../src/lib/runs'

const base: PlanInput = {
  goalKm: 21.0975, goalSeconds: 6000, raceDate: null, weeks: 12, start: '2027-01-04',
  startKm: 40, longestKm: 12, days: [0, 1, 3, 4, 6], longDay: 6, recent: null,
}
const week = (runs: PlannedRun[], n: number) => runs.filter((r) => r.week === n)
const totals = (runs: PlannedRun[], n = 11) => Array.from({ length: n }, (_, i) => weekKm(week(runs, i + 1)))
const longest = (runs: PlannedRun[]) => Math.max(...runs.filter((r) => r.kind !== 'race').map((r) => r.km))
const log = (date: string, km: number, more: Partial<Log> = {}): Log =>
  ({ id: date + km, updatedAt: 1, date, km, seconds: null, feel: 'right', runId: null, kind: 'easy', ...more })
const planOf = (more: Partial<Plan> = {}): Plan =>
  ({ id: 'p', updatedAt: 1, input: base, basis: null, goalSeconds: 6000, runs: buildRuns(base), settled: [], ...more })

describe('choosing a peak', () => {
  it('builds to the chosen week and long run', () => {
    const input = { ...base, peakKm: 65, peakLongKm: 24 }
    const runs = buildRuns(input)
    expect(Math.max(...totals(runs))).toBeGreaterThanOrEqual(65 * 0.95)
    expect(Math.max(...totals(runs))).toBeLessThanOrEqual(65)
    expect(longest(runs)).toBeGreaterThanOrEqual(23)
    expect(longest(runs)).toBeLessThanOrEqual(24)
    expect(shortOfPeak(input, runs)).toEqual([])
  })
  it('holds back when the peak is below what they run now', () => {
    const runs = buildRuns({ ...base, peakKm: 30, peakLongKm: 10 })
    expect(Math.max(...totals(runs))).toBeLessThanOrEqual(30.5)
    expect(longest(runs)).toBeLessThanOrEqual(10)
  })
  it('never grows a week by more than about 10%, and says what it can’t reach', () => {
    const input = { ...base, peakKm: 150, peakLongKm: 40 }
    const runs = buildRuns(input)
    const t = totals(runs)
    let big = t[0]
    for (const km of t.slice(1)) { expect(km).toBeLessThanOrEqual(big * 1.1 + 1.5); big = Math.max(big, km) }
    expect(shortOfPeak(input, runs)).toHaveLength(2)
  })
})

describe('after a race', () => {
  const race = log('2027-01-03', 42.4, { kind: 'race', seconds: 14400 })
  it('knows how many easy weeks are left', () => {
    expect(afterRace([race], null, '2027-01-03', '2027-01-04')?.weeks).toBe(3)
    expect(afterRace([race], null, '2027-01-14', '2027-01-18')?.weeks).toBe(1)
    expect(afterRace([race], null, '2027-02-01', '2027-02-01')).toBeNull()
    expect(afterRace([log('2027-01-03', 5, { kind: 'race' })], null, '2027-01-03', '2027-01-04')).toBeNull()
  })
  it('counts a planned race that wasn’t logged', () =>
    expect(afterRace([], planOf(), '2027-03-28', '2027-03-29')?.weeks).toBe(2))
  it('starts with rest, then short easy weeks', () => {
    const runs = buildRuns({ ...base, weeks: 15, recover: 3 })
    const t = totals(runs, 4)
    expect(week(runs, 1).every((r) => r.date >= '2027-01-07')).toBe(true)
    expect([1, 2, 3].flatMap((n) => week(runs, n)).some(isHard)).toBe(false)
    expect(t[0]).toBeLessThan(t[1])
    expect(t[1]).toBeLessThan(t[2])
    expect(t[2]).toBeLessThan(t[3])
    expect(runs.at(-1)?.week).toBe(15)
  })
  it('leaves the race out of the longest training run', () =>
    expect(runningNow([race, ...['2026-12-10', '2026-12-14', '2026-12-20', '2026-12-27'].map((d) => log(d, 14))], '2027-01-03')?.longestKm).toBe(14))
})

describe('a goal far ahead of the results', () => {
  const slow = planOf({ basis: { km: 5, seconds: 1800 } })
  it('trains at the likely pace and offers a safer goal', () => {
    expect(target('goal', slow)).toBe('6:33 /km')
    expect(target('goal', planOf({ basis: { km: 5, seconds: 1320 } }))).toBe('4:44 /km')
    const [a] = advice(slow, [], '2027-01-04')
    expect(a.text).toContain('30:00 5K')
    expect(a.apply().goalSeconds).toBe(8340)
    expect(advice({ ...slow, ...a.apply() }, [], '2027-01-04')).toEqual([])
  })
})

describe('signs of doing too much', () => {
  const plan = planOf()
  const first = week(plan.runs, 1)
  it('notices easy runs that feel hard', () => {
    const logs = first.slice(0, 3).map((r) => log(r.date, r.km, { runId: r.id, kind: 'easy', feel: 'hard' }))
    const [a] = advice(plan, logs, '2027-01-07')
    expect(a.id).toContain('tired')
    expect(a.apply().runs?.find((r) => r.date === '2027-01-12')?.kind).toBe('easy')
    expect(advice(plan, [logs[0]], '2027-01-04')).toEqual([])
  })
  it('notices far more distance than planned, until the Tuesday after', () => {
    const logs = first.map((r) => log(r.date, r.km * 2, { runId: r.id, kind: r.kind }))
    const ids = (day: string) => advice(plan, logs, day).map((a) => a.id)
    expect(ids('2027-01-10')).toContain('much-2027-01-04')
    expect(ids('2027-01-11')).toContain('much-2027-01-04')
    expect(ids('2027-01-13')).not.toContain('much-2027-01-04')
    expect(advice(plan, first.map((r) => log(r.date, r.km + 1, { runId: r.id, kind: r.kind })), '2027-01-10')).toEqual([])
  })
})
it('builds a beginner up', () => {
  const runs = buildRuns({ ...base, goalSeconds: null, startKm: 10, longestKm: 4, days: [1, 3, 6] as Weekday[] })
  expect(week(runs, 1)).toHaveLength(3)
  expect(totals(runs)[0]).toBeGreaterThanOrEqual(9.5)
  expect(longest(runs)).toBeGreaterThanOrEqual(8)
})
