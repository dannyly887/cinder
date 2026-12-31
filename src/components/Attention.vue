<script setup lang="ts">
defineProps<{ action?: string; other?: string }>()
defineEmits<{ act: []; other: [] }>()
</script>
<template>
  <div class="attention">
    <p><slot /></p>
    <div v-if="action" class="acts">
      <button class="link" @click="$emit('act')">{{ action }}</button>
      <button v-if="other" class="link quiet" @click="$emit('other')">{{ other }}</button>
    </div>
  </div>
</template>
<style scoped>
.attention { border-left: 4px solid var(--alert); padding-left: var(--s3); }
.acts { display: flex; gap: var(--s4); }
.link { padding: 0; }
.quiet { color: var(--muted); font-weight: 500; }
</style>
