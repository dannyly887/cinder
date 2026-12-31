import type { Block, PlannedRun, Recipe, RunKind } from '../types'
import { num } from './days'

// What each kind of run is made of. Every planned run is put together here.
export const half = (n: number) => Math.floor(n * 2 + 1e-6) / 2
export const isHard = (r: PlannedRun) => r.hardKm > 0
/** Runs that need an easy day or a rest day on both sides. */
export const isBig = (r: PlannedRun) => isHard(r) || r.kind === 'long' || r.kind === 'race'

type Body = Pick<PlannedRun, 'kind' | 'km' | 'hardKm' | 'blocks' | 'recipe' | 'name'>
const once = (name: string, km: number, effort: Block['steps'][number]['effort']): Block => ({ times: 1, steps: [{ name, km, effort }] })

export const easy = (km: number): Body => ({ kind: 'easy', km, hardKm: 0, blocks: [once('Run', km, 'easy')] })
export const strides = (km: number): Body => ({
  kind: 'strides',
  km,
  hardKm: 0,
  blocks: [once('Run', km - 0.6, 'easy'), { times: 6, steps: [{ name: '20 seconds quick, then walk', km: 0.1, effort: 'strides' }] }],
})
/** A long run, with its last part at goal pace if `goalKm` is given. */
export const long = (km: number, goalKm = 0): Body => ({
  kind: 'long',
  km,
  hardKm: goalKm,
  blocks: goalKm ? [once('Run', km - goalKm, 'easy'), once('Finish', goalKm, 'goal')] : [once('Run', km, 'easy')],
})
export const race = (km: number): Body => ({ kind: 'race', km, hardKm: km, blocks: [once('Race', km, 'goal')] })
export const test = (): Body => ({
  kind: 'test',
  km: 9,
  hardKm: 5,
  blocks: [once('Warm up', 2.5, 'easy'), once('5K test', 5, 'max'), once('Cool down', 1.5, 'easy')],
})

const KIND: Record<Recipe['effort'], RunKind> = { interval: 'intervals', tempo: 'tempo', goal: 'goal' }
export const recipeKm = (r: Recipe) => (r.reps * r.metres) / 1000
export function hard(recipe: Recipe): Body {
  const work = recipeKm(recipe)
  const jog = recipe.effort === 'interval' ? 0.4 : 0.5
  const before = Math.round((2 + work + (recipe.reps - 1) * jog) * 1000) / 1000
  // The cool-down is 1 to 2 km, whatever makes the total a whole number.
  const whole = Number.isInteger(before)
  const total = whole ? before + (before >= 9 ? 1 : 2) : Math.ceil(before + 1)
  const name = recipe.effort === 'tempo' ? 'Tempo' : recipe.effort === 'goal' ? 'Goal pace' : 'Fast'
  const main: Block = recipe.reps === 1
    ? once(name, work, recipe.effort)
    : { times: recipe.reps, steps: [{ name, km: recipe.metres / 1000, effort: recipe.effort }, { name: 'Jog', km: jog, effort: 'jog' }] }
  return {
    kind: KIND[recipe.effort],
    km: total,
    hardKm: work,
    recipe,
    blocks: [once('Warm up', 2, 'easy'), main, once('Cool down', Math.round((total - before) * 1000) / 1000, 'easy')],
  }
}
/** The next smaller version of a session, or null when it is as small as it gets. */
export function smaller(r: Recipe): Recipe | null {
  if (r.reps > 2) return { ...r, reps: r.reps - 1 }
  if (r.reps === 1 && r.metres > 1000) return { ...r, metres: r.metres - 500 }
  return null
}

