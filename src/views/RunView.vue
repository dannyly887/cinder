<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { Recipe } from '../types'
import { addDays, dayDate, longDate, monday, num, shortDate } from '../lib/days'
import { clash, move, tooLong } from '../lib/change'
import { clock } from '../lib/pace'
import { HARD_SHARE, raceDay, weekKm } from '../lib/plan'
import { hard, inText, isHard, metres, sizeText, title, why } from '../lib/runs'
import { changePlan, history, logFor, state, today } from '../store'
import { vBottomBar } from '../bottomBar'
import Attention from '../components/Attention.vue'
import HardMark from '../components/HardMark.vue'
import Icon from '../components/Icon.vue'
import LogSheet from '../components/LogSheet.vue'
import RunSteps from '../components/RunSteps.vue'
import Sheet from '../components/Sheet.vue'
import Stepper from '../components/Stepper.vue'

const props = defineProps<{ id: string }>()
const router = useRouter()
const plan = computed(() => state.plan)
const run = computed(() => state.plan?.runs.find((r) => r.id === props.id))
const log = computed(() => run.value && logFor(run.value))
const sheet = ref<'log' | 'move' | 'size' | null>(null)

/** This week and one either side, from today to two days before the race. */
const days = computed(() => {
  const r = run.value
  const p = state.plan
  if (!r || !p) return []
  const from = addDays(monday(r.date), -7)
  return Array.from({ length: 21 }, (_, i) => addDays(from, i))
    .filter((d) => d >= today.value && d >= p.input.start && d < addDays(raceDay(p.input), -1) && d !== r.date)
    .map((date) => {
      const other = p.runs.find((x) => x.date === date)
      const after = move(p.runs, r.id, date)
      const long = tooLong(after, r.id, history.value, today.value) ? 'A big jump from your longest recent run' : null
      return { date, other, after, warning: long ?? clash(p.runs, after), free: !other || !logFor(other) }
    })
    .filter((d) => d.free)
})
function moveTo(d: (typeof days.value)[number]) {
  sheet.value = null
  void changePlan({ runs: d.after }, `Moved to ${dayDate(d.date)}.`)
}
function skip(skipped: boolean) {
  const p = state.plan
  if (p) void changePlan({ runs: p.runs.map((r) => (r.id === props.id ? { ...r, skipped } : r)) }, skipped ? 'Run skipped.' : 'Run is back in the plan.')
}

