import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { Log, PlannedRun } from '../src/types'
import { today } from '../src/lib/days'
import { fastest, matchRuns, readFile, readFit, readGpx, readTcx } from '../src/lib/files'
import { easy } from '../src/lib/runs'

const START = Date.UTC(2027, 0, 8, 18, 0, 0)
const FIT0 = Date.UTC(1989, 11, 31)
/** A small FIT run: one record a minute, then the totals. `sport` 1 is running. */
function fit(sport = 1): ArrayBuffer {
  const out: number[] = []
  const u16 = (n: number) => out.push(n & 255, (n >> 8) & 255)
  const u32 = (n: number) => { u16(n & 0xffff); u16(Math.floor(n / 65536)) }
  const t0 = (START - FIT0) / 1000
  // Records: timestamp, distance, and a text field to step over.
  out.push(0x40, 0, 0, 20, 0, 3, 253, 4, 0x86, 5, 4, 0x86, 9, 3, 7)
  for (let i = 0; i <= 45; i++) { out.push(0); u32(t0 + i * 60); u32(i * 20000); out.push(65, 66, 0) }
  // Session: start, elapsed, moving time, distance, sport, heart rate. Big-endian numbers would be flagged 1.
  out.push(0x41, 0, 0, 18, 0, 6, 2, 4, 0x86, 7, 4, 0x86, 8, 4, 0x86, 9, 4, 0x86, 5, 1, 0, 16, 1, 2)
  out.push(1); u32(t0); u32(2760000); u32(2700000); u32(900000); out.push(sport, 152)
  const body = new Uint8Array(out)
  const buf = new ArrayBuffer(14 + body.length + 2)
  const v = new DataView(buf)
  v.setUint8(0, 14)
  v.setUint32(4, body.length, true)
  '.FIT'.split('').forEach((c, i) => v.setUint8(8 + i, c.charCodeAt(0)))
  new Uint8Array(buf).set(body, 14)
  return buf
}
function zip(name: string, data: ArrayBuffer): ArrayBuffer {
  const raw = deflateRawSync(Buffer.from(data))
  const n = Buffer.from(name)
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt16LE(n.length, 26)
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(raw.length, 20); dir.writeUInt16LE(n.length, 28)
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + n.length + raw.length, 16)
  const all = Buffer.concat([local, n, raw, dir, n, end])
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer
}
const want = { began: '2027-01-08T18:00:00.000Z', date: today(new Date(START)), km: 9, seconds: 2700 }

describe('run files', () => {
  it('reads FIT', () => expect(readFit(fit())).toEqual([{ ...want, hr: 152, best5k: 1500 }]))
  it('skips bike rides', () => expect(readFit(fit(2))).toEqual([]))
  it('reads a zipped FIT', async () => expect(await readFile('1.zip', zip('1_ACTIVITY.fit', fit()))).toHaveLength(1))
  it('turns away files that aren’t runs', async () => {
    await expect(readFile('a.fit', new ArrayBuffer(40))).rejects.toThrow()
    await expect(readFile('a.jpg', new ArrayBuffer(40))).rejects.toThrow()
  })
  it('reads TCX', () => {
    const lap = (km: number, s: number, hr: number) => `<Lap StartTime="x"><TotalTimeSeconds>${s}</TotalTimeSeconds><DistanceMeters>${km * 1000}</DistanceMeters>`
      + `<AverageHeartRateBpm><Value>${hr}</Value></AverageHeartRateBpm><Track><Trackpoint><Time>2027-01-08T18:00:00Z</Time><DistanceMeters>1</DistanceMeters></Trackpoint></Track></Lap>`
    const text = `<Activity Sport="Running"><Id>2027-01-08T18:00:00Z</Id>${lap(4, 1200, 140)}${lap(5, 1500, 158)}</Activity><Activity Sport="Biking"><Id>x</Id></Activity>`
    expect(readTcx(text)).toEqual([{ ...want, hr: 150, best5k: undefined }])
  })
  it('measures GPX', () => {
    const pt = (i: number) => `<trkpt lat="${(i * 0.008993).toFixed(6)}" lon="0"><time>${new Date(START + i * 300000).toISOString()}</time></trkpt>`
    const [r] = readGpx(`<gpx><trk><type>running</type><trkseg>${[0, 1, 2, 3, 4, 5, 6].map(pt).join('')}</trkseg></trk></gpx>`)
    expect(r.km).toBeCloseTo(6, 1)
    expect([r.seconds, r.best5k]).toEqual([1800, 1500])
    expect(readGpx('<gpx><trk><type>cycling</type></trk></gpx>')).toEqual([])
  })
  it('finds the fastest 5 km inside a longer run', () => {
    const points = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((km) => ({ km, t: km <= 2 ? km * 360 : km <= 7 ? 720 + (km - 2) * 270 : 2070 + (km - 7) * 360 }))
    expect(fastest(points)).toBe(1350)
    expect(fastest(points.slice(0, 4))).toBeUndefined()
  })
})

describe('matching', () => {
  const file = { ...want, hr: 150 }
  const run: PlannedRun = { id: 'r', date: want.date, week: 1, ...easy(9) }
  const log: Log = { id: 'l', updatedAt: 1, date: want.date, km: 9, seconds: null, feel: 'right', runId: 'r', kind: 'easy' }
  it('pairs with that day’s run', () => expect(matchRuns([file], [run], [])[0].run?.id).toBe('r'))
  it('fills in a run already logged by hand', () => expect(matchRuns([file], [run], [log])[0]).toMatchObject({ log: { id: 'l' } }))
  it('never adds the same run twice', () => {
    expect(matchRuns([file, file], [run], [])).toHaveLength(1)
    expect(matchRuns([file], [run], [{ ...log, began: want.began }])).toEqual([])
  })
})
