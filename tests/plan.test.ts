import { describe, expect, it } from 'vitest'
import type { PlanInput, PlannedRun, Weekday } from '../src/types'
import { weekday } from '../src/lib/days'
import { buildRuns, hardDays, problems, weekKm } from '../src/lib/plan'
import { title } from '../src/lib/runs'

const agreed: PlanInput = {
  goalKm: 21.0975, goalSeconds: 6000, raceDate: null, weeks: 12, start: '2027-01-04',
  startKm: 40, longestKm: 12, days: [0, 1, 3, 4, 6], longDay: 6, recent: null,
}
const weeks = (runs: PlannedRun[]) => [...new Set(runs.map((r) => r.week))].map((w) => runs.filter((r) => r.week === w))

describe('the agreed 12-week half marathon plan', () => {
  const runs = buildRuns(agreed)
  it('matches the agreed distances, day by day', () => {
    expect(weeks(runs).map((w) => w.map((r) => Math.round(r.km * 10) / 10))).toEqual([
      [6, 7, 5, 9, 13], [6, 10, 5, 7, 14], [6, 10, 6, 8, 15], [5, 8, 4, 7, 12],
      [7, 10, 6, 8, 16], [7, 10, 6.5, 9, 17.5], [8, 10, 7, 9, 19], [5, 7, 5, 9, 14],
      [8, 10, 8, 8, 20], [8, 9, 7, 8, 20], [5, 8, 5, 6, 12], [5, 6, 5, 4, 21.1],
    ])
    expect(weeks(runs).slice(0, 11).map(weekKm)).toEqual([40, 42, 45, 36, 47, 50, 53, 40, 54, 52, 36])
  })
  it('matches the agreed sessions', () => {
    const on = (d: Weekday) => runs.filter((r) => weekday(r.date) === d).map(title)
    expect(on(1)).toEqual([
      'Easy with strides', '6 × 800 m intervals', '5 × 1 km intervals', '6 × 400 m intervals', '5 × 1 km intervals', '4 × 1.2 km intervals',
      '5 × 1 km intervals', 'Easy with strides', '3 × 2 km tempo', '4 × 1 km intervals', '4 km at goal pace', '2 km at goal pace',
    ])
    expect(on(4)).toEqual([
      '5K test', '3 km tempo', '4 km tempo', '3 km at goal pace', '2 × 2 km tempo', '5 km tempo',
      '5 km at goal pace', '5K test', 'Easy run', 'Easy run', '4 × 400 m intervals', 'Easy run',
    ])
    expect(on(6).slice(8, 10)).toEqual(['Long run, last 4 km at goal pace', 'Long run, last 6 km at goal pace'])
    expect(runs.at(-1)).toMatchObject({ date: '2027-03-28', kind: 'race' })
  })
  it('has nothing to warn about', () => expect(problems(agreed, runs)).toEqual([]))
})

it('says so when the race is too big a jump', () => {
  const small = { ...agreed, startKm: 8, longestKm: 3, weeks: 8, days: [1, 3, 6] as Weekday[] }
  expect(problems(small, buildRuns(small)).join()).toContain('big jump')
})
it('spreads hard days out', () => {
  expect(hardDays([0, 1, 3, 4, 6], 6)).toEqual([1, 4])
  expect(hardDays([5, 6], 6)).toEqual([])
})
