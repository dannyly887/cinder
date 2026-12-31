<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { PlanInput, Weekday } from '../types'
import { addDays, dayDate, daysBetween, monday, nextMonday, num, WEEKDAYS } from '../lib/days'
import { clock, parseClock } from '../lib/pace'
import { buildRuns, GOALS, MAX_WEEKS, problems, raceDay, weekKm } from '../lib/plan'
import { latestResult, runningNow } from '../lib/recent'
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
// Starts from the last plan's answers, and from what has really been run since.
const old = state.plan
const real = runningNow(logs.value, today.value)
const best = latestResult(logs.value, old, today.value)
const form = reactive({
  goalKm: old?.input.goalKm ?? 21.0975,
  goal: old ? (old.goalSeconds ? clock(old.goalSeconds) : '') : '1:40:00',
  race: old?.input.raceDate && old.input.raceDate > today.value ? old.input.raceDate : '',
  weeks: old?.input.weeks ?? 12,
  startKm: num(real?.startKm ?? old?.input.startKm ?? 40),
  longestKm: num(real?.longestKm ?? old?.input.longestKm ?? 12),
  days: [...(old?.input.days ?? [0, 1, 3, 4, 6])] as Weekday[],
  longDay: (old?.input.longDay ?? 6) as Weekday,
  strength: old?.strength ?? 0,
  recentKm: best?.km ?? 5,
  recent: best ? clock(best.seconds) : '',
})
watch(() => form.goalKm, (km) => { form.weeks = GOALS[km].weeks; form.goal = '' })
function toggle(d: Weekday) {
  form.days = form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d].sort((a, b) => a - b)
  if (!form.days.includes(form.longDay)) form.longDay = form.days.at(-1) ?? 6
}
const start = computed(() => nextMonday(today.value))
/** With a race, the plan ends on it, and a far-off race just means starting later. */
const when = computed(() => {
  if (!form.race) return { start: start.value, weeks: form.weeks }
  const fit = daysBetween(start.value, monday(form.race)) / 7 + 1
  const weeks = Math.min(MAX_WEEKS, fit)
  return { start: addDays(monday(form.race), -7 * (weeks - 1)), weeks }
})
const n = (s: string) => Number(s.replace(',', '.'))
const time = (s: string, km: number) => {
  const t = parseClock(s)
  return t && t / km > 145 && t / km < 900 ? t : null
}
const error = computed(() => {
  if (form.goal && !time(form.goal, form.goalKm)) return 'Check the goal time. It should look like 1:40:00.'
  if (when.value.weeks < 4) return 'That race is less than 4 weeks after the next Monday. Pick a later one.'
  if (!(n(form.startKm) >= 5 && n(form.startKm) <= 200)) return 'Weekly distance should be between 5 and 200 km.'
  if (!(n(form.longestKm) >= 2 && n(form.longestKm) <= 60)) return 'Longest run should be between 2 and 60 km.'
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
  recent: recent.value,
}))
const preview = computed(() => {
  if (!input.value) return null
  const runs = buildRuns(input.value)
  const weeks = Array.from({ length: input.value.weeks - 1 }, (_, i) => weekKm(runs.filter((r) => r.week === i + 1)))
  return { runs: runs.length, top: Math.max(...weeks), from: weeks[0], warnings: problems(input.value, runs) }
})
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
        Weeks go from {{ num(preview.from) }} to {{ num(preview.top) }} km.
      </p>
      <Attention v-for="w in preview.warnings" :key="w">{{ w }}</Attention>
    </template>
    <p v-if="old" class="muted">This replaces your current plan. Your {{ logs.length }} logged runs stay, and you can undo it right after.</p>
  </main>
  <div v-bottom-bar class="cta end">
    <div class="grow stack">
      <p v-if="error" class="small muted" role="status">{{ error }}</p>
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
