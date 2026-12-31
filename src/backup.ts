import { reactive } from 'vue'

// When a backup was last saved, and until when not to ask. Kept apart from the data, because it's about this device.
const read = (k: string) => { try { return Number(localStorage.getItem(k)) || 0 } catch { return 0 } }
const keep = (k: string, v: number) => { try { localStorage.setItem(k, String(v)) } catch { /* It only means asking again. */ } }
export const backup = reactive({ saved: read('cinder-backup'), quiet: read('cinder-backup-quiet') })
const DAY = 86400000

/** Worth asking after five new runs, but not within a month of the last backup or two weeks of "Not now". */
export function backupDue(logs: { updatedAt: number }[], { saved, quiet }: { saved: number; quiet: number }, now: number): boolean {
  return logs.filter((l) => l.updatedAt > saved).length >= 5 && now - saved > 30 * DAY && now > quiet
}
export function backedUp() { backup.saved = Date.now(); keep('cinder-backup', backup.saved) }
export function notNow() { backup.quiet = Date.now() + 14 * DAY; keep('cinder-backup-quiet', backup.quiet) }
