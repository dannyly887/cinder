import { openDB, type IDBPDatabase } from 'idb'
import type { Log, Plan, Row } from './types'

// The only file that touches stored data.
interface Tables { plans: Plan; logs: Log }
export type Table = keyof Tables
export interface Backup { app: 'cinder'; version: 1; plans: Plan[]; logs: Log[] }

let opening: Promise<IDBPDatabase> | null = null
const open = () => {
  opening ??= openDB('cinder', 1, {
    upgrade(db) { for (const t of ['plans', 'logs']) db.createObjectStore(t, { keyPath: 'id' }) },
  }).catch((e: unknown) => { opening = null; throw e })
  return opening
}
/** Vue proxies can't be stored, so everything is written as plain data. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export const readAll = async (): Promise<Backup> => {
  const db = await open()
  const [plans, logs] = await Promise.all([db.getAll('plans'), db.getAll('logs')])
  return { app: 'cinder', version: 1, plans, logs }
}
export const write = async <T extends Table>(table: T, row: Tables[T]) => { await (await open()).put(table, plain(row)) }

const isRow = (r: unknown): r is Row => typeof r === 'object' && r !== null && 'id' in r && 'updatedAt' in r
/** Checks a backup in full before anything is written. */
export function readBackup(text: string): Backup {
  const bad = new Error('That file isn’t a Cinder backup.')
  let b: Partial<Backup>
  try { b = JSON.parse(text) as Partial<Backup> } catch { throw bad }
  if (b?.app !== 'cinder' || !Array.isArray(b.plans) || !Array.isArray(b.logs) || ![...b.plans, ...b.logs].every(isRow)) throw bad
  if (!b.plans.every((p) => Array.isArray(p.runs) && Array.isArray(p.settled) && p.input)) throw bad
  if (!b.logs.every((l) => typeof l.km === 'number' && typeof l.date === 'string')) throw bad
  return b as Backup
}
/** Adds a backup in one go, keeping the newer copy of each record. */
export async function merge(b: Backup) {
  const tx = (await open()).transaction(['plans', 'logs'], 'readwrite')
  for (const t of ['plans', 'logs'] as const) {
    for (const row of b[t]) {
      const old = (await tx.objectStore(t).get(row.id)) as Row | undefined
      if (!old || old.updatedAt < row.updatedAt) void tx.objectStore(t).put(row)
    }
  }
  await tx.done
}
