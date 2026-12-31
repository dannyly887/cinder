import { describe, expect, it } from 'vitest'
import type { Log, Plan, PlanInput, PlannedRun } from '../src/types'
import { addDays } from '../src/lib/days'
import { advice, clash, easeOff, move, tooLong } from '../src/lib/change'
import { buildRuns } from '../src/lib/plan'
import { title } from '../src/lib/runs'

const input: PlanInput = {
  goalKm: 21.0975, goalSeconds: 6000, raceDate: null, weeks: 12, start: '2027-01-04',
  startKm: 40, longestKm: 12, days: [0, 1, 3, 4, 6], longDay: 6, recent: null,
}
const runs = buildRuns(input)
const plan: Plan = { id: 'p', updatedAt: 1, input, basis: null, goalSeconds: 6000, runs, settled: [] }
const on = (list: PlannedRun[], date: string) => list.find((r) => r.date === date) as PlannedRun
const log = (r: PlannedRun, more: Partial<Log> = {}): Log =>
  ({ id: `l${r.date}`, updatedAt: 1, date: r.date, km: r.km, seconds: null, feel: 'right', runId: r.id, kind: r.kind, ...more })
const upTo = (date: string) => runs.filter((r) => r.date < date)

describe('moving', () => {
  it('moves to a free day and swaps with a busy one', () => {
    const tue = on(runs, '2027-01-12')
    expect(on(move(runs, tue.id, '2027-01-13'), '2027-01-13').id).toBe(tue.id)
    const swapped = move(runs, tue.id, '2027-01-14')
    expect(on(swapped, '2027-01-14').id).toBe(tue.id)
    expect(on(swapped, '2027-01-12').id).toBe(on(runs, '2027-01-14').id)
  })
  it('keeps the week right when a run changes weeks', () => {
    const sun = on(runs, '2027-01-17')
    expect(on(move(runs, sun.id, '2027-01-20'), '2027-01-20').week).toBe(3)
  })
  it('warns about back-to-back big runs, only when the move causes them', () => {
    const tue = on(runs, '2027-01-12')
    expect(clash(runs, move(runs, tue.id, '2027-01-14'))).toBeTruthy()
    expect(clash(runs, move(runs, tue.id, '2027-01-13'))).toBeNull()
  })
})

it('spots a long run moved too early', () => {
  const start = [{ date: '2027-01-03', km: 12 }]
  const sun = on(runs, '2027-01-24')
  expect(tooLong(runs, sun.id, start, '2027-01-04')).toBeNull()
  expect(tooLong(move(runs, sun.id, '2027-01-13'), sun.id, start, '2027-01-04')).toBe(14)
})

describe('easing off', () => {
  const done = upTo('2027-02-01').map((r) => ({ date: r.date, km: r.km }))
  it('makes hard runs easy and shorter, and leaves later weeks alone', () => {
    const out = easeOff(runs, done, '2027-02-01', 7, 'easy')
    expect(title(on(out, '2027-02-02'))).toBe('Easy run')
    expect(on(out, '2027-02-02').km).toBe(7)
    expect(on(out, '2027-02-09')).toEqual(on(runs, '2027-02-09'))
  })
  it('comes back gently after two weeks off', () => {
    const out = easeOff(runs, done, '2027-02-01', 14, 'rest')
    expect(on(out, '2027-02-02').skipped).toBe(true)
    expect(title(on(out, '2027-02-16'))).toBe('Easy run')
    // Longest real run in the 30 days before was 15 km.
    expect(on(out, '2027-02-21').km).toBeLessThanOrEqual(16.5)
    expect(out.at(-1)?.kind).toBe('race')
  })
})

describe('advice', () => {
  const kinds = (p: Plan, logs: Log[], day: string) => advice(p, logs, day).map((a) => a.id.split('-')[0])
  it('says nothing when all is well', () => {
    expect(advice(plan, [], '2027-01-04')).toEqual([])
    expect(advice(plan, upTo('2027-01-08').map((r) => log(r)), '2027-01-08')).toEqual([])
  })
  it('offers to drop one missed run', () => {
    const [a] = advice(plan, [], '2027-01-05')
    expect(a.action).toBe('Drop it')
    expect(on(a.apply().runs ?? [], '2027-01-04').skipped).toBe(true)
  })
  it('offers a rebuild after a missed week, from what was really run', () => {
    const logs = upTo('2027-01-25').map((r) => log(r))
    const [a] = advice(plan, logs, '2027-02-02')
    expect(a.action).toBe('Rebuild')
    const next = a.apply().runs ?? []
    expect(on(next, '2027-01-26').skipped).toBe(true)
    expect(title(on(next, '2027-02-02'))).toBe('Easy run')
    expect(on(next, '2027-02-07').km).toBeLessThanOrEqual(16.5)
  })
  it('turns a 5K test into paces, then questions a goal that is too fast', () => {
    const logs = upTo('2027-01-10').map((r) => log(r, r.kind === 'test' ? { seconds: 1440 } : {}))
    const [a] = advice(plan, logs, '2027-01-09')
    expect(a.text).toContain('24:00 5K predicts 1:50:25')
    const after = { ...plan, ...a.apply() }
    expect(after.basis?.seconds).toBe(1440)
    const [g] = advice(after, logs, '2027-01-09')
    expect(g.apply().goalSeconds).toBe(6660)
    expect(kinds({ ...plan, basis: { km: 5, seconds: 1320 } }, [log(on(runs, '2027-01-08'), { seconds: 1320 })], '2027-01-04')).toEqual([])
  })
  it('slows paces after two hard-feeling hard runs, once', () => {
    const logs = upTo('2027-01-16').map((r) => log(r, r.recipe ? { feel: 'hard' } : {}))
    const fast = { ...plan, basis: { km: 5, seconds: 1300 } }
    const [a] = advice(fast, logs, '2027-01-16')
    expect(a.apply().basis?.seconds).toBe(1326)
    expect(advice({ ...fast, settled: [a.id] }, logs, '2027-01-16')).toEqual([])
  })
  it('suggests a test, not faster paces, after three easy-feeling hard runs', () => {
    const logs = upTo('2027-01-20').map((r) => log(r, r.recipe ? { feel: 'easy' } : {}))
    const [a] = advice({ ...plan, basis: { km: 5, seconds: 1300 } }, logs, '2027-01-20')
    expect(a.action).toBe('Add the test')
    expect(a.apply().runs?.find((r) => r.date === '2027-01-22')?.kind).toBe('test')
  })
  it('leaves the taper alone', () => {
    const logs = upTo(addDays('2027-03-28', -10)).map((r) => log(r, r.recipe ? { feel: 'easy' } : {}))
    expect(kinds({ ...plan, basis: { km: 5, seconds: 1300 } }, logs, '2027-03-18')).toEqual([])
  })
})

describe('a logged 5K test', () => {
  const done = log(on(runs, '2027-01-08'), { kind: 'test', seconds: 1375 })
  it('offers new paces before anything about missed runs', () =>
    expect(advice(plan, [done], '2027-01-09')[0].id).toBe('paces-l2027-01-08-1375'))
  it('stays quiet once a newer result sets the paces', () => {
    const newer = { ...plan, basis: { km: 10, seconds: 2800, date: '2027-01-20' } }
    expect(advice(newer, [done], '2027-01-21').some((x) => x.id.startsWith('paces'))).toBe(false)
  })
})
