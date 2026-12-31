<script setup lang="ts">
import { reactive, ref } from 'vue'
import type { Match } from '../lib/files'
import { dayDate, num, plural } from '../lib/days'
import { clock } from '../lib/pace'
import { inText, title } from '../lib/runs'
import { addRuns } from '../store'
import Sheet from './Sheet.vue'

const props = defineProps<{ matches: Match[]; note: string }>()
const emit = defineEmits<{ close: [] }>()
/** Each run counts as the planned one unless switched off. */
const list = reactive(props.matches.map((m) => ({ ...m, planned: !!m.run })))
const busy = ref(false)
async function save() {
  busy.value = true
  const ok = await addRuns(list.map((m) => ({ file: m.file, log: m.log, run: m.planned ? m.run : undefined })))
  busy.value = false
  if (ok) emit('close')
}
</script>
<template>
  <Sheet :title="`Add ${plural(list.length, 'run')}`" tall @close="emit('close')">
    <p v-if="note" class="muted">{{ note }}</p>
    <div class="rows">
      <component :is="m.run ? 'label' : 'div'" v-for="m in list" :key="m.file.began">
        <span class="grow">
          <span class="name num">{{ dayDate(m.file.date) }}, {{ num(m.file.km) }} km</span>
          <span class="muted small num">
            {{ clock(m.file.seconds / m.file.km) }} /km<template v-if="m.file.hr">, {{ m.file.hr }} bpm</template>
          </span>
          <span class="small">
            <template v-if="m.log">Adds time to the run you logged</template>
            <template v-else-if="m.run && m.planned">Counts as {{ inText(m.run) }}<!--
              --><template v-if="m.run.kind === 'test' && m.file.best5k">, 5K in {{ clock(m.file.best5k) }}</template></template>
            <template v-else>Extra run</template>
          </span>
        </span>
        <input
          v-if="m.run"
          v-model="m.planned"
          type="checkbox"
          class="switch"
          :aria-label="`Counts as ${title(m.run)}`"
        />
      </component>
    </div>
    <template #foot><button class="btn main" :disabled="busy" @click="save">Add {{ plural(list.length, 'run') }}</button></template>
  </Sheet>
</template>
<style scoped>
.name { font-weight: 600; }
</style>
