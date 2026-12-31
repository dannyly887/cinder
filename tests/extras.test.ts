import { describe, expect, it } from 'vitest'
import type { Log, PlanInput, Weekday } from '../src/types'
import { fromDraft, toDraft } from '../src/lib/build'
import { addDays, daysBetween } from '../src/lib/days'
import { buildRuns, problems, weekKm } from '../src/lib/plan'
import { fuel, splits } from '../src/lib/race'
import { easyTrend, latestResult, runningNow } from '../src/lib/recent'
import { isBig, isHard, title } from '../src/lib/runs'
import { strengthDays } from '../src/lib/strength'

const base: PlanInput = {
  goalKm: 21.0975, goalSeconds: 6000, raceDate: null, weeks: 12, start: '2027-01-04',
  startKm: 40, longestKm: 12, days: [0, 1, 3, 4, 6], longDay: 6, recent: null,
}
const runs = buildRuns(base)
const log = (date: string, km: number, more: Partial<Log> = {}): Log =>
  ({ id: date + km, updatedAt: 1, date, km, seconds: null, feel: 'right', runId: null, kind: 'easy', ...more })

describe('marathon', () => {
  const input: PlanInput = { ...base, goalKm: 42.195, weeks: 16, startKm: 50, longestKm: 18 }
  const plan = buildRuns(input)
  it('reaches a long enough run three to four weeks out, then eases off', () => {
    const race = plan.at(-1)
    const longest = plan.filter((r) => r.kind === 'long').reduce((a, b) => (b.km >= a.km ? b : a))
    expect(longest.km).toBeGreaterThanOrEqual(28)
    expect(daysBetween(longest.date, race?.date ?? '')).toBeGreaterThanOrEqual(20)
    expect(problems(input, plan)).toEqual([])
    const total = (w: number) => weekKm(plan.filter((r) => r.week === w))
    expect(total(15)).toBeLessThan(total(14))
    expect(total(14)).toBeLessThan(total(13))
  })
  it('warns someone who can’t get there safely', () => {
    const small = { ...input, startKm: 20, longestKm: 6, weeks: 12, days: [1, 3, 6] as Weekday[] }
    expect(problems(small, buildRuns(small)).join()).toContain('big jump')
  })
})

describe('strength days', () => {
  it.each([1, 2, 3])('fits %i a week without tiring the big runs', (strength) => {
    for (let w = 0; w < 12; w++) {
      const start = addDays(base.start, w * 7)
      const days = strengthDays({ runs, strength }, start)
      expect(days.length).toBeLessThanOrEqual(w >= 11 ? 0 : w === 10 ? 1 : strength)
      if (w < 10) expect(days.length).toBeGreaterThanOrEqual(Math.min(2, strength))
      for (const d of days) {
        expect(runs.find((r) => r.date === d)?.kind).not.toBe('long')
        const next = runs.find((r) => r.date === addDays(d, 1))
        expect(next && isBig(next)).toBeFalsy()
      }
    }
  })
  it('starts with hard run days', () => {
    const [day] = strengthDays({ runs, strength: 1 }, addDays(base.start, 7))
    expect(isHard(runs.find((r) => r.date === day) ?? runs[0])).toBe(true)
  })
})

describe('race day', () => {
  it('adds splits up to the goal time', () => {
    const s = splits(21.0975, 6000)
    expect(s).toHaveLength(22)
    expect(s.at(-1)?.at).toBe(6000)
    expect(s[0].pace).toBeGreaterThan(s[5].pace)
    expect(s[20].at + 0.0975 * s[20].pace).toBeCloseTo(6000, 0)
    expect(splits(5, 1380).at(-1)?.at).toBeCloseTo(1380, 5)
  })
  it('plans gels by time', () => {
    expect(fuel(5, 1380).gels).toEqual([])
    expect(fuel(21.0975, 6000).gels).toEqual(['35 min, about km 8', '1:10, about km 15'])
    expect(fuel(42.195, 14400).gels.length).toBe(8)
  })
})

describe('starting from real running', () => {
  const today = '2027-03-29'
  const month = [2, 4, 6, 9, 11, 13, 16, 18, 20, 23, 25, 27].map((n, i) => log(addDays(today, -n), i % 3 === 2 ? 18 : 10))
  it('uses the last four weeks', () => {
    expect(runningNow([...month, log(addDays(today, -40), 30)], today)).toMatchObject({ startKm: 38, longestKm: 18 })
  })
  it('needs two weeks to go on', () => expect(runningNow(month.slice(0, 4), today)).toBeNull())
  it('takes the newest race or test', () => {
    const race = log('2027-03-28', 21.3, { kind: 'race', seconds: 6100 })
    expect(latestResult([log('2027-02-26', 9, { kind: 'test', seconds: 1360 }), race], null, today)).toMatchObject({ km: 21.0975, seconds: 6100 })
    expect(latestResult([], null, today)).toBeNull()
  })
  it('compares easy pace with the month before, by distance', () => {
    const easy = [[50, 370], [40, 370], [20, 360], [5, 350]].map(([n, p]) => log(addDays(today, -n), 10, { seconds: p * 10 }))
    expect(easyTrend([...easy, log(today, 10, { kind: 'intervals', seconds: 2500 })], today)).toMatchObject({ now: 355, before: 370 })
    expect(easyTrend(easy.slice(0, 2), today)).toBeNull()
  })
})

describe('building a workout', () => {
  it('adds up distance and hard running', () => {
    const w = fromDraft({ name: ' Hills ', warm: 2, cool: 1.5, parts: [{ times: 8, metres: 200, effort: 'interval', jog: 200 }, { times: 1, metres: 2000, effort: 'tempo', jog: 0 }] })
    expect(w).toMatchObject({ km: 8.5, hardKm: 3.6, name: 'Hills' })
    expect(title(w)).toBe('Hills')
  })
  it('opens planned runs and gives back the same distance', () => {
    for (const r of runs.filter((x) => x.kind !== 'race')) expect(fromDraft(toDraft(r)).km).toBeCloseTo(r.km, 5)
  })
})
