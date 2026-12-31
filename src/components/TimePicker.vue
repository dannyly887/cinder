<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { clock, parseClock } from '../lib/pace'

// Chooses a time from lists, which phones show as their own wheels. The value is "1:40:00", or empty for none.
const props = defineProps<{ label: string; km: number }>()
const model = defineModel<string>({ required: true })
type Part = number | null
const h = ref<Part>(null)
const m = ref<Part>(null)
const s = ref<Part>(null)
/** Only the hours are chosen so far. It isn't a time yet, so the form won't accept it. */
const PARTIAL = '--:--'
watch(model, (text) => {
  if (text === PARTIAL) return
  const t = parseClock(text)
  ;[h.value, m.value, s.value] = t === null ? [null, null, null] : [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60]
}, { immediate: true })

const two = (n: number) => String(n).padStart(2, '0')
const count = (n: number) => Array.from({ length: n }, (_, i) => i)
/** Up to a slow walk, and whatever is already set. */
const hours = computed(() => count(Math.max(Math.floor((props.km * 900) / 3600), h.value ?? 0) + 1))
/** Every 5 seconds, and whatever is already set. */
const seconds = computed(() => count(60).filter((n) => n % 5 === 0 || n === s.value))
function changed() {
  if (m.value === null) {
    model.value = h.value === null ? '' : PARTIAL
    return
  }
  h.value ??= 0
  s.value ??= 0
  model.value = clock(h.value * 3600 + m.value * 60 + s.value)
}
function clear() {
  h.value = m.value = s.value = null
  model.value = ''
}
</script>
<template>
  <div class="field" role="group" :aria-label="label">
    <span class="head">{{ label }}<button
      v-if="model"
      type="button"
      class="link"
      @click="clear"
    >Clear</button></span>
    <div class="parts num">
      <label><select v-model="h" aria-label="Hours" @change="changed">
        <option :value="null" disabled>–</option>
        <option v-for="n in hours" :key="n" :value="n">{{ n }}</option>
      </select><span>hr</span></label>
      <label><select v-model="m" aria-label="Minutes" @change="changed">
        <option :value="null" disabled>–</option>
        <option v-for="n in 60" :key="n" :value="n - 1">{{ two(n - 1) }}</option>
      </select><span>min</span></label>
      <label><select v-model="s" aria-label="Seconds" @change="changed">
        <option :value="null" disabled>–</option>
        <option v-for="n in seconds" :key="n" :value="n">{{ two(n) }}</option>
      </select><span>sec</span></label>
    </div>
  </div>
</template>
<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; min-height: 24px; }
.head .link { padding: 0; min-height: 24px; position: relative; }
.head .link::after { content: ''; position: absolute; inset: -12px -8px; }
.parts { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s2); }
.parts label { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: var(--s1); font-weight: 400; color: var(--muted); }
select {
  width: 100%; min-width: 0; min-height: var(--tap); padding: 0 var(--s2); border: 0; border-radius: var(--r);
  background: var(--raised); color: var(--ink); font: inherit; font-size: var(--t4);
}
</style>
