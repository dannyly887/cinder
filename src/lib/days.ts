import type { Day, Weekday } from '../types'

// Days are plain dates. The maths runs in UTC, so clock changes can't shift them.
const MS = 86400000
const utc = (d: Day) => Date.parse(`${d}T00:00:00Z`)
export const addDays = (d: Day, n: number): Day => new Date(utc(d) + n * MS).toISOString().slice(0, 10)
export const daysBetween = (a: Day, b: Day): number => Math.round((utc(b) - utc(a)) / MS)
export const weekday = (d: Day): Weekday => ((new Date(utc(d)).getUTCDay() + 6) % 7) as Weekday
export const monday = (d: Day): Day => addDays(d, -weekday(d))

export function today(now = new Date()): Day {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
/** The Monday a new plan starts on: today, or the next one. */
export const nextMonday = (d: Day): Day => (weekday(d) === 0 ? d : addDays(monday(d), 7))

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const show = (d: Day, o: Intl.DateTimeFormatOptions) => new Date(utc(d)).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' })
export const shortDate = (d: Day): string => show(d, { month: 'short', day: 'numeric' })
export const dayDate = (d: Day): string => show(d, { weekday: 'short', month: 'short', day: 'numeric' })
export const longDate = (d: Day): string => show(d, { weekday: 'long', month: 'long', day: 'numeric' })

/** 6 is "6", 17.5 is "17.5", 21.0975 is "21.1". */
export const num = (n: number): string => String(Math.round(n * 10) / 10)
export const plural = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`
