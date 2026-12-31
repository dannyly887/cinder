import type { Day, Log, PlannedRun } from '../types'
import { today } from './days'

// Reads runs out of the files that Garmin and COROS export. Nothing leaves the phone.
export interface FileRun { began: string; date: Day; km: number; seconds: number; hr?: number; best5k?: number }
interface Point { t: number; km: number }

/** Fastest 5 km anywhere in the run, for reading a 5K test out of a file with a warm-up. */
export function fastest(points: Point[], km = 5): number | undefined {
  let best = Infinity
  let i = 0
  for (let j = 1; j < points.length; j++) {
    while (i + 1 < j && points[j].km - points[i + 1].km >= km) i++
    const d = points[j].km - points[i].km
    if (d >= km) best = Math.min(best, ((points[j].t - points[i].t) * km) / d)
  }
  return Number.isFinite(best) ? Math.round(best) : undefined
}
const made = (ms: number, km: number, seconds: number, hr: number | undefined, points: Point[]): FileRun => ({
  began: new Date(ms).toISOString(), date: today(new Date(ms)),
  km: Math.round(km * 100) / 100, seconds: Math.round(seconds), hr, best5k: fastest(points),
})

const FIT_START = Date.UTC(1989, 11, 31)
/** Bytes in each FIT number type. */
const SIZES = [1, 1, 1, 2, 2, 4, 4, 1, 4, 8, 1, 2, 4, 1, 8, 8, 8]
interface Definition { global: number; little: boolean; fields: { id: number; size: number; type: number }[]; extra: number }
/** Garmin's FIT format: definitions say which fields follow, then the data. Only runs are kept. */
export function readFit(buf: ArrayBuffer): FileRun[] {
  const v = new DataView(buf)
  const head = v.byteLength > 12 ? v.getUint8(0) : 0
  if (head < 12 || String.fromCharCode(...new Uint8Array(buf, 8, 4)) !== '.FIT') throw new Error('not FIT')
  const end = Math.min(v.byteLength, head + v.getUint32(4, true))
  const defs = new Map<number, Definition>()
  const sessions: Map<number, number>[] = []
  const points: Point[] = []
  let p = head
  while (p < end) {
    const h = v.getUint8(p++)
    const compressed = h & 0x80
    const local = compressed ? (h >> 5) & 3 : h & 15
    if (!compressed && h & 0x40) {
      const little = v.getUint8(p + 1) === 0
      const global = v.getUint16(p + 2, little)
      const n = v.getUint8(p + 4)
      p += 5
      const byte = (i: number, k: number) => v.getUint8(p + i * 3 + k)
      const fields = Array.from({ length: n }, (_, i) => ({ id: byte(i, 0), size: byte(i, 1), type: byte(i, 2) & 31 }))
      p += n * 3
      let extra = 0
      if (h & 0x20) {
        const m = v.getUint8(p++)
        for (let i = 0; i < m; i++) extra += v.getUint8(p + i * 3 + 1)
        p += m * 3
      }
      defs.set(local, { global, little, fields, extra })
      continue
    }
    const d = defs.get(local)
    if (!d) throw new Error('damaged FIT')
    const got = new Map<number, number>()
    for (const f of d.fields) {
      if (SIZES[f.type] === f.size && (d.global === 18 || d.global === 20)) {
        const x = f.size === 1 ? v.getUint8(p) : f.size === 2 ? v.getUint16(p, d.little) : f.size === 4 ? v.getUint32(p, d.little) : NaN
        if (x !== [0, 0xff, 0xffff, 0, 0xffffffff][f.size] && !Number.isNaN(x)) got.set(f.id, x)
      }
      p += f.size
    }
    p += d.extra
    if (d.global === 18) sessions.push(got)
    if (d.global === 20 && got.has(253) && got.has(5)) points.push({ t: got.get(253) ?? 0, km: (got.get(5) ?? 0) / 100000 })
  }
  return sessions.filter((s) => s.get(5) === 1 && s.get(9)).map((s) => {
    const start = s.get(2) ?? 0
    const time = (s.get(8) ?? s.get(7) ?? 0) / 1000
    const last = start + (s.get(7) ?? 0) / 1000
    return made(FIT_START + start * 1000, (s.get(9) ?? 0) / 100000, time, s.get(16), points.filter((x) => x.t >= start && x.t <= last + 1))
  })
}

