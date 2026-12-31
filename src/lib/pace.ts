import type { Effort, Plan, TimedRun } from '../types'

// The Daniels and Gilbert running formula: a race result gives a fitness score, and the score gives paces.
// Speeds are metres per minute, times are minutes.
const oxygen = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v
const share = (t: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t)
const speedFor = (o: number) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (4.6 + o))) / (2 * 0.000104)

export const fitness = (r: TimedRun): number => oxygen((r.km * 1000) / (r.seconds / 60)) / share(r.seconds / 60)

/** Seconds for a distance at this fitness. */
export function predict(score: number, km: number): number {
  let lo = km * 1.5
  let hi = km * 20
  for (let i = 0; i < 50; i++) {
    const t = (lo + hi) / 2
    if (oxygen((km * 1000) / t) / share(t) > score) lo = t
    else hi = t
  }
  return lo * 60
}

/** Faster and slower ends, in seconds per km. */
export type Range = [number, number]
const at = (score: number, part: number) => 60000 / speedFor(score * part)
export const paces = (score: number): Record<'easy' | 'tempo' | 'interval', Range> => ({
  easy: [at(score, 0.7), at(score, 0.62)],
  tempo: [at(score, 0.88), at(score, 0.86)],
  interval: [at(score, 1), at(score, 0.975)],
})

/** The time a result really points to, when the goal is far ahead of it. Null when the goal is within reach. */
export function outOfReach(basis: TimedRun | null, goalSeconds: number | null, km: number): number | null {
  if (!basis || !goalSeconds) return null
  const guess = predict(fitness(basis), km)
  return guess > goalSeconds * 1.06 ? guess : null
}

const pad = (n: number) => String(n).padStart(2, '0')
/** 6000 is "1:40:00", 1306 is "21:46". */
export function clock(seconds: number): string {
  const s = Math.round(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}
/** "1:40:00" or "26:30". Null when it isn't a time. */
export function parseClock(text: string): number | null {
  if (!/^(\d+:)?\d{1,2}:\d{2}$/.test(text.trim())) return null
  const parts = text.trim().split(':').map(Number)
  if (parts.slice(1).some((p) => p > 59)) return null
  const s = parts.reduce((a, b) => a * 60 + b, 0)
  return s > 0 ? s : null
}
/** Digits typed on a phone's number keyboard become a time: 14000 is "1:40:00". */
export function typeClock(text: string): string {
  const d = text.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6)
  if (d.length < 3) return d
  const [h, m, s] = [d.slice(0, -4), d.slice(-4, -2), d.slice(-2)]
  return h ? `${h}:${m}:${s}` : `${m}:${s}`
}

const FEEL: Record<Effort, string> = {
  easy: 'Easy enough to talk',
  jog: 'Slow jog',
  walk: 'Brisk walk',
  strides: 'Quick and relaxed, not a sprint',
  tempo: 'Comfortably hard',
  interval: 'Hard, like a 5K race',
  goal: 'Goal pace',
  max: 'As fast as you can hold evenly',
}

/** What to run a step at: a pace when there is a result to base it on, otherwise how it should feel. */
export function target(effort: Effort, plan: Pick<Plan, 'basis' | 'goalSeconds' | 'input'>): string {
  if (effort === 'goal' && plan.goalSeconds) {
    const km = plan.input.goalKm
    // A goal far ahead of the results would have someone racing in training.
    return `${clock((outOfReach(plan.basis, plan.goalSeconds, km) ?? plan.goalSeconds) / km)} /km`
  }
  if (plan.basis && (effort === 'easy' || effort === 'tempo' || effort === 'interval')) {
    const [fast, slow] = paces(fitness(plan.basis))[effort]
    return `${clock(fast)}–${clock(slow)} /km`
  }
  return FEEL[effort]
}
