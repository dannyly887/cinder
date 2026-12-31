<script setup lang="ts">
import { computed } from 'vue'
import type { PlannedRun } from '../types'
import { dayDate, num } from '../lib/days'
import { isHard, sizeText, title } from '../lib/runs'
import { logFor, today } from '../store'
import HardMark from './HardMark.vue'
import Icon from './Icon.vue'

const props = defineProps<{ run: PlannedRun }>()
const log = computed(() => logFor(props.run))
</script>
<template>
  <RouterLink :to="`/run/${run.id}`" class="run" :class="{ done: log, off: run.skipped, now: run.date === today }">
    <span class="grow">
      <span class="name">{{ title(run) }}</span>
      <span class="muted small">{{ dayDate(run.date) }}<template v-if="run.skipped">, skipped</template><HardMark v-else-if="isHard(run)" /></span>
    </span>
    <span class="num km">{{ log ? `${num(log.km)} km` : sizeText(run) }}</span>
    <Icon v-if="log" name="check" class="tick" /><Icon v-else name="right" class="muted" />
    <span v-if="log" class="sr">Done</span>
  </RouterLink>
</template>
<style scoped>
.name { font-weight: 600; font-size: var(--t4); }
.km { font-weight: 600; white-space: nowrap; }
.now { background: var(--panel); box-shadow: inset 4px 0 0 var(--act); }
.done { background: var(--done-bg); }
.tick { color: var(--done); }
.off .name, .off .km { color: var(--muted); text-decoration: line-through; }
</style>
