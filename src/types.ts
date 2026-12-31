/** A local calendar day, "2027-01-04". */
export type Day = string
/** Monday is 0, Sunday is 6. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type Effort = 'easy' | 'jog' | 'walk' | 'strides' | 'tempo' | 'interval' | 'goal' | 'max'
/** `seconds` is set when a step goes by time, and then `km` is only an estimate. */
export interface Step { name: string; km: number; effort: Effort; seconds?: number }
/** Steps done once, or repeated. The last recovery of a repeat is left out. */
export interface Block { times: number; steps: Step[] }

/** A hard session's recipe: `reps` times `metres`, or one stretch when reps is 1. */
export interface Recipe { effort: 'tempo' | 'interval' | 'goal'; reps: number; metres: number }

export type RunKind = 'easy' | 'strides' | 'long' | 'intervals' | 'tempo' | 'goal' | 'test' | 'race' | 'custom' | 'walk'
export interface PlannedRun {
  id: string
  date: Day
  week: number
  kind: RunKind
  km: number
  hardKm: number
  blocks: Block[]
  recipe?: Recipe
  /** For a workout someone built themselves. */
  name?: string
  skipped?: boolean
  /** For run and walk sessions: how far along they are, and how long they take. */
  stage?: number
  minutes?: number
}

export interface TimedRun { km: number; seconds: number; date?: Day }

export interface PlanInput {
  goalKm: number
  goalSeconds: number | null
  raceDate: Day | null
  weeks: number
  start: Day
  startKm: number
  longestKm: number
  days: Weekday[]
  longDay: Weekday
  recent: TimedRun | null
  /** The biggest week and longest run to build up to. Empty means the plan picks. */
  peakKm?: number | null
  peakLongKm?: number | null
  /** Easy weeks at the start, after a race. They count toward `weeks`. */
  recover?: number
  /** For someone new to running: runs with walking breaks, up to 5 km. */
  starter?: boolean
}

export interface Row { id: string; updatedAt: number; deleted?: boolean }
export interface Plan extends Row {
  input: PlanInput
  /** The result the paces come from. Null until there is one, and runs go by effort. */
  basis: TimedRun | null
  goalSeconds: number | null
  /** Lifting days a week. The app picks which ones. */
  strength?: number
  runs: PlannedRun[]
  /** Suggestions already dealt with. */
  settled: string[]
}

export type Feel = 'easy' | 'right' | 'hard'
export interface Log extends Row {
  date: Day
  km: number
  seconds: number | null
  feel: Feel
  /** The planned run this was, if any. */
  runId: string | null
  kind: RunKind
  /** Average heart rate, from a run file. */
  hr?: number
  /** When it started, from a run file. Stops the same run being added twice. */
  began?: string
}
