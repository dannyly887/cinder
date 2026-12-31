<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { addDays, longDate, monday, num, shortDate, weekday, WEEKDAYS } from '../lib/days'
import { easeOff, type Ease } from '../lib/change'
import { clock } from '../lib/pace'
import { GOALS, planWeek, problems, raceDay, weekKm } from '../lib/plan'
import { changePlan, history, logs, state, today } from '../store'
import { strengthDays } from '../lib/strength'
import CalendarSheet from '../components/CalendarSheet.vue'
import Attention from '../components/Attention.vue'
import Icon from '../components/Icon.vue'
import RunRow from '../components/RunRow.vue'
import Segments from '../components/Segments.vue'
import Sheet from '../components/Sheet.vue'

const plan = computed(() => state.plan)
const current = computed(() => (state.plan ? planWeek(monday(state.plan.input.start), today.value) : 0))
const weeks = computed(() => {
  const p = state.plan
  if (!p) return []
  return Array.from({ length: p.input.weeks }, (_, i) => {
    const start = addDays(p.input.start, i * 7)
    const end = addDays(start, 7)
    const runs = p.runs.filter((r) => r.date >= start && r.date < end)
    const done = logs.value.filter((l) => l.date >= start && l.date < end).reduce((a, l) => a + l.km, 0)
    const lift = p.strength ? strengthDays(p, start).map((d) => WEEKDAYS[weekday(d)].slice(0, 3)).join(', ') : ''
    return { n: i + 1, start, runs, km: weekKm(runs), done, lift }
  })
})
const warnings = computed(() => (state.plan ? problems(state.plan.input, state.plan.runs) : []))
onMounted(async () => {
  await nextTick()
  if (current.value > 1) document.getElementById(`week-${current.value}`)?.scrollIntoView({ block: 'start' })
})

const adding = ref(false)
const easing = ref(false)
const days = ref(7)
const how = ref<Ease>('easy')
function ease() {
  if (!state.plan) return
  void changePlan({ runs: easeOff(state.plan.runs, history.value, today.value, days.value, how.value) }, 'Plan eased off.')
  easing.value = false
}
</script>
<template>
  <main v-if="plan" class="page">
    <header class="top">
      <h1>{{ plan.input.starter ? 'First 5K' : GOALS[plan.input.goalKm].name }}</h1>
      <button class="btn line" @click="easing = true">Ease off</button>
      <RouterLink class="iconbtn" to="/build" aria-label="New workout"><Icon name="plus" /></RouterLink>
    </header>
    <p class="muted num">
      <template v-if="plan.goalSeconds">{{ clock(plan.goalSeconds) }}, {{ clock(plan.goalSeconds / plan.input.goalKm) }} /km. </template>
      {{ plan.input.raceDate ? 'Race on' : 'No race booked, so it ends' }} {{ longDate(raceDay(plan.input)) }}.
    </p>
    <p v-if="plan.input.starter" class="muted">Go by time. The distances are only estimates.</p>
    <div class="links">
      <RouterLink v-if="!plan.input.starter" class="link flush" to="/race">Race day pace and food</RouterLink>
      <button class="link flush" @click="adding = true">Add to calendar</button>
    </div>
    <Attention v-for="w in warnings" :key="w">{{ w }}</Attention>
    <section v-for="w in weeks" :id="`week-${w.n}`" :key="w.n">
      <h2 :class="{ past: w.n < current }">
        <span>Week {{ w.n }}<span class="muted small">{{ shortDate(w.start) }}<template v-if="w.n === current">, this week</template></span></span>
        <span class="num">{{ w.done ? `${num(w.done)} of ` : '' }}{{ num(w.km) }} km</span>
      </h2>
      <p v-if="w.lift" class="lift">Strength: {{ w.lift }}</p>
      <div class="rows"><RunRow v-for="r in w.runs" :key="r.id" :run="r" /></div>
    </section>
  </main>
  <CalendarSheet v-if="adding" @close="adding = false" />
  <Sheet v-if="easing" title="Ease off from today" @close="easing = false">
    <p>For when you’re ill, sore or worn out. You can undo it.</p>
    <div class="field">For how long<Segments v-model="days" label="For how long" :options="[3, 7, 14].map((d) => ({ value: d, label: `${d} days` }))" /></div>
    <div class="field">
      What to do
      <Segments v-model="how" label="What to do" :options="[{ value: 'easy', label: 'Easy and shorter' }, { value: 'rest', label: 'No running' }]" />
    </div>
    <p class="muted">
      {{ plan?.input.starter ? (how === 'easy' ? 'Your runs go back two steps, then build up again.' : 'Runs are skipped, then the plan builds up again.')
        : how === 'easy' ? 'Hard runs become easy, and every run is about 30% shorter.' : 'Runs are skipped, and long runs build back up from what you’ve really done.' }}
      If something hurts more as you run, stop and see a doctor or physio.
    </p>
    <template #foot><button class="btn main" @click="ease">Ease off for {{ days }} days</button></template>
  </Sheet>
</template>
<style scoped>
section { scroll-margin-top: var(--s3); }
section h2 { display: flex; align-items: baseline; justify-content: space-between; padding: var(--s3) 0 var(--s2); }
section h2 .small { font-weight: 400; margin-left: var(--s2); }
.links { display: flex; flex-wrap: wrap; gap: 0 var(--s4); }
.links > * { display: flex; align-items: center; }
.flush { justify-self: start; padding-left: 0; margin-left: 0; }
.lift { padding-bottom: var(--s2); }
.past { color: var(--muted); }
</style>
