<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Feel, Log, PlannedRun } from '../types'
import { dayDate, num } from '../lib/days'
import { clock, parseClock } from '../lib/pace'
import { inText } from '../lib/runs'
import { removeLog, saveLog, toast, today } from '../store'
import Segments from './Segments.vue'
import Sheet from './Sheet.vue'
import TimeField from './TimeField.vue'

const props = defineProps<{ run?: PlannedRun; log?: Log }>()
const emit = defineEmits<{ close: [] }>()
const kind = props.log?.kind ?? props.run?.kind ?? 'easy'
const isTest = kind === 'test'
const date = ref(props.log?.date ?? (props.run && props.run.date < today.value ? props.run.date : today.value))
const km = ref(num(props.log?.km ?? props.run?.km ?? 5))
const time = ref(props.log?.seconds ? clock(props.log.seconds) : '')
const feel = ref<Feel>(props.log?.feel ?? 'right')
const busy = ref(false)

const kmValue = computed(() => Number(km.value.replace(',', '.')))
const seconds = computed(() => parseClock(time.value))
const pace = computed(() => (seconds.value && kmValue.value > 0 ? clock(seconds.value / (isTest ? 5 : kmValue.value)) : ''))
const error = computed(() => {
  if (!(kmValue.value > 0 && kmValue.value <= 200)) return 'Enter a distance in km.'
  if (time.value && !seconds.value) return 'Enter the time like 45:30 or 1:40:00.'
  if (isTest && !seconds.value) return 'Enter your 5K time. It sets your paces.'
  if (!date.value || date.value > today.value) return 'Pick today or an earlier day.'
  return ''
})
async function save() {
  if (error.value || busy.value) return
  busy.value = true
  const ok = await saveLog({
    id: props.log?.id ?? crypto.randomUUID(), date: date.value, km: kmValue.value, seconds: seconds.value, feel: feel.value,
    runId: props.log?.runId ?? props.run?.id ?? null, kind, hr: props.log?.hr, began: props.log?.began,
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
    <button v-if="log" class="btn line danger" @click="remove">Delete run</button>
    <template #foot>
      <div class="grow stack">
        <p v-if="error" class="small muted" role="status">{{ error }}</p>
        <button class="btn main" :disabled="!!error || busy" @click="save">Save run</button>
      </div>
    </template>
  </Sheet>
</template>
