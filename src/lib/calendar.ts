import type { Day, Plan, PlannedRun, Step } from '../types'
import { fitness, paces, target } from './pace'
import { metres, sizeText, title, why } from './runs'
import { span } from './starter'

// Writes planned runs as a calendar file, which phone and computer calendars can open.
/** About how long a run takes, to the next 5 minutes. */
export function runMinutes(r: PlannedRun, plan: Pick<Plan, 'basis'>): number {
  const easy = plan.basis ? paces(fitness(plan.basis)).easy : [390, 390]
  const minutes = r.minutes ?? (r.km * (easy[0] + easy[1])) / 120
  return Math.max(10, Math.ceil(minutes / 5) * 5)
}
function steps(r: PlannedRun, plan: Plan): string {
  const size = (s: Step) => (s.effort === 'strides' ? '' : ` ${s.seconds ? span(s.seconds) : metres(Math.round(s.km * 1000))}`)
  return r.blocks.map((b) => {
    const list = b.steps.map((s) => `${s.name}${size(s)} (${target(s.effort, plan)})`)
    return (b.times > 1 ? `${b.times} × ` : '') + list.join(', then ')
  }).join('\n')
}
const escape = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
/** Lines may hold 75 bytes. Longer ones carry on after a space. */
function fold(line: string): string {
  const out: string[] = []
  let part = ''
  let size = 0
  for (const c of line) {
    const n = new TextEncoder().encode(c).length
    if (size + n > 74) { out.push(part); part = ' '; size = 1 }
    part += c
    size += n
  }
  return [...out, part].join('\r\n')
}

export interface CalendarChoice { time: string; remind: number }
export function calendarRuns(plan: Plan, today: Day, done: (r: PlannedRun) => boolean): PlannedRun[] {
  return plan.runs.filter((r) => r.date >= today && !r.skipped && !done(r))
}
/** Times carry no time zone, so 7:00 stays 7:00 wherever the phone is. */
export function toCalendar(plan: Plan, runs: PlannedRun[], { time, remind }: CalendarChoice, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '')
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cinder//Running plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Cinder runs',
  ]
  for (const r of runs) {
    lines.push(
      'BEGIN:VEVENT', `UID:${r.id}@cinder`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.floor(plan.updatedAt / 1000)}`,
      `DTSTART:${r.date.replace(/-/g, '')}T${time.replace(':', '')}00`, `DURATION:PT${runMinutes(r, plan)}M`,
      `SUMMARY:${escape(`${title(r)}, ${sizeText(r)}`)}`, `DESCRIPTION:${escape(`${steps(r, plan)}\n\n${why(r)}`)}`,
    )
    if (remind) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title(r))}`, `TRIGGER:-PT${remind}M`, 'END:VALARM')
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}
