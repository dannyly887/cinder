import type { Block, Effort, PlannedRun } from '../types'
import { recipeKm } from './runs'

// A workout someone builds themselves: warm-up, parts, cool-down.
export interface Part { times: number; metres: number; effort: Effort; jog: number }
export interface Draft { name: string; warm: number; cool: number; parts: Part[] }
const NAMES: Record<Effort, string> = {
  easy: 'Run', jog: 'Jog', walk: 'Walk', strides: 'Stride', tempo: 'Tempo', interval: 'Fast', goal: 'Goal pace', max: 'All out',
}
const HARD: Effort[] = ['tempo', 'interval', 'goal', 'max']
const round = (n: number) => Math.round(n * 1000) / 1000

export function fromDraft(d: Draft): Pick<PlannedRun, 'kind' | 'km' | 'hardKm' | 'blocks' | 'recipe' | 'name'> {
  const once = (name: string, km: number): Block => ({ times: 1, steps: [{ name, km, effort: 'easy' }] })
  const main = d.parts.map((p): Block => ({
    times: p.times,
    steps: [
      { name: NAMES[p.effort], km: p.metres / 1000, effort: p.effort },
      ...(p.times > 1 && p.jog ? [{ name: 'Jog', km: p.jog / 1000, effort: 'jog' as const }] : []),
    ],
  }))
  const work = (p: Part) => recipeKm({ effort: 'tempo', reps: p.times, metres: p.metres })
  const km = d.warm + d.cool + d.parts.reduce((a, p) => a + work(p) + (p.times > 1 ? ((p.times - 1) * p.jog) / 1000 : 0), 0)
  return {
    kind: 'custom',
    name: d.name.trim() || undefined,
    recipe: undefined,
    km: round(km),
    hardKm: round(d.parts.filter((p) => HARD.includes(p.effort)).reduce((a, p) => a + work(p), 0)),
    blocks: [...(d.warm ? [once('Warm up', d.warm)] : []), ...main, ...(d.cool ? [once('Cool down', d.cool)] : [])],
  }
}
/** Opens any planned run for editing. */
export function toDraft(r: PlannedRun): Draft {
  const at = (name: string) => r.blocks.find((b) => b.steps[0].name === name)?.steps[0].km ?? 0
  return {
    name: r.name ?? '',
    warm: at('Warm up'),
    cool: at('Cool down'),
    parts: r.blocks.filter((b) => !['Warm up', 'Cool down'].includes(b.steps[0].name)).map((b) => ({
      times: b.times,
      metres: Math.round(b.steps[0].km * 1000),
      effort: b.steps[0].effort,
      jog: Math.round((b.steps[1]?.km ?? 0) * 1000),
    })),
  }
}
