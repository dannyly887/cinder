import { reactive } from 'vue'
import { openDB, type IDBPDatabase } from 'idb'
import { discover, exchange, listTools, register, renew, revoke, secret, SignedOut, signInUrl } from './lib/coros'
import type { Access, Pending, Tool } from './lib/coros'
import { toast } from './store'

// The COROS sign-in. It lives apart from the plan and runs, so a backup never includes it.
// It's encrypted with a key that the browser won't hand out, not even to this app.
export const coros = reactive({ on: false, busy: false, needsSignIn: false })

/** The only things Cinder looks at. COROS's permission covers far more, health data included. */
const USED = [
  'querySportRecords', 'queryActivitySummary', 'queryTrainingSchedule',
  'queryScheduledWorkoutDetails', 'createScheduledWorkout', 'updateScheduledWorkout',
]

let opening: Promise<IDBPDatabase> | null = null
const db = () => (opening ??= openDB('cinder-coros', 1, { upgrade(d) { d.createObjectStore('kv') } }))
async function key(): Promise<CryptoKey> {
  const had = await (await db()).get('kv', 'key') as CryptoKey | undefined
  if (had) return had
  const made = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  await (await db()).put('kv', made, 'key')
  return made
}
async function put(name: 'pending' | 'access', value: Pending | Access) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(value)))
  await (await db()).put('kv', { iv, data }, name)
}
async function take<T>(name: 'pending' | 'access'): Promise<T | null> {
  const box = await (await db()).get('kv', name) as { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer } | undefined
  if (!box) return null
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, await key(), box.data)
  return JSON.parse(new TextDecoder().decode(open)) as T
}
const drop = async (name: 'pending' | 'access' | 'tools') => { await (await db()).delete('kv', name) }

/** COROS wants one renewal at a time, so other tabs wait and then use the new one. */
const alone = <T>(job: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('coros', job) as Promise<T> : job())
async function access(): Promise<Access> {
  return alone(async () => {
    const a = await take<Access>('access')
    if (!a) throw new SignedOut('Not signed in')
    if (a.until - Date.now() > 864e5) return a
    const fresh = await renew(a)
    await put('access', fresh)
    return fresh
  })
}
/** Runs a COROS request. If COROS has ended the sign-in, says so once and shows the button again. */
async function ask<T>(job: (a: Access) => Promise<T>): Promise<T | null> {
  try { return await job(await access()) } catch (e) {
    if (e instanceof SignedOut) {
      await drop('access')
      coros.on = false
      coros.needsSignIn = true
      toast('COROS signed you out. Connect it again in Settings.')
    } else toast('COROS couldn’t be reached. Try again in a minute.')
    return null
  }
}

/** Saves the shape of the requests Cinder uses. These are COROS's public definitions, not anyone's data. */
async function learn() {
  const tools = await ask(listTools)
  if (tools) await (await db()).put('kv', tools.filter((t) => USED.includes(t.name)), 'tools')
  return !!tools
}
const tools = async () => (await (await db()).get('kv', 'tools') as Tool[] | undefined) ?? []
/** Copies COROS's own request definitions, so sending workouts can be built to match. Holds nothing personal. */
export async function copyFormat() {
  if (!(await tools()).length && !(await learn())) return
  try {
    await navigator.clipboard.writeText(JSON.stringify(await tools()))
    toast('Workout format copied.')
  } catch { toast('Your browser blocked copying. Try again.') }
}

export async function connect() {
  coros.busy = true
  try {
    const back = location.origin + location.pathname
    const server = await discover()
    const pending: Pending = { server, client: await register(server, back), verifier: secret(), state: secret(), back }
    await put('pending', pending)
    location.assign(await signInUrl(pending))
  } catch {
    coros.busy = false
    toast('COROS couldn’t be reached. Try again in a minute.')
  }
}
/** Runs before the app starts. Picks up the answer when COROS sends the person back. */
export async function start(answer: { code: string | null; state: string } | null) {
  try {
    if (answer) {
      const p = await take<Pending>('pending')
      await drop('pending')
      if (!p || p.state !== answer.state) toast('That COROS sign-in ran out. Try again.')
      else if (!answer.code) toast('COROS wasn’t connected.')
      else {
        await put('access', await exchange(p, answer.code))
        coros.on = true
        if (await learn()) toast('COROS connected.')
      }
    }
    coros.on = !!(await take<Access>('access'))
  } catch {
    if (answer) toast('COROS couldn’t finish the sign-in. Try again.')
  }
}
export async function disconnect() {
  coros.busy = true
  const a = await take<Access>('access').catch(() => null)
  await drop('access')
  await drop('tools')
  coros.on = false
  coros.busy = false
  const ended = a ? await revoke(a).then((r) => r.ok, () => false) : true
  toast(ended ? 'COROS disconnected.' : 'Disconnected here. COROS couldn’t be told, so remove Cinder in your COROS account too.')
}
