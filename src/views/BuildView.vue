<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Effort } from '../types'
import { fromDraft, toDraft, type Draft } from '../lib/build'
import { clash, tooLong } from '../lib/change'
import { addDays, dayDate, monday, num } from '../lib/days'
import { HARD_SHARE, planWeek, raceDay, weekKm } from '../lib/plan'
import { inText, metres, title } from '../lib/runs'
import { changePlan, history, logFor, state, today } from '../store'
import { vBottomBar } from '../bottomBar'
import Attention from '../components/Attention.vue'
import Icon from '../components/Icon.vue'
import Stepper from '../components/Stepper.vue'

const router = useRouter()
const id = String(useRoute().params.id ?? '')
const existing = state.plan?.runs.find((r) => r.id === id)
const draft = reactive<Draft>(existing ? toDraft(existing) : {
  name: '', warm: 2, cool: 1, parts: [{ times: 4, metres: 1000, effort: 'interval', jog: 400 }],
})
const date = ref(existing?.date ?? (state.plan && state.plan.input.start > today.value ? state.plan.input.start : today.value))
const EFFORTS: { value: Effort; label: string }[] = [
  { value: 'easy', label: 'Easy' }, { value: 'goal', label: 'Goal pace' }, { value: 'tempo', label: 'Tempo' },
  { value: 'interval', label: 'Intervals' }, { value: 'max', label: 'All out' }, { value: 'strides', label: 'Strides' },
]
const METRES = [100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 1600, ...Array.from({ length: 81 }, (_, i) => 2000 + i * 500)]
const JOGS = [0, 100, 200, 300, 400, 500, 600, 800, 1000]
const ENDS = Array.from({ length: 13 }, (_, i) => i / 2)
const TIMES = Array.from({ length: 30 }, (_, i) => i + 1)

const last = computed(() => (state.plan ? addDays(raceDay(state.plan.input), -2) : ''))
const body = computed(() => fromDraft(draft))
/** The run already on that day, which this would replace. */
const other = computed(() => state.plan?.runs.find((r) => r.date === date.value && r.id !== id && !r.skipped))
const error = computed(() => {
  if (!date.value || date.value < today.value || date.value > last.value) return 'Pick a day from today to two days before your race.'
  if (other.value && logFor(other.value)) return 'You’ve already run on that day. Pick another.'
  if (!draft.parts.length) return 'Add at least one part.'
  return ''
})
const fresh = crypto.randomUUID()
const result = computed(() => {
  const p = state.plan
  if (!p || !date.value) return null
  const run = { id: existing?.id ?? fresh, date: date.value, week: planWeek(monday(p.input.start), date.value), skipped: undefined, ...body.value }
  const runs = [...p.runs.filter((r) => r.id !== run.id && r.id !== other.value?.id), run].sort((a, b) => a.date.localeCompare(b.date))
  return { run, runs }
})
const warnings = computed(() => {
  const p = state.plan
  const r = result.value
  if (!p || !r) return []
  const week = r.runs.filter((x) => x.week === r.run.week && !x.skipped)
  const part = week.reduce((a, x) => a + x.hardKm, 0) / weekKm(week)
  const most = tooLong(r.runs, r.run.id, history.value, today.value)
  return [
    most && `That’s a big jump from your longest recent run. Keep it to ${num(most)} km or less.`,
    r.run.hardKm && part > HARD_SHARE + 0.001 && `Hard running would be ${Math.round(part * 100)}% of that week. The plan aims for 20% or less.`,
    clash(p.runs, r.runs) && 'This puts two big runs on back-to-back days.',
  ].filter(Boolean) as string[]
})
async function save() {
  if (!result.value || error.value) return
  await changePlan({ runs: result.value.runs }, existing ? 'Workout changed.' : 'Workout added.')
  void router.replace(`/run/${result.value.run.id}`)
}
</script>
<template>
  <main v-if="state.plan" class="page">
    <header class="top">
      <button class="iconbtn" aria-label="Back" @click="router.back()"><Icon name="back" /></button>
      <h1>{{ existing ? 'Change workout' : 'New workout' }}</h1>
    </header>
    <div class="pair">
      <label class="field">Name<input
        v-model="draft.name"
        maxlength="40"
        placeholder="Optional"
        autocomplete="off"
      /></label>
      <label class="field">Day<input
        v-model="date"
        type="date"
        :min="today"
        :max="last"
      /></label>
    </div>
    <p v-if="other && !error" class="muted">Replaces {{ inText(other) }} on {{ dayDate(date) }}.</p>
    <Stepper
      v-model="draft.warm"
      label="Warm-up"
      :text="`${num(draft.warm)} km`"
      :steps="ENDS"
    />
    <section v-for="(p, i) in draft.parts" :key="i" class="part">
      <div class="pair ends">
        <label class="field">
          Part {{ i + 1 }}
          <select v-model="p.effort"><option v-for="e in EFFORTS" :key="e.value" :value="e.value">{{ e.label }}</option></select>
        </label>
        <button v-if="draft.parts.length > 1" class="btn line" @click="draft.parts.splice(i, 1)">Remove part {{ i + 1 }}</button>
      </div>
      <Stepper
        v-model="p.times"
        label="Repeats"
        :text="String(p.times)"
        :steps="TIMES"
      />
      <Stepper
        v-model="p.metres"
        label="Distance"
        :text="metres(p.metres)"
        :steps="METRES"
      />
      <Stepper
        v-if="p.times > 1"
        v-model="p.jog"
        label="Jog between"
        :text="p.jog ? metres(p.jog) : 'None'"
        :steps="JOGS"
      />
    </section>
    <button class="btn line" @click="draft.parts.push({ times: 1, metres: 2000, effort: 'easy', jog: 400 })">Add a part</button>
    <Stepper
      v-model="draft.cool"
      label="Cool-down"
      :text="`${num(draft.cool)} km`"
      :steps="ENDS"
    />
    <p class="num"><b>{{ num(body.km) }} km</b> in all<template v-if="body.hardKm">, {{ num(body.hardKm) }} km of it hard</template>.</p>
    <Attention v-for="w in warnings" :key="w">{{ w }}</Attention>
  </main>
  <div v-bottom-bar class="cta end">
    <div class="grow stack">
      <p v-if="error" class="small muted" role="status">{{ error }}</p>
      <button class="btn main" :disabled="!!error" @click="save">{{ existing ? 'Save changes' : `Add ${title(body) === 'Your workout' ? 'workout' : title(body)}` }}</button>
    </div>
  </div>
</template>
<style scoped>
.part { display: grid; gap: var(--s2); border-left: 3px solid var(--press); padding-left: var(--s3); }
.ends { align-items: end; }
.end { padding-bottom: calc(var(--s2) + var(--safe-b)); }
b { font-weight: 600; }
</style>
