<script setup lang="ts">
import { computed, ref } from 'vue'
import { num, shortDate } from '../lib/days'

// Planned distance is the grey bar behind. What was run fills it from the bottom.
const props = defineProps<{ weeks: { n: number; start: string; km: number; done: number }[]; current: number }>()
const H = 140
const top = computed(() => {
  const most = Math.max(10, ...props.weeks.map((w) => Math.max(w.km, w.done)))
  return Math.ceil(most / 20) * 20
})
const picked = ref<number | null>(null)
const at = computed(() => props.weeks.find((w) => w.n === (picked.value ?? Math.max(1, props.current))) ?? props.weeks[props.weeks.length - 1])
const y = (km: number) => (km / top.value) * H
function key(ev: KeyboardEvent) {
  const dir = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0
  if (!dir) return
  ev.preventDefault()
  picked.value = Math.max(1, Math.min(props.weeks.length, at.value.n + dir))
}
</script>
<template>
  <figure>
    <figcaption aria-live="polite">
      <span class="muted">Week {{ at.n }}, {{ shortDate(at.start) }}</span>
      <span class="num"><i class="ran" />Run <b>{{ num(at.done) }} km</b></span>
      <span class="num"><i class="plan" />Planned <b>{{ num(at.km) }} km</b></span>
    </figcaption>
    <div
      class="plot"
      tabindex="0"
      role="group"
      aria-label="Distance each week. Use the left and right arrow keys to read each week."
      @keydown="key"
    >
      <div class="axis num" aria-hidden="true"><span>{{ top }}</span><span>{{ top / 2 }}</span><span>0</span></div>
      <div class="bars" :style="{ height: `${H}px` }" aria-hidden="true">
        <div
          v-for="w in weeks"
          :key="w.n"
          class="slot"
          :class="{ on: w.n === at.n }"
          @pointerdown="picked = w.n"
          @pointerenter="picked = w.n"
        >
          <span class="bar plan" :style="{ height: `${y(w.km)}px` }" />
          <span v-if="w.done" class="bar ran" :style="{ height: `${y(w.done)}px` }" />
        </div>
      </div>
      <span />
      <div class="names num" aria-hidden="true"><span v-for="w in weeks" :key="w.n">{{ weeks.length <= 12 || w.n % 2 ? w.n : '' }}</span></div>
    </div>
  </figure>
</template>
<style scoped>
figure { margin: 0; display: grid; gap: var(--s2); }
figcaption { display: flex; flex-wrap: wrap; gap: 2px var(--s4); }
figcaption b { font-weight: 600; }
i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; }
.plan { background: var(--press); }
.ran { background: var(--left); }
.plot { display: grid; grid-template-columns: auto 1fr; column-gap: var(--s2); font-size: var(--t1); color: var(--muted); touch-action: pan-y; }
.axis { display: flex; flex-direction: column; justify-content: space-between; text-align: right; margin: -8px 0; }
.bars, .names { display: flex; }
.bars {
  border-bottom: 1px solid var(--line);
  background: linear-gradient(var(--line) 1px, transparent 1px) 0 0 / 100% 50%;
}
.slot { flex: 1; position: relative; }
.slot.on { background: var(--panel); }
.bar { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); width: min(70%, 20px); border-radius: 3px 3px 0 0; }
.bar.ran { width: min(40%, 12px); }
.names span { flex: 1; text-align: center; padding-top: 4px; }
</style>
