import { describe, expect, it } from 'vitest'
import type { Log, Plan, PlanInput, PlannedRun, Weekday } from '../src/types'
import { backupDue } from '../src/backup'
import { calendarRuns, toCalendar } from '../src/lib/calendar'
import { advice, easeOff } from '../src/lib/change'
import { addDays, daysBetween } from '../src/lib/days'
import { buildRuns, problems } from '../src/lib/plan'
import { sizeText, title } from '../src/lib/runs'
import { runWalk, sessionDays, STARTER_WEEKS } from '../src/lib/starter'

const input: PlanInput = {
  starter: true, goalKm: 5, goalSeconds: null, raceDate: null, weeks: 10, start: '2027-01-04',
  startKm: 5, longestKm: 3, days: [1, 3, 6], longDay: 6, recent: null,
}
const runs = buildRuns(input)
const plan: Plan = { id: 'p', updatedAt: 1798000000000, input, basis: null, goalSeconds: null, runs, settled: [] }
const log = (r: PlannedRun, more: Partial<Log> = {}): Log =>
  ({ id: `l${r.date}`, updatedAt: 1, date: r.date, km: r.km, seconds: null, feel: 'right', runId: r.id, kind: r.kind, ...more })
const stages = (list: PlannedRun[]) => list.filter((r) => r.kind === 'walk' && !r.skipped).map((r) => r.stage ?? -1)

describe('the run and walk plan', () => {
  it('starts gently, never skips a step, and ends with 5 km', () => {
    expect(title(runs[0])).toBe('8 × run 1 min, walk 2 min')
    expect(sizeText(runs[0])).toBe('32 min')
    for (const weeks of [10, 12, 16, 20]) {
      const s = stages(buildRuns({ ...input, weeks }))
      expect([s[0], s.at(-1)]).toEqual([0, STARTER_WEEKS - 1])
      s.slice(1).forEach((x, i) => { expect(x - s[i]).toBeGreaterThanOrEqual(0); expect(x - s[i]).toBeLessThanOrEqual(1) })
    }
    expect(runs.at(-1)).toMatchObject({ km: 5, date: '2027-03-14' })
    expect(problems(input, runs)).toEqual([])
  })
  it('always leaves a day off between runs, whatever days are picked', () => {
    for (let mask = 1; mask < 128; mask++) {
      const days = ([0, 1, 2, 3, 4, 5, 6] as Weekday[]).filter((d) => mask & (1 << d))
      const picked = sessionDays(days)
      const list = buildRuns({ ...input, days, longDay: picked.at(-1) ?? 6 })
      list.slice(1).forEach((r, i) => expect(daysBetween(list[i].date, r.date)).toBeGreaterThan(1))
    }
    expect(sessionDays([0, 1, 2, 3, 4, 5, 6])).toHaveLength(3)
    expect(sessionDays([5, 6])).toHaveLength(1)
  })
  it('adds up, in time', () => {
    for (let n = 0; n < STARTER_WEEKS; n++) {
      const r = runWalk(n)
      const s = r.blocks.reduce((a, b) => a + b.steps.reduce((x, y) => x + (y.seconds ?? 0) * b.times, 0) - (b.steps[1]?.seconds ?? 0), 0)
      expect(Math.round(s / 60)).toBe(r.minutes)
    }
  })
  it('goes back a little after easing off, then climbs one step a week', () => {
    const from = '2027-02-08'
    const eased = easeOff(runs, [], from, 7, 'easy')
    expect(eased.filter((r) => r.date >= from && r.date < addDays(from, 7)).map((r) => r.stage)).toEqual([3, 3, 3])
    const rest = easeOff(runs, [], from, 14, 'rest')
    for (const list of [eased, rest]) {
      const s = stages(list)
      s.slice(1).forEach((x, i) => expect(x - s[i]).toBeLessThanOrEqual(1))
      expect(list.every((r) => r.kind !== 'easy')).toBe(true)
    }
  })
  it('rebuilds from the last run done', () => {
    const [a] = advice(plan, runs.filter((r) => r.week <= 2).map((r) => log(r)), '2027-02-10')
    expect(a.action).toBe('Rebuild')
    expect(stages((a.apply().runs ?? []).filter((r) => r.date >= '2027-02-10'))[0]).toBe(1)
  })
})

describe('a run logged as extra', () => {
  const extra = log(runs[0], { runId: null, kind: 'easy' })
  it('asks if it was the planned one', () => {
    const [a] = advice(plan, [extra], '2027-01-06')
    expect(a.count).toMatchObject({ logId: extra.id, run: { id: runs[0].id } })
    expect(advice({ ...plan, settled: [a.id] }, [extra], '2027-01-06')[0].action).toBe('Drop it')
  })
})

describe('the calendar file', () => {
  const list = calendarRuns(plan, '2027-01-07', () => false)
  const text = toCalendar(plan, list, { time: '06:30', remind: 30 }, new Date('2027-01-05T12:00:00Z'))
  it('has every run still to come, at the chosen time', () => {
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(runs.length - 1)
    expect(text).toContain('DTSTART:20270107T063000\r\nDURATION:PT35M')
    expect(text).toContain('SUMMARY:8 × run 1 min\\, walk 2 min\\, 32 min')
    expect(text.match(/TRIGGER:-PT30M/g)).toHaveLength(list.length)
    expect(text).toContain('DTSTAMP:20270105T120000Z')
  })
  it('keeps lines within 75 bytes and only breaks lines the standard way', () => {
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    for (const l of text.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
  it('leaves out skipped runs and reminders nobody wants', () => {
    const skipped = { ...plan, runs: runs.map((r, i) => ({ ...r, skipped: i === 0 })) }
    expect(calendarRuns(skipped, '2027-01-01', () => false)).toHaveLength(runs.length - 1)
    expect(toCalendar(plan, list, { time: '06:30', remind: 0 })).not.toContain('VALARM')
  })
})

it('asks for a backup after five new runs, but not too often', () => {
  const day = 86400000
  const now = 100 * day
  const logs = Array.from({ length: 5 }, () => ({ updatedAt: now - day }))
  expect(backupDue(logs, { saved: 0, quiet: 0 }, now)).toBe(true)
  expect(backupDue(logs.slice(1), { saved: 0, quiet: 0 }, now)).toBe(false)
  expect(backupDue(logs, { saved: now - 10 * day, quiet: 0 }, now)).toBe(false)
  expect(backupDue(logs, { saved: 0, quiet: now + day }, now)).toBe(false)
})
