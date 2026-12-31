import { computed, reactive, ref } from 'vue'
import type { Log, Plan, PlannedRun, PlanInput } from './types'
import { advice, type Advice } from './lib/change'
import { addDays, plural, today as now } from './lib/days'
import type { Match } from './lib/files'
import { buildRuns } from './lib/plan'
import { backedUp } from './backup'
import { saveFile } from './save'
import { merge, readAll, readBackup, write } from './storage'

interface Toast { id: number; text: string; action?: string; run?: () => void }
export const state = reactive({
  plan: null as Plan | null,
  logs: [] as Log[],
  error: '',
  toast: null as Toast | null,
})
export const today = ref(now())
/** A new day while the app is open, or when it comes back. */
const checkDay = () => { if (today.value !== now()) today.value = now() }

async function load() {
  const all = await readAll()
  state.plan = all.plans.filter((p) => !p.deleted).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  state.logs = all.logs
}
export async function init() {
  try { await load() } catch {
    state.error = 'Your browser is blocking storage, so nothing could be saved. Turn off private browsing and reload.'
  }
  // Asks the browser not to clear the data on its own. It may say no, so backups still matter.
  void navigator.storage?.persist?.()
  document.addEventListener('visibilitychange', checkDay)
  setInterval(checkDay, 60000)
}

let timer = 0
export function toast(text: string, action?: string, run?: () => void) {
  clearTimeout(timer)
  state.toast = { id: Date.now(), text, action, run }
  timer = window.setTimeout(clearToast, 7000)
}
export function clearToast() { state.toast = null }
const failed = () => toast('That didn’t save. Your phone may be out of space.')

/** Always later than the version it replaces, even if the clock was set back. */
const stamp = (old?: { updatedAt: number }) => Math.max(Date.now(), (old?.updatedAt ?? 0) + 1)

async function putPlan(p: Plan): Promise<boolean> {
  try { await write('plans', p) } catch { failed(); return false }
  if (p.deleted) { if (state.plan?.id === p.id) state.plan = null } else state.plan = p
  return true
}
/** Changes the plan, with one tap to put it back. */
export async function changePlan(patch: Partial<Plan>, text: string) {
  const old = state.plan
  if (!old) return
  if (!(await putPlan({ ...old, ...patch, updatedAt: stamp(old) }))) return
  toast(text, 'Undo', () => void putPlan({ ...old, updatedAt: stamp(state.plan ?? old) }))
}
export async function makePlan(input: PlanInput, strength: number): Promise<boolean> {
  const old = state.plan
  const made: Plan = {
    id: crypto.randomUUID(), updatedAt: stamp(old ?? undefined), input,
    basis: input.recent, goalSeconds: input.goalSeconds, strength, runs: buildRuns(input), settled: [],
  }
  if (!(await putPlan(made))) return false
  if (old) {
    toast('New plan made.', 'Undo', () => void (async () => {
      if (await putPlan({ ...made, deleted: true, updatedAt: stamp(made) })) await putPlan({ ...old, updatedAt: stamp(made) })
    })())
  }
  return true
}

async function putLog(l: Log): Promise<boolean> {
  try { await write('logs', l) } catch { failed(); return false }
  const i = state.logs.findIndex((x) => x.id === l.id)
  if (i < 0) state.logs.push(l)
  else state.logs[i] = l
  return true
}
export const saveLog = (l: Omit<Log, 'updatedAt'>) => putLog({ ...l, updatedAt: stamp(state.logs.find((x) => x.id === l.id)) })
export async function removeLog(l: Log) {
  if (!(await putLog({ ...l, deleted: true, updatedAt: stamp(l) }))) return
  toast('Run deleted.', 'Undo', () => void putLog({ ...l, updatedAt: stamp(l) + 1 }))
}

/** Saves runs read from files. Undo takes out the new ones and puts back the ones that were filled in. */
export async function addRuns(list: Match[]): Promise<boolean> {
  const undo: Log[] = []
  for (const { file, run, log } of list) {
    const kind = log?.kind ?? run?.kind ?? 'easy'
    const old = log && state.logs.find((l) => l.id === log.id)
    const made: Log = {
      ...(old ?? { id: crypto.randomUUID(), date: file.date, feel: 'right', runId: run?.id ?? null, kind }),
      updatedAt: stamp(old), km: file.km, hr: file.hr, began: file.began,
      // A test counts its fastest 5 km, not the warm-up.
      seconds: kind === 'test' ? old?.seconds ?? file.best5k ?? null : file.seconds,
    }
    if (!(await putLog(made))) return false
    undo.push(old ? { ...old } : { ...made, deleted: true })
  }
  toast(`${plural(list.length, 'run')} added.`, 'Undo', () => void (async () => {
    for (const l of undo) await putLog({ ...l, updatedAt: stamp(state.logs.find((x) => x.id === l.id)) })
  })())
  return true
}

export const logs = computed(() => state.logs.filter((l) => !l.deleted)
  .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt))
export const logFor = (r: PlannedRun) => logs.value.find((l) => l.runId === r.id)
/** Everything that counts toward the longest recent run, including what was said at setup. */
export const history = computed(() => [
  ...logs.value.map((l) => ({ date: l.date, km: l.km })),
  ...(state.plan ? [{ date: addDays(state.plan.input.start, -1), km: state.plan.input.longestKm }] : []),
])
export const suggestions = computed(() => (state.plan ? advice(state.plan, state.logs, today.value) : []))
export function take(a: Advice) {
  const old = a.count && state.logs.find((l) => l.id === a.count?.logId)
  if (a.count && old) {
    const { run } = a.count
    void putLog({ ...old, runId: run.id, kind: run.kind, updatedAt: stamp(old) }).then((ok) => {
      if (ok) toast('Counted as the planned run.', 'Undo', () => void putLog({ ...old, updatedAt: stamp(old) + 1 }))
    })
    return
  }
  const p = state.plan
  if (p) void changePlan({ ...a.apply(), settled: [...p.settled, a.id] }, 'Plan updated.')
}
export function dismiss(a: Advice) {
  const p = state.plan
  if (p) void changePlan({ settled: [...p.settled, a.id] }, 'Left as it was.')
}

export async function exportBackup() {
  const ok = await saveFile(`cinder-${today.value}.json`, 'application/json', JSON.stringify(await readAll()))
  if (ok) backedUp()
}
export async function importBackup(file: File) {
  try {
    await merge(readBackup(await file.text()))
    await load()
    toast('Backup added. Newer copies were kept.')
  } catch (e) { toast(e instanceof Error ? e.message : 'That file couldn’t be read.') }
}
