<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Log } from '../types'
import { addDays, dayDate, num, plural, shortDate } from '../lib/days'
import { goalName } from '../lib/change'
import { clock, fitness, paces, predict } from '../lib/pace'
import { GOALS, longestBefore, mostAfter, planWeek, weekKm } from '../lib/plan'
import { half, kindName, title } from '../lib/runs'
import { matchRuns, readFile, type FileRun, type Match } from '../lib/files'
import { easyTrend } from '../lib/recent'
import { history, logs, state, suggestions, toast, today } from '../store'
import ImportSheet from '../components/ImportSheet.vue'
import LogSheet from '../components/LogSheet.vue'
import PaceChart from '../components/PaceChart.vue'
import WeekBars from '../components/WeekBars.vue'

const weeks = computed(() => {
  const p = state.plan
  if (!p) return []
  return Array.from({ length: p.input.weeks }, (_, i) => {
    const start = addDays(p.input.start, i * 7)
    const end = addDays(start, 7)
    const inWeek = (x: { date: string }) => x.date >= start && x.date < end
    return { n: i + 1, start, km: weekKm(p.runs.filter(inWeek)), done: logs.value.filter(inWeek).reduce((a, l) => a + l.km, 0) }
  })
})
const current = computed(() => (state.plan ? planWeek(state.plan.input.start, today.value) : 0))
const summary = computed(() => {
  const w = weeks.value.find((x) => x.n === current.value)
  if (w) return `${num(w.done)} of ${num(w.km)} km run this week.`
  const all = logs.value.reduce((a, l) => a + l.km, 0)
  return current.value < 1 && state.plan ? `Your plan starts ${dayDate(state.plan.input.start)}.` : `${num(all)} km logged in all.`
})
const longest = computed(() => longestBefore(history.value, addDays(today.value, 1)))
const zones = computed(() => {
  const b = state.plan?.basis
  if (!b) return null
  const p = paces(fitness(b))
  return [['Easy and long', p.easy], ['Tempo', p.tempo], ['Intervals', p.interval]] as const
})
const test = computed(() => state.plan?.runs.find((r) => r.kind === 'test' && r.date >= today.value && !r.skipped))
/** A logged test waiting for someone to use its paces. */
const tested = computed(() => suggestions.value.some((s) => s.id.startsWith('paces-')))
const trend = computed(() => easyTrend(logs.value, today.value))
const trendText = computed(() => {
  const t = trend.value
  if (!t) return ''
  const by = t.before === null ? 0 : Math.round(t.before - t.now)
  const change = t.before === null ? '' : Math.abs(by) < 3 ? ', about the same as the 4 weeks before'
    : `, ${Math.abs(by)} seconds ${by > 0 ? 'faster' : 'slower'} than the 4 weeks before`
  return `Easy runs averaged ${clock(t.now)} /km over the last 4 weeks${change}.`
})
const files = ref<HTMLInputElement>()
const found = ref<{ matches: Match[]; note: string } | null>(null)
async function pick() {
  const list = [...(files.value?.files ?? [])]
  if (files.value) files.value.value = ''
  const runs: FileRun[] = []
  let bad = 0
  for (const f of list) {
    try { runs.push(...await readFile(f.name, await f.arrayBuffer())) } catch { bad++ }
  }
  const matches = matchRuns(runs, state.plan?.runs ?? [], logs.value)
  const unread = bad ? `${plural(bad, 'file')} couldn’t be read.` : ''
  if (matches.length) found.value = { matches, note: unread }
  else if (list.length) toast(unread || (runs.length ? 'Those runs are already here.' : 'No runs in that file.'))
}
const editing = ref<Log | null>(null)
const nameOf = (l: Log) => {
  const r = state.plan?.runs.find((x) => x.id === l.runId)
  return r ? title(r) : l.runId ? kindName(l.kind) : 'Extra run'
}
</script>
<template>
  <main class="page">
    <header class="top"><h1>Progress</h1></header>
    <template v-if="weeks.length">
      <h2>Distance</h2>
      <p>{{ summary }}</p>
      <WeekBars :weeks="weeks" :current="current" />
    </template>
    <template v-if="longest && !state.plan?.input.starter">
      <h2>Longest run</h2>
      <p class="num">{{ num(longest) }} km in the last 30 days. Keep your next run to {{ num(half(mostAfter(longest))) }} km or less.</p>
    </template>
    <template v-if="trend">
      <h2>Easy pace</h2>
      <p class="num">{{ trendText }}</p>
      <PaceChart :points="trend.points" />
    </template>
    <h2 v-if="state.plan?.basis || !state.plan?.input.starter">Race estimate</h2>
    <template v-if="state.plan?.basis && zones">
      <p class="num">
        Your {{ clock(state.plan.basis.seconds) }} {{ GOALS[state.plan.basis.km].name.toLowerCase().replace(/(\d)k/, '$1K') }} predicts
        {{ clock(predict(fitness(state.plan.basis), state.plan.input.goalKm)) }} for {{ goalName(state.plan.input.goalKm) }}.
        <template v-if="state.plan.goalSeconds">Your goal is {{ clock(state.plan.goalSeconds) }}.</template>
      </p>
      <dl class="rows">
        <div v-for="[name, r] in zones" :key="name"><dt class="grow">{{ name }}</dt><dd class="num">{{ clock(r[0]) }}–{{ clock(r[1]) }} /km</dd></div>
      </dl>
    </template>
    <p v-else-if="!state.plan?.input.starter" class="muted">
      <template v-if="tested">Your 5K test is logged. Tap “Use it” on Today to set your paces and see an estimate.</template>
      <template v-else-if="test">Log your 5K test on {{ shortDate(test.date) }} to see an estimate and your paces.</template>
      <template v-else>Add a recent race or hard run in Settings to see an estimate and your paces.</template>
    </p>
    <h2>Runs</h2>
    <button class="btn line" @click="files?.click()">Add runs from Garmin or COROS files</button>
    <p class="muted small">Export a run as FIT, TCX or GPX from Garmin Connect or COROS, then pick the file here. Zip files work too.</p>
    <input
      ref="files"
      type="file"
      accept=".fit,.tcx,.gpx,.zip"
      multiple
      hidden
      @change="pick"
    />
    <div v-if="logs.length" class="rows">
      <button v-for="l in logs" :key="l.id" @click="editing = l">
        <span class="grow">
          <span class="name">{{ nameOf(l) }}</span>
          <span class="muted small">{{ dayDate(l.date) }}<template v-if="l.feel !== 'right'">, felt {{ l.feel === 'hard' ? 'too hard' : 'easy' }}</template><!--
            --><template v-if="l.hr">, {{ l.hr }} bpm</template></span>
        </span>
        <span class="num right">
          <b>{{ num(l.km) }} km</b>
          <span v-if="l.seconds" class="muted small">{{ l.kind === 'test' ? `5K in ${clock(l.seconds)}` : `${clock(l.seconds / l.km)} /km` }}</span>
        </span>
      </button>
    </div>
    <p v-else class="muted">No runs yet. Log one from Today and it shows up here.</p>
  </main>
  <ImportSheet v-if="found" v-bind="found" @close="found = null" />
  <LogSheet v-if="editing" :log="editing" @close="editing = null" />
</template>
<style scoped>
.name, b, dd { font-weight: 600; }
.right { text-align: right; display: grid; }
</style>
