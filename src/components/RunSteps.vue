<script setup lang="ts">
import { computed } from 'vue'
import type { Plan, PlannedRun, Step } from '../types'
import { metres } from '../lib/runs'
import { span } from '../lib/starter'
import { clock, outOfReach, target } from '../lib/pace'

const props = defineProps<{ run: PlannedRun; plan: Plan }>()
/** Goal pace steps, when the goal is too far off to train at. */
const held = computed(() => props.run.blocks.some((b) => b.steps.some((s) => s.effort === 'goal'))
  && !!outOfReach(props.plan.basis, props.plan.goalSeconds, props.plan.input.goalKm))
const far = (s: Step) => (s.seconds ? span(s.seconds) : metres(Math.round(s.km * 1000)))
</script>
<template>
  <ol class="rows">
    <template v-for="(b, i) in run.blocks" :key="i">
      <li v-if="b.times > 1" class="set">
        <b class="num times">{{ b.times }} ×</b>
        <ul class="grow">
          <li v-for="(s, j) in b.steps" :key="s.name" class="step">
            <span class="grow">
              <span class="name">{{ s.effort === 'strides' ? s.name : `${s.name} ${far(s)}` }}</span>
              <span class="muted small num">{{ target(s.effort, plan) }}<template v-if="j">, not after the last one</template></span>
            </span>
          </li>
        </ul>
      </li>
      <li v-for="s in b.times > 1 ? [] : b.steps" :key="s.name">
        <span class="grow"><span class="name">{{ s.name }}</span><span class="muted small num">{{ target(s.effort, plan) }}</span></span>
        <b class="num">{{ far(s) }}</b>
      </li>
    </template>
  </ol>
  <p v-if="held" class="muted">
    Goal pace here follows your latest result, because {{ clock(plan.goalSeconds ?? 0) }} is well ahead of it.
  </p>
</template>
<style scoped>
.name { font-weight: 600; }
.set { align-items: stretch; }
.times { align-self: center; min-width: 32px; font-size: var(--t4); }
.step { padding: var(--s2) 0 var(--s2) var(--s3); border-left: 3px solid var(--press); }
b { font-weight: 600; }
</style>
