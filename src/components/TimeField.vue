<script setup lang="ts">
import { typeClock } from '../lib/pace'

// Digits become a time as you type: 14000 is 1:40:00.
defineProps<{ label: string; placeholder?: string }>()
const model = defineModel<string>({ required: true })
function onInput(ev: Event) {
  const el = ev.target as HTMLInputElement
  model.value = typeClock(el.value)
  el.value = model.value
}
</script>
<template>
  <label class="field">
    {{ label }}
    <input
      :value="model"
      inputmode="numeric"
      autocomplete="off"
      :placeholder="placeholder"
      @input="onInput"
    />
  </label>
</template>
