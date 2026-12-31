import { expect, it } from 'vitest'
import { clock, fitness, paces, parseClock, predict, typeClock } from '../src/lib/pace'

const range = (r: [number, number]) => r.map(clock).join('–')
it('gives the agreed paces for a 23:00 5K', () => {
  const score = fitness({ km: 5, seconds: 1380 })
  const p = paces(score)
  expect([range(p.easy), range(p.tempo), range(p.interval)]).toEqual(['5:51–6:26', '4:52–4:58', '4:24–4:29'])
  expect(clock(predict(score, 21.0975))).toBe('1:45:46')
})
it('reads and writes times', () => {
  expect(parseClock('1:40:00')).toBe(6000)
  expect(parseClock('21:46')).toBe(1306)
  for (const bad of ['', '40', '1:75', '1:61:00', 'abc', '0:00']) expect(parseClock(bad)).toBeNull()
  expect([typeClock('2146'), typeClock('14000'), typeClock('1:40:001'), typeClock('46')]).toEqual(['21:46', '1:40:00', '14:00:01', '46'])
})
