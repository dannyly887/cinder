<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PlannedRun } from '../types'
import { addDays, dayDate, longDate, monday, num, WEEKDAYS } from '../lib/days'
import { clock } from '../lib/pace'
import { isHard, sizeText, title, why } from '../lib/runs'
import { strengthDays } from '../lib/strength'
import { backup, backupDue, notNow } from '../backup'
import { dismiss, exportBackup, logFor, logs, state, suggestions, take, today } from '../store'
import { vBottomBar } from '../bottomBar'
import Attention from '../components/Attention.vue'
import HardMark from '../components/HardMark.vue'
import Icon from '../components/Icon.vue'
import LogSheet from '../components/LogSheet.vue'
import RunRow from '../components/RunRow.vue'
import RunSteps from '../components/RunSteps.vue'

const plan = computed(() => state.plan)
const runs = computed(() => (state.plan?.runs ?? []).filter((r) => !r.skipped))
const run = computed(() => runs.value.find((r) => r.date === today.value))
const log = computed(() => run.value && logFor(run.value))
const next = computed(() => runs.value.find((r) => r.date > today.value && !logFor(r)))
const lift = computed(() => !!state.plan?.strength && !starts.value && strengthDays(state.plan, monday(today.value)).includes(today.value))
const starts = computed(() => state.plan && today.value < state.plan.input.start)
const over = computed(() => !run.value && !next.value)
const week = computed(() => WEEKDAYS.map((name, i) => {
  const date = addDays(monday(starts.value && state.plan ? state.plan.input.start : today.value), i)
  const r = runs.value.find((x) => x.date === date)
  return { name, date, run: r, done: r && logFor(r), hard: !!r && isHard(r) }
}))
/** The run being logged, or 'extra' for one that isn't in the plan. */
const logging = ref<PlannedRun | 'extra' | null>(null)
const tip = computed(() => suggestions.value[0])
const remind = computed(() => !tip.value && backupDue(logs.value, backup, Date.now()))
function other() {
  const missed = runs.value.find((r) => r.id === tip.value.runId)
  if (missed) logging.value = missed
  else dismiss(tip.value)
}
</script>
<template>
  <main v-if="plan" class="page">
    <header class="top"><h1>{{ longDate(today) }}</h1></header>
    <nav class="week" :aria-label="starts ? 'First week' : 'This week'">
      <component
        :is="d.run ? 'RouterLink' : 'span'"
        v-for="d in week"
        :key="d.date"
        class="day"
        :class="{ now: d.date === today, done: d.done }"
        :to="d.run ? `/run/${d.run.id}` : undefined"
        :aria-label="`${d.name}: ${d.run ? `${title(d.run)}, ${sizeText(d.run)}${d.hard ? ', hard' : ''}${d.done ? ', done' : ''}` : 'rest'}`"
      >
        <span class="small">{{ d.name.slice(0, 3) }}</span>
        <Icon v-if="d.done" name="check" /><b v-else class="num">{{ d.run ? (d.run.minutes ? `${d.run.minutes}′` : num(d.run.km)) : '–' }}</b>
        <i v-if="d.hard" aria-hidden="true" />
      </component>
    </nav>

    <Attention
      v-if="tip"
      :key="tip.id"
      :action="tip.action"
      :other="tip.runId ? 'I ran it' : 'Leave it'"
      @act="take(tip)"
      @other="other"
    >
      {{ tip.text }}
    </Attention>
    <Attention
      v-else-if="remind"
      action="Save a backup"
      other="Not now"
      @act="exportBackup"
      @other="notNow"
    >
      Your {{ logs.length }} logged runs are only on this device. A backup keeps them safe.
    </Attention>

    <template v-if="run">
      <div class="head"><h2>{{ title(run) }}<HardMark v-if="isHard(run)" class="small" /></h2><b class="num">{{ sizeText(run) }}</b></div>
      <p v-if="log" class="logged num">
        <Icon name="check" />Done: {{ num(log.km) }} km<template v-if="log.seconds">, {{ log.kind === 'test' ? '5K in ' : '' }}{{ clock(log.seconds) }}</template>
      </p>
      <p class="muted">{{ why(run) }}</p>
      <RunSteps :run="run" :plan="plan" />
    </template>
    <template v-else>
      <h2>{{ starts ? `Your plan starts ${longDate(plan.input.start)}` : over ? 'That’s the end of this plan' : 'Rest day' }}</h2>
      <p v-if="starts" class="muted">Keep running as you have been until then.</p>
      <p v-else-if="over" class="muted">Take it easy for a week or two before the next one.</p>
      <RouterLink v-if="over" class="btn line" to="/setup">Make a new plan</RouterLink>
    </template>

    <p v-if="lift"><b>Strength today.</b> {{ run ? 'Lift after the run, a few hours later if you can.' : 'No run today, so any time works.' }}</p>
    <RouterLink v-if="run?.kind === 'race' && !plan.input.starter" class="btn line" to="/race">Race day pace and food</RouterLink>

    <template v-if="next">
      <h2>{{ run ? 'Next' : 'Next run' }}</h2>
      <div class="rows"><RunRow :run="next" /></div>
      <p v-if="!run" class="muted">{{ why(next) }}</p>
    </template>
  </main>
  <div v-bottom-bar class="cta">
    <template v-if="run && !log">
      <button class="btn" @click="logging = 'extra'">Extra</button>
      <button class="btn main" @click="logging = run">Log this run</button>
    </template>
    <button v-else class="btn grow" @click="logging = 'extra'">Log an extra run</button>
  </div>
  <LogSheet v-if="logging" :run="logging === 'extra' ? undefined : logging" @close="logging = null" />
  <span class="sr">{{ next ? `Next run ${dayDate(next.date)}` : '' }}</span>
</template>
<style scoped>
.week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
.day { min-height: 56px; display: grid; justify-items: center; align-content: center; gap: 2px; color: var(--muted); border-top: 3px solid transparent; }
.day b { font-weight: 600; font-size: var(--t4); color: var(--ink); line-height: 24px; }
span.day b { color: var(--muted); }
.now { border-color: var(--act); background: var(--panel); color: var(--ink); }
.day i { width: 6px; height: 6px; border-radius: 50%; background: var(--right); }
p b { font-weight: 600; }
.done { background: var(--done-bg); color: var(--done); }
.head { display: flex; align-items: baseline; gap: var(--s3); margin-top: var(--s4); }
.head h2 { flex: 1; font-size: var(--t5); }
.head b { font-size: var(--t5); font-weight: 600; white-space: nowrap; }
.logged { display: flex; align-items: center; gap: var(--s2); color: var(--done); font-weight: 600; }
</style>