/** The same run made no longer than `limit`. A hard run loses warm-up and cool-down first, then becomes easy. */
export function fit(run: PlannedRun, limit: number): PlannedRun {
  const km = half(limit)
  if (run.km <= limit + 1e-6 || run.kind === 'race' || run.kind === 'walk') return run
  const first = run.blocks[0]
  const last = run.blocks.at(-1)
  if (run.kind === 'long') return { ...run, ...long(km, run.hardKm <= km / 2 ? run.hardKm : 0) }
  if (run.hardKm && last?.steps[0].name === 'Cool down' && first.steps[0].name === 'Warm up') {
    const spare = first.steps[0].km + last.steps[0].km - 2
    const cut = run.km - km
    if (cut <= spare) {
      const cool = Math.max(1, last.steps[0].km - cut / 2)
      const warm = first.steps[0].km + last.steps[0].km - cut - cool
      const [w, c] = warm < 1 ? [1, cool + warm - 1] : [warm, cool]
      return { ...run, km, blocks: [once('Warm up', w, 'easy'), ...run.blocks.slice(1, -1), once('Cool down', c, 'easy')] }
    }
  }
  return { ...run, recipe: undefined, name: undefined, ...easy(km) }
}

export const metres = (m: number) => (m < 1000 ? `${m} m` : `${num(m / 1000)} km`)
export function title(r: Pick<PlannedRun, 'kind' | 'hardKm' | 'recipe' | 'name'>): string {
  const reps = r.recipe && (r.recipe.reps > 1 ? `${r.recipe.reps} × ${metres(r.recipe.metres)}` : metres(r.recipe.metres))
  switch (r.kind) {
    case 'intervals': return `${reps} intervals`
    case 'tempo': return `${reps} tempo`
    case 'goal': return `${reps} at goal pace`
    case 'long': return r.hardKm ? `Long run, last ${num(r.hardKm)} km at goal pace` : 'Long run'
    case 'strides': return 'Easy with strides'
    case 'test': return '5K test'
    case 'race': return r.name || 'Race'
    case 'walk': return r.name || 'Run and walk'
    case 'custom': return r.name || 'Your workout'
    default: return 'Easy run'
  }
}
const KINDS: Record<RunKind, string> = {
  easy: 'Easy run', strides: 'Easy with strides', long: 'Long run',
  intervals: 'Intervals', tempo: 'Tempo', goal: 'Goal pace', test: '5K test', race: 'Race', custom: 'Your workout', walk: 'Run and walk',
}
/** Run and walk sessions go by time. The rest go by distance. */
export const sizeText = (r: Pick<PlannedRun, 'km' | 'minutes'>) => (r.minutes ? `${r.minutes} min` : `${num(r.km)} km`)
/** For a run whose plan has since been replaced. */
export const kindName = (kind: RunKind) => KINDS[kind]
/** For the middle of a sentence: "easy run", but still "5K test". */
export const inText = (r: Parameters<typeof title>[0]) => title(r).replace(/^[A-Z]/, (c) => c.toLowerCase())
export function why(r: PlannedRun): string {
  switch (r.kind) {
    case 'intervals': return 'Short, hard repeats raise your top speed, so race pace feels easier.'
    case 'tempo': return 'Steady, comfortably hard running raises the pace you can hold for about an hour.'
    case 'goal': return 'Practice at the pace you want on race day.'
    case 'long': return r.hardKm
      ? 'Builds endurance, then practises race pace on tired legs.'
      : `Builds the endurance to cover the race distance.${r.km >= 18 ? ' Take water and 30 to 60 g of carbs an hour.' : ''}`
    case 'strides': return 'An easy day with a few quick bursts to keep your legs sharp.'
    case 'test': return 'Shows where your fitness is now, and sets your paces.'
    case 'race': return 'The one you trained for.'
    case 'custom': return 'A workout you built.'
    case 'walk': return r.blocks[1]?.times > 1
      ? 'Walking breaks let your legs get used to running. Run slowly enough to talk.'
      : 'No planned breaks this time. Go slowly, and walk whenever you need to.'
    default: return 'Adds distance without adding much strain. Slower is fine.'
  }
}
