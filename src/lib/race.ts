import { clock } from './pace'
import { num } from './days'

export interface Split { km: number; at: number; pace: number }
/** Times to pass each km. The first tenth is 2% easier, because starting too fast costs more later. */
export function splits(km: number, seconds: number): Split[] {
  const slowKm = Math.max(1, Math.round(km / 10))
  const even = seconds / (km + slowKm * 0.02)
  const paceAt = (n: number) => (n <= slowKm ? even * 1.02 : even)
  const out: Split[] = []
  let at = 0
  for (let n = 1; n <= Math.floor(km); n++) {
    at += paceAt(n)
    out.push({ km: n, at, pace: paceAt(n) })
  }
  if (km - Math.floor(km) > 0.01) out.push({ km, at: seconds, pace: even })
  return out
}

/** What to eat and drink, by how long the race takes. Gels are counted as 25 g of carbs. */
export function fuel(km: number, seconds: number): { text: string; gels: string[] } {
  if (seconds < 75 * 60) return { text: 'You don’t need to eat during a race this short. Drink if you’re thirsty.', gels: [] }
  const long = seconds > 150 * 60
  const every = (long ? 25 : 35) * 60
  const list = splits(km, seconds)
  const gels: string[] = []
  for (let t = every; t < seconds - 15 * 60; t += every) {
    const next = list.find((s) => s.at >= t)
    gels.push(`${clock(t).replace(/:00$/, '').replace(/^(\d+)$/, '$1 min')}, about km ${num(next?.km ?? km)}`)
  }
  return {
    text: long
      ? 'Aim for about 60 g of carbs an hour, which is a gel every 25 minutes, with water.'
      : 'Aim for about 40 g of carbs an hour, which is a gel every 35 minutes, with water.',
    gels,
  }
}
