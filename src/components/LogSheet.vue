<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Feel, Log, PlannedRun } from '../types'
import { dayDate, num } from '../lib/days'
import { clock, parseClock } from '../lib/pace'
import { inText, sizeText, title } from '../lib/runs'
import { logFor, removeLog, saveLog, state, toast, today } from '../store'
import Segments from './Segments.vue'
import Sheet from './Sheet.vue'
import TimeField from './TimeField.vue'

const props = defineProps<{ run?: PlannedRun; log?: Log }>()
const emit = defineEmits<{ close: [] }>()
const date = ref(props.log?.date ?? (props.run && props.run.date < today.value ? props.run.date : today.value))
const km = ref(num(props.log?.km ?? props.run?.km ?? 5))
const time = ref(props.log?.seconds ? clock(props.log.seconds) : '')
const feel = ref<Feel>(props.log?.feel ?? 'right')
const busy = ref(false)

const kmValue = computed(() => Number(km.value.replace(',', '.')))
/** The planned run on that day, when this one isn't tied to any yet. */
const near = computed(() => (props.run || props.log?.runId ? undefined
  : state.plan?.runs.find((r) => r.date === date.value && !r.skipped && !logFor(r))))
/** Counts as the planned run when it's about as long, unless someone says otherwise. */
const chosen = ref<boolean | null>(null)
const counts = computed({
  get: () => !!near.value && (chosen.value
    ?? (near.value.kind !== 'test' && Math.abs(kmValue.value - near.value.km) <= Math.max(1, near.value.km * 0.35))),
  set: (v) => { chosen.value = v },
})
const planned = computed(() => props.run ?? (counts.value ? near.value : undefined))
const kind = computed(() => (props.log?.runId ? props.log.kind : planned.value?.kind ?? props.log?.kind ?? 'easy'))
const isTest = computed(() => kind.value === 'test')
const seconds = computed(() => parseClock(time.value))
const pace = computed(() => (seconds.value && kmValue.value > 0 ? clock(seconds.value / (isTest.value ? 5 : kmValue.value)) : ''))
const error = computed(() => {
  if (!(kmValue.value > 0 && kmValue.value <= 200)) return 'Enter a distance in km.'
  if (time.value && !seconds.value) return 'Enter the time like 45:30 or 1:40:00.'
  if (isTest.value && !seconds.value) return 'Enter your 5K time. It sets your paces.'
  if (!date.value || date.value > today.value) return 'Pick today or an earlier day.'
  return ''
})
async function save() {
  if (error.value || busy.value) return
  busy.value = true
  const ok = await saveLog({
    id: props.log?.id ?? crypto.randomUUID(), date: date.value, km: kmValue.value, seconds: seconds.value, feel: feel.value,
    runId: props.log?.runId ?? planned.value?.id ?? null, kind: kind.value, hr: props.log?.hr, began: props.log?.began,
  })
  busy.value = false
  if (!ok) return
  toast('Run saved.')
  emit('close')
}
function remove() {
  if (props.log) void removeLog(props.log)
  emit('close')
}
</script>
<template>
  <Sheet :title="log ? 'Edit run' : run ? `Log ${inText(run)}` : 'Log an extra run'" @close="emit('close')">
    <p v-if="run && run.date > today" class="muted">Planned for {{ dayDate(run.date) }}. It will be logged on the day below.</p>
    <div class="pair">
      <label class="field">{{ isTest ? 'Total with warm-up, km' : 'Distance, km' }}<input v-model="km" inputmode="decimal" autocomplete="off" /></label>
      <TimeField v-model="time" :label="isTest ? 'Time for the 5K' : 'Time'" :placeholder="isTest ? '23:00' : 'Optional'" />
    </div>
    <p v-if="pace" class="num muted">{{ pace }} /km</p>
    <div class="field">
      How it felt
      <Segments v-model="feel" label="How it felt" :options="[{ value: 'easy', label: 'Easy' }, { value: 'right', label: 'About right' }, { value: 'hard', label: 'Too hard' }]" />
    </div>
    <label class="field">Day<input v-model="date" type="date" :max="today" /></label>
    <div v-if="near" class="rows">
      <label>
        <span class="grow">
          <span class="name">Count as the planned run</span>
          <span class="muted small">{{ title(near) }}, {{ sizeText(near) }}</span>
        </span>
        <input v-model="counts" type="checkbox" class="switch" />
      </label>
    </div>
    <button v-if="log" class="btn line danger" @click="remove">Delete run</button>
    <template #foot>
      <div class="grow stack">
        <p v-if="error" class="small muted" role="status">{{ error }}</p>
        <button class="btn main" :disabled="!!error || busy" @click="save">Save run</button>
      </div>
    </template>
  </Sheet>
</template>
<style scoped>
.name { font-weight: 600; }
</style>