const reps = ref(1)
const size = ref(1000)
const draft = computed(() => {
  const r = run.value
  if (!r?.recipe) return null
  const recipe: Recipe = { ...r.recipe, reps: reps.value, metres: size.value }
  return { ...r, ...hard(recipe) }
})
const tooHard = computed(() => {
  const d = draft.value
  if (!d || !state.plan) return 0
  const week = state.plan.runs.filter((r) => r.week === d.week && !r.skipped).map((r) => (r.id === d.id ? d : r))
  const part = week.reduce((a, r) => a + r.hardKm, 0) / weekKm(week)
  return part > HARD_SHARE + 0.001 ? Math.round(part * 100) : 0
})
const most = computed(() => {
  const d = draft.value
  if (!d || !state.plan) return null
  return tooLong(state.plan.runs.map((r) => (r.id === d.id ? d : r)), d.id, history.value, today.value)
})
const SIZES = [200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000]
function openSize() {
  const r = run.value?.recipe
  if (!r) return
  reps.value = r.reps
  size.value = r.metres
  sheet.value = 'size'
}
function build() {
  sheet.value = null
  void router.push(`/build/${props.id}`)
}
function resize() {
  const p = state.plan
  const d = draft.value
  if (p && d) void changePlan({ runs: p.runs.map((r) => (r.id === d.id ? d : r)) }, `Changed to ${title(d)}.`)
  sheet.value = null
}
</script>
<template>
  <main v-if="run && plan" class="page">
    <header class="top">
      <button class="iconbtn" aria-label="Back" @click="router.back()"><Icon name="back" /></button>
      <h1>{{ title(run) }}</h1>
      <b class="num km">{{ sizeText(run) }}</b>
    </header>
    <p>{{ longDate(run.date) }}<template v-if="run.skipped">, skipped</template><HardMark v-else-if="isHard(run)" /></p>
    <p v-if="log" class="logged num">
      <Icon name="check" />{{ shortDate(log.date) }}: {{ num(log.km) }} km<template v-if="log.seconds">, {{ log.kind === 'test' ? '5K in ' : '' }}{{ clock(log.seconds) }}</template>
    </p>
    <p class="muted">{{ why(run) }}</p>
    <RunSteps :run="run" :plan="plan" />
    <p v-if="!plan.basis && run.hardKm && run.kind !== 'test'" class="muted">You’ll get exact paces here once you log a 5K test.</p>
    <RouterLink v-if="run.kind === 'race' && !plan.input.starter" class="btn line" to="/race">Race day pace and food</RouterLink>
    <div v-if="!log && run.kind !== 'race'" class="acts">
      <template v-if="!run.skipped">
        <button v-if="days.length" class="btn line" @click="sheet = 'move'">Move</button>
        <button v-if="run.recipe" class="btn line" @click="openSize">Resize</button>
        <RouterLink v-else-if="run.kind !== 'walk'" class="btn line" :to="`/build/${run.id}`">Change</RouterLink>
        <button class="btn line" @click="skip(true)">Skip</button>
      </template>
      <button v-else class="btn line" @click="skip(false)">Put it back</button>
    </div>
  </main>
  <main v-else class="page">
    <header class="top"><h1>This run isn’t in your plan</h1></header>
    <RouterLink class="btn line" to="/plan">See the plan</RouterLink>
  </main>
  <div v-bottom-bar class="cta">
    <button
      v-if="run && !run.skipped"
      class="btn"
      :class="log || run.date > today ? 'grow' : 'main'"
      @click="sheet = 'log'"
    >
      {{ log ? 'Edit logged run' : 'Log this run' }}
    </button>
  </div>

  <LogSheet
    v-if="sheet === 'log'"
    :run="run"
    :log="log"
    @close="sheet = null"
  />
  <Sheet
    v-if="sheet === 'move' && run"
    :title="`Move from ${dayDate(run.date)}`"
    tall
    @close="sheet = null"
  >
    <div class="rows">
      <button v-for="d in days" :key="d.date" @click="moveTo(d)">
        <span class="grow">
          <span class="name">{{ dayDate(d.date) }}</span>
          <span class="muted small">{{ d.other ? `Swap with ${inText(d.other)}` : 'Free' }}<template v-if="d.warning">. {{ d.warning }}</template></span>
        </span>
      </button>
    </div>
  </Sheet>
  <Sheet v-if="sheet === 'size' && draft" title="Resize" @close="sheet = null">
    <Stepper
      v-model="reps"
      label="Repeats"
      :text="String(reps)"
      :steps="Array.from({ length: 20 }, (_, i) => i + 1)"
    />
    <Stepper
      v-model="size"
      label="Distance each"
      :text="metres(size)"
      :steps="SIZES"
    />
    <p class="num">{{ num(draft.km) }} km in all, {{ num(draft.hardKm) }} km of it hard.</p>
    <Attention v-if="tooHard">Hard running would be {{ tooHard }}% of this week. The plan aims for 20% or less.</Attention>
    <Attention v-if="most">That’s a big jump from your longest recent run. Keep it to {{ num(most) }} km or less.</Attention>
    <button class="link" @click="build">Change more than the size</button>
    <template #foot><button class="btn main" @click="resize">Change to {{ title(draft) }}</button></template>
  </Sheet>
</template>
<style scoped>
.km { font-size: var(--t5); font-weight: 600; white-space: nowrap; }
.acts { display: flex; gap: var(--s2); }
.acts .btn { flex: 1; padding: 0 var(--s2); }
.logged { display: flex; align-items: center; gap: var(--s2); color: var(--done); font-weight: 600; }
.name { font-weight: 600; }
</style>
