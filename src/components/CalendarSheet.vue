<script setup lang="ts">
import { computed, ref } from 'vue'
import { calendarRuns, toCalendar } from '../lib/calendar'
import { plural } from '../lib/days'
import { saveFile } from '../save'
import { logFor, state, toast, today } from '../store'
import Segments from './Segments.vue'
import Sheet from './Sheet.vue'

const emit = defineEmits<{ close: [] }>()
const time = ref('07:00')
const remind = ref(30)
const runs = computed(() => (state.plan ? calendarRuns(state.plan, today.value, (r) => !!logFor(r)) : []))
async function save() {
  if (!state.plan || !time.value) return
  const text = toCalendar(state.plan, runs.value, { time: time.value, remind: remind.value })
  if (!(await saveFile('cinder-runs.ics', 'text/calendar', text))) return
  toast('Calendar file saved. Open it to add your runs.')
  emit('close')
}
</script>
<template>
  <Sheet title="Add runs to your calendar" @close="emit('close')">
    <label class="field">When you usually run<input v-model="time" type="time" required /></label>
    <div class="field">
      Reminder
      <Segments
        v-model="remind"
        label="Reminder"
        :options="[{ value: 0, label: 'None' }, { value: 30, label: '30 min before' }, { value: 60, label: '1 hour before' }]"
      />
    </div>
    <p class="muted">
      Later changes here won’t reach your calendar. Save a new file after you change your plan, and delete the old runs if they show twice.
      A separate calendar makes that easier.
    </p>
    <template #foot>
      <button class="btn main" :disabled="!time || !runs.length" @click="save">Save {{ plural(runs.length, 'run') }}</button>
    </template>
  </Sheet>
</template>
