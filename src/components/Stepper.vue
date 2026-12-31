<script setup lang="ts">
import Icon from './Icon.vue'

const props = defineProps<{ label: string; text: string; steps: number[] }>()
const model = defineModel<number>({ required: true })
function step(dir: number) {
  const next = dir > 0 ? props.steps.find((s) => s > model.value) : props.steps.filter((s) => s < model.value).at(-1)
  if (next !== undefined) model.value = next
}
</script>
<template>
  <div class="stepper" role="group" :aria-label="label">
    <span class="grow">{{ label }}</span>
    <button
      type="button"
      class="btn"
      :disabled="model <= steps[0]"
      :aria-label="`Less, ${label.toLowerCase()}`"
      @click="step(-1)"
    >
      <Icon name="minus" />
    </button>
    <output class="num">{{ text }}</output>
    <button
      type="button"
      class="btn"
      :disabled="model >= steps[steps.length - 1]"
      :aria-label="`More, ${label.toLowerCase()}`"
      @click="step(1)"
    >
      <Icon name="plus" />
    </button>
  </div>
</template>
<style scoped>
.stepper { display: flex; align-items: center; gap: var(--s2); font-weight: 500; }
.btn { width: var(--tap); padding: 0; }
output { min-width: 76px; text-align: center; font-weight: 600; font-size: var(--t4); }
</style>
