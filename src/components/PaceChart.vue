<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Day } from '../types'
import { daysBetween, shortDate } from '../lib/days'
import { clock } from '../lib/pace'

// Faster is higher, so getting fitter goes up.
const props = defineProps<{ points: { date: Day; pace: number }[] }>()
const box = ref<HTMLElement>()
const width = ref(340)
const H = 170
const PAD = { l: 40, r: 12, t: 12, b: 24 }
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => { width.value = Math.max(200, e.contentRect.width) })
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const picked = ref<number | null>(null)
const at = computed(() => Math.min(picked.value ?? Infinity, props.points.length - 1))
const ticks = computed(() => {
  const all = props.points.map((p) => p.pace)
  const step = [10, 15, 30, 60, 120].find((s) => (Math.max(...all) - Math.min(...all)) / s <= 3) ?? 300
  const lo = Math.floor(Math.min(...all) / step) * step
  const hi = Math.max(lo + step, Math.ceil(Math.max(...all) / step) * step)
  return Array.from({ length: (hi - lo) / step + 1 }, (_, i) => lo + i * step)
})
const span = computed(() => daysBetween(props.points[0].date, props.points[props.points.length - 1].date) || 1)
const x = (d: Day) => PAD.l + (daysBetween(props.points[0].date, d) / span.value) * (width.value - PAD.l - PAD.r)
const y = (v: number) => PAD.t + ((v - ticks.value[0]) / (ticks.value[ticks.value.length - 1] - ticks.value[0])) * (H - PAD.t - PAD.b)
const line = computed(() => props.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.pace).toFixed(1)}`).join(''))
function pick(ev: PointerEvent) {
  const px = ev.clientX - (box.value?.getBoundingClientRect().left ?? 0)
  picked.value = props.points.reduce((best, p, i) => (Math.abs(x(p.date) - px) < Math.abs(x(props.points[best].date) - px) ? i : best), 0)
}
function key(ev: KeyboardEvent) {
  const dir = ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0
  if (!dir) return
  ev.preventDefault()
  picked.value = Math.max(0, Math.min(props.points.length - 1, at.value + dir))
}
</script>
<template>
  <figure>
    <figcaption aria-live="polite"><span class="muted">{{ shortDate(points[at].date) }}</span> <b class="num">{{ clock(points[at].pace) }} /km</b></figcaption>
    <div
      ref="box"
      class="plot"
      tabindex="0"
      role="group"
      aria-label="Pace of each easy run. Use the left and right arrow keys to read each one."
      @pointerdown="pick"
      @pointermove="pick"
      @keydown="key"
    >
      <svg :width="width" :height="H" aria-hidden="true">
        <g v-for="t in ticks" :key="t">
          <line
            :x1="PAD.l"
            :x2="width - PAD.r"
            :y1="y(t)"
            :y2="y(t)"
            class="grid"
          />
          <text :x="PAD.l - 8" :y="y(t) + 4" text-anchor="end">{{ clock(t) }}</text>
        </g>
        <text :x="PAD.l" :y="H - 4">{{ shortDate(points[0].date) }}</text>
        <text :x="width - PAD.r" :y="H - 4" text-anchor="end">{{ shortDate(points[points.length - 1].date) }}</text>
        <line
          :x1="x(points[at].date)"
          :x2="x(points[at].date)"
          :y1="PAD.t"
          :y2="H - PAD.b"
          class="cross"
        />
        <path :d="line" />
        <circle :cx="x(points[at].date)" :cy="y(points[at].pace)" r="6" />
      </svg>
    </div>
  </figure>
</template>
<style scoped>
figure { margin: 0; display: grid; gap: var(--s1); }
b { font-weight: 600; margin-left: var(--s2); }
.plot { touch-action: pan-y; overflow: hidden; }
svg { display: block; }
text { font: 500 var(--t1) var(--text); fill: var(--muted); font-variant-numeric: tabular-nums; }
.grid { stroke: var(--line); }
.cross { stroke: var(--muted); }
path { fill: none; stroke: var(--left); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
circle { fill: var(--left); stroke: var(--bg); stroke-width: 2; }
</style>
