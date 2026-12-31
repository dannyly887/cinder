<script setup lang="ts">
const PATHS: Record<string, string> = {
  watch: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M9.500 2h5',
  calendar: 'M4 6h16v14H4zM4 11h16M8 3v4M16 3v4',
  chart: 'M3 20h18M5 15l5-5 4 3 6-8',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  back: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  check: 'M4 12.500l5 5L20 6.500',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
}
defineProps<{ name: string }>()
</script>
<template>
  <svg
    class="icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  ><path :d="PATHS[name]" /></svg>
</template>