const tag = (text: string, name: string) => text.match(new RegExp(`<(?:\\w+:)?${name}\\b[^>]*>\\s*([^<]+?)\\s*<`))?.[1]
export function readTcx(text: string): FileRun[] {
  return [...text.matchAll(/<Activity\b[^>]*Sport="Running"[^>]*>([\s\S]*?)<\/Activity>/g)].flatMap(([, a]) => {
    const began = tag(a, 'Id')
    let km = 0
    let seconds = 0
    let beats = 0
    for (const [, lap] of a.matchAll(/<Lap\b[^>]*>([\s\S]*?)<\/Lap>/g)) {
      const own = lap.replace(/<Track>[\s\S]*?<\/Track>/g, '')
      const t = Number(tag(own, 'TotalTimeSeconds') ?? 0)
      seconds += t
      km += Number(tag(own, 'DistanceMeters') ?? 0) / 1000
      beats += t * Number(own.match(/<AverageHeartRateBpm[^>]*>\s*<Value>(\d+)/)?.[1] ?? NaN)
    }
    const points = [...a.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/g)]
      .map(([, x]) => ({ t: Date.parse(tag(x, 'Time') ?? '') / 1000, km: Number(tag(x, 'DistanceMeters') ?? NaN) / 1000 }))
      .filter((x) => !Number.isNaN(x.t + x.km))
    return began && km > 0 ? [made(Date.parse(began), km, seconds, beats ? Math.round(beats / seconds) : undefined, points)] : []
  })
}
export function readGpx(text: string): FileRun[] {
  const kind = tag(text, 'type')
  if (kind && !/run|^9$/i.test(kind)) return []
  const rad = Math.PI / 180
  let km = 0
  let before: { lat: number; lon: number } | null = null
  const points: Point[] = []
  for (const [, attrs, body] of text.matchAll(/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g)) {
    const lat = Number(attrs.match(/lat="([^"]+)"/)?.[1]) * rad
    const lon = Number(attrs.match(/lon="([^"]+)"/)?.[1]) * rad
    const t = Date.parse(tag(body, 'time') ?? '') / 1000
    if (Number.isNaN(lat + lon + t)) continue
    if (before) {
      const h = Math.sin((lat - before.lat) / 2) ** 2 + Math.cos(lat) * Math.cos(before.lat) * Math.sin((lon - before.lon) / 2) ** 2
      km += 12742 * Math.asin(Math.sqrt(h))
    }
    before = { lat, lon }
    points.push({ t, km })
  }
  return km > 0 ? [made(points[0].t * 1000, km, points[points.length - 1].t - points[0].t, undefined, points)] : []
}

/** The files inside a zip. Garmin's "Export Original" is one. */
export async function unzip(buf: ArrayBuffer): Promise<{ name: string; data: ArrayBuffer }[]> {
  const v = new DataView(buf)
  let e = v.byteLength - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new Error('not a zip')
  const out: { name: string; data: ArrayBuffer }[] = []
  let p = v.getUint32(e + 16, true)
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const [how, size, n] = [v.getUint16(p + 10, true), v.getUint32(p + 20, true), v.getUint16(p + 28, true)]
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, n))
    const at = v.getUint32(p + 42, true)
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true)
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
    if (!/\.(fit|tcx|gpx|zip)$/i.test(name)) continue
    const raw = buf.slice(from, from + size)
    const open = () => new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
    out.push({ name, data: how ? await open() : raw })
  }
  return out
}

export async function readFile(name: string, data: ArrayBuffer): Promise<FileRun[]> {
  const kind = name.split('.').at(-1)?.toLowerCase()
  if (kind === 'fit') return readFit(data)
  if (kind === 'zip') return (await Promise.all((await unzip(data)).map((f) => readFile(f.name, f.data)))).flat()
  const text = new TextDecoder().decode(data)
  if (kind === 'tcx') return readTcx(text)
  if (kind === 'gpx') return readGpx(text)
  throw new Error('unknown file')
}

export interface Match { file: FileRun; run?: PlannedRun; log?: Log }
/** Pairs each run with what it was: one already logged by hand that day, else that day's planned run. Known ones are left out. */
export function matchRuns(files: FileRun[], runs: PlannedRun[], logs: Log[]): Match[] {
  const taken = new Set(logs.flatMap((l) => (l.runId ? [l.runId] : [])))
  const known = new Set(logs.flatMap((l) => (l.began ? [l.began] : [])))
  const used = new Set<string>()
  const out: Match[] = []
  for (const file of [...files].sort((a, b) => b.km - a.km)) {
    if (known.has(file.began)) continue
    known.add(file.began)
    const close = Math.max(1, file.km * 0.15)
    const log = logs.find((l) => !l.began && !used.has(l.id) && l.date === file.date && Math.abs(l.km - file.km) <= close)
    if (log) { used.add(log.id); out.push({ file, log }); continue }
    const run = runs.find((r) => r.date === file.date && !r.skipped && !taken.has(r.id))
    if (run) taken.add(run.id)
    out.push({ file, run })
  }
  return out.sort((a, b) => a.file.began.localeCompare(b.file.began))
}
