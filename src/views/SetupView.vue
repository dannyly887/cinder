<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { PlanInput, Weekday } from '../types'
import { addDays, dayDate, daysBetween, monday, nextMonday, num, shortDate, WEEKDAYS } from '../lib/days'
import { resultName } from '../lib/change'
import { clock, outOfReach, parseClock } from '../lib/pace'
import { buildRuns, GOALS, MAX_WEEKS, problems, raceDay, shortOfPeak, weekKm } from '../lib/plan'
import { afterRace, latestResult, runningNow } from '../lib/recent'
import { logs, makePlan, state, today } from '../store'
import { vBottomBar } from '../bottomBar'
import Attention from '../components/Attention.vue'
import Icon from '../components/Icon.vue'
import Segments from '../components/Segments.vue'
import Stepper from '../components/Stepper.vue'
import TimeField from '../components/TimeField.vue'

const router = useRouter()
const GOAL_OPTIONS = Object.entries({ 5: '5K', 10: '10K', 21.0975: 'Half', 42.195: 'Marathon' })
  .map(([km, label]) => ({ value: Number(km), label })).sort((a, b) => a.value - b.value)
// Starts from the last plan's answers, and from what has really been run since. A first plan starts empty,
// because someone else's numbers could be far too much.
const old = state.plan
const real = runningNow(logs.value, today.value)
const best = latestResult(logs.value, old, today.value)
const raced = afterRace(logs.value, old, today.value, nextMonday(today.value))
const text = (n?: number | null) => (n ? num(n) : '')
const form = reactive({
  goalKm: old?.input.goalKm ?? 21.0975,
  goal: old?.goalSeconds ? clock(old.goalSeconds) : '',
  race: old?.input.raceDate && old.input.raceDate > today.value ? old.input.raceDate : '',
  weeks: old ? old.input.weeks - (old.input.recover ?? 0) : 12,
  recover: raced?.weeks ?? 0,
  startKm: text(real?.startKm ?? old?.input.startKm),
  longestKm: text(real?.longestKm ?? old?.input.longestKm),
  peakKm: text(old?.input.peakKm),
  peakLongKm: text(old?.input.peakLongKm),
  days: [...(old?.input.days ?? [1, 3, 6])] as Weekday[],
  longDay: (old?.input.longDay ?? 6) as Weekday,
  strength: old?.strength ?? 0,
  recentKm: best?.km ?? 5,
  recent: best ? clock(best.seconds) : '',
})
watch(() => form.goalKm, (km) => { Object.assign(form, { weeks: GOALS[km].weeks, goal: '', peakKm: '', peakLongKm: '' }) })
function toggle(d: Weekday) {
  form.days = form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort((a, b) => a - b)
  if (!form.days.includes(form.longDay)) form.longDay = form.days.at(-1) ?? 6
}
const start = computed(() => nextMonday(today.value))
/** With a race, the plan ends on it, and a far-off race just means starting later. */
const when = computed(() => {
  if (!form.race) return { start: start.value, weeks: form.weeks + form.recover, recover: form.recover }
  const fit = daysBetween(start.value, monday(form.race)) / 7 + 1
  const weeks = Math.min(MAX_WEEKS, fit)
  return { start: addDays(monday(form.race), -7 * (weeks - 1)), weeks, recover: Math.max(0, form.recover - (fit - weeks)) }
})
const n = (s: string) => Number(s.replace(',', '.'))
const time = (s: string, km: number) => {
  const t = parseClock(s)
  return t && t / km > 145 && t / km < 900 ? t : null
}
const error = computed(() => {
  if (form.goal && !time(form.goal, form.goalKm)) return 'Check the goal time. It should look like 1:40:00.'
  if (when.value.weeks < 4) return 'That race is less than 4 weeks after the next Monday. Pick a later one.'
  if (!form.startKm || !form.longestKm) return 'Add how far you run each week, and your longest recent run.'
  if (!(n(form.startKm) >= 5 && n(form.startKm) <= 200)) return 'Weekly distance should be between 5 and 200 km.'
  if (!(n(form.longestKm) >= 2 && n(form.longestKm) <= 60)) return 'Longest run should be between 2 and 60 km.'
  if (form.peakKm && !(n(form.peakKm) >= 5 && n(form.peakKm) <= 250)) return 'Biggest week should be between 5 and 250 km.'
  if (form.peakLongKm && !(n(form.peakLongKm) >= 2 && n(form.peakLongKm) <= 60)) return 'Longest run to build to should be between 2 and 60 km.'
  if (form.days.length < 2) return 'Pick at least two days.'
  if (form.recent && !time(form.recent, form.recentKm)) return 'Check the recent time. It should look like 23:00.'
  return ''
})
const recent = computed(() => {
  if (!form.recent) return null
  const seconds = time(form.recent, form.recentKm) ?? 0
  return best?.km === form.recentKm && best.seconds === seconds ? best : { km: form.recentKm, seconds, date: today.value }
})
const input = computed<PlanInput | null>(() => (error.value ? null : {
  goalKm: form.goalKm, goalSeconds: time(form.goal, form.goalKm), raceDate: form.race || null, ...when.value,
  startKm: n(form.startKm), longestKm: n(form.longestKm), days: [...form.days], longDay: form.longDay,
  recent: recent.value, peakKm: n(form.peakKm) || null, peakLongKm: n(form.peakLongKm) || null,
}))
const preview = computed(() => {
  if (!input.value) return null
  const runs = buildRuns(input.value)
  const weeks = Array.from({ length: input.value.weeks - 1 }, (_, i) => weekKm(runs.filter((r) => r.week === i + 1)))
  return {
    runs: runs.length, top: Math.max(...weeks), from: weeks[0],
    long: Math.max(...runs.filter((r) => r.kind !== 'race').map((r) => r.km)),
    warnings: [...problems(input.value, runs), ...shortOfPeak(input.value, runs)],
  }
})
/** What the recent result really points to, when the goal is far ahead of it. */
const likely = computed(() => (input.value ? outOfReach(input.value.recent, input.value.goalSeconds, form.goalKm) : null))
const safer = computed(() => clock(Math.ceil((likely.value ?? 0) / 60) * 60))
const checks = computed(() => (preview.value?.warnings.length ?? 0) + (likely.value ? 1 : 0))
const auto = (own: string, km?: number) => (!own && km ? `Automatic, ${num(km)}` : 'Automatic')
const busy = ref(false)
async function make() {
  if (!input.value || busy.value) return
  busy.value = true
  const ok = await makePlan(input.value, form.strength)
  busy.value = false
  if (ok) void router.replace('/plan')
}
</script>
<template>
  <main class="page">
    <header class="top">
      <button
        v-if="old"
        class="iconbtn"
        aria-label="Back"
        @click="router.back()"
      >
        <Icon name="back" />
      </button>
      <h1>{{ old ? 'New plan' : 'Make your plan' }}</h1>
    </header>
    <div class="field">
      Goal
      <Segments v-model="form.goalKm" label="Goal" :options="GOAL_OPTIONS" />
    </div>
    <div class="pair">
      <TimeField v-model="form.goal" label="Goal time" placeholder="Optional" />
      <label class="field">Race date<input v-model="form.race" type="date" :min="today" /></label>
    </div>
    <Stepper
      v-if="!form.race"
      v-model="form.weeks"
      label="Weeks, with no race booked"
      :text="String(form.weeks)"
      :steps="Array.from({ length: MAX_WEEKS - GOALS[form.goalKm].minWeeks + 1 }, (_, i) => i + GOALS[form.goalKm].minWeeks)"
    />
    <template v-if="raced">
      <Stepper
        v-model="form.recover"
        label="Easy weeks first"
        :text="String(form.recover)"
        :steps="[0, 1, 2, 3]"
      />
      <p class="muted">You raced {{ num(raced.km) }} km on {{ shortDate(raced.date) }}, so give your legs time to recover.</p>
    </template>
    <h2>Your running now</h2>
    <p v-if="real" class="muted">{{ real.text }}</p>
    <div class="pair">
      <label class="field">Each week, km<input v-model="form.startKm" inputmode="decimal" autocomplete="off" /></label>
      <label class="field">Longest in 30 days, km<input v-model="form.longestKm" inputmode="decimal" autocomplete="off" /></label>
    </div>
    <div class="field">
      Recent race or all-out run, if you have one
      <Segments v-model="form.recentKm" label="Distance of the recent run" :options="GOAL_OPTIONS" />
    </div>
    <TimeField v-model="form.recent" label="Its time" placeholder="Leave empty to start with a 5K test" />
    <h2>How far to build up</h2>
    <div class="pair">
      <label class="field">Biggest week, km<input
        v-model="form.peakKm"
        inputmode="decimal"
        autocomplete="off"
        :placeholder="auto(form.peakKm, preview?.top)"
      /></label>
      <label class="field">Longest run, km<input
        v-model="form.peakLongKm"
        inputmode="decimal"
        autocomplete="off"
        :placeholder="auto(form.peakLongKm, preview?.long)"
      /></label>
    </div>
    <h2>Days you can run</h2>
    <div class="days" role="group" aria-label="Days you can run">
      <button
        v-for="(d, i) in WEEKDAYS"
        :key="d"
        type="button"
        :aria-pressed="form.days.includes(i as Weekday)"
        :aria-label="d"
        @click="toggle(i as Weekday)"
      >
        {{ d.slice(0, 3) }}
      </button>
    </div>
    <label class="field">
      Long run day
      <select v-model="form.longDay"><option v-for="d in form.days" :key="d" :value="d">{{ WEEKDAYS[d] }}</option></select>
    </label>
    <div class="field">
      Strength days a week
      <Segments v-model="form.strength" label="Strength days a week" :options="[0, 1, 2, 3].map((n) => ({ value: n, label: n ? String(n) : 'None' }))" />
    </div>
    <template v-if="input && preview">
      <h2>What you’ll get</h2>
      <p class="num">
        {{ preview.runs }} runs over {{ input.weeks }} weeks, from {{ dayDate(input.start) }} to {{ dayDate(raceDay(input)) }}.
        Weeks go from {{ num(preview.from) }} to {{ num(preview.top) }} km. The longest run is {{ num(preview.long) }} km.
      </p>
      <Attention v-if="likely && input.recent && input.goalSeconds" :action="`Aim for ${safer}`" @act="form.goal = safer">
        {{ clock(input.goalSeconds) }} is well ahead of your {{ resultName(input.recent) }}, which predicts {{ clock(likely) }}.
        Until a new result backs it up, goal pace runs will use {{ clock(likely / form.goalKm) }} /km.
      </Attention>
      <Attention v-for="w in preview.warnings" :key="w">{{ w }}</Attention>
    </template>
    <p v-if="old" class="muted">This replaces your current plan. Your {{ logs.length }} logged runs stay, and you can undo it right after.</p>
  </main>
  <div v-bottom-bar class="cta end">
    <div class="grow stack">
      <p v-if="error" class="small muted" role="status">{{ error }}</p>
      <p v-else-if="checks" class="small muted" role="status">Check the {{ checks === 1 ? 'warning' : `${checks} warnings` }} under “What you’ll get”.</p>
      <button class="btn main" :disabled="!input || busy" @click="make">Make this plan</button>
    </div>
  </div>
</template>
<style scoped>
.end { padding-bottom: calc(var(--s2) + var(--safe-b)); }
.days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.days button { min-height: var(--tap); background: var(--raised); font-weight: 600; font-size: var(--t2); }
.days button:first-child { border-radius: var(--r) 0 0 var(--r); }
.days button:last-child { border-radius: 0 var(--r) var(--r) 0; }
.days button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
</style>
