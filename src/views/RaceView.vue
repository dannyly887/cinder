<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { daysBetween, longDate, num, plural } from '../lib/days'
import { clock, fitness, outOfReach, predict } from '../lib/pace'
import { GOALS, raceDay } from '../lib/plan'
import { fuel, splits } from '../lib/race'
import { state, today } from '../store'
import Icon from '../components/Icon.vue'

const router = useRouter()
const plan = computed(() => state.plan)
const km = computed(() => state.plan?.input.goalKm ?? 5)
const guess = computed(() => (state.plan?.basis ? predict(fitness(state.plan.basis), km.value) : null))
/** The likely time, when the goal is too far ahead to start at. */
const instead = computed(() => (state.plan ? outOfReach(state.plan.basis, state.plan.goalSeconds, km.value) : null))
const time = computed(() => instead.value ?? state.plan?.goalSeconds ?? guess.value)
const list = computed(() => (time.value ? splits(km.value, time.value) : []))
const food = computed(() => (time.value ? fuel(km.value, time.value) : null))
const left = computed(() => (state.plan ? daysBetween(today.value, raceDay(state.plan.input)) : 0))
</script>
<template>
  <main v-if="plan" class="page">
    <header class="top">
      <button class="iconbtn" aria-label="Back" @click="router.back()"><Icon name="back" /></button>
      <h1>{{ GOALS[km].name }} race day</h1>
    </header>
    <p>{{ longDate(raceDay(plan.input)) }}<template v-if="left > 0">, in {{ plural(left, 'day') }}</template></p>
    <template v-if="time && food">
      <h2>Pace</h2>
      <p class="num">
        For {{ clock(time) }}, start at {{ clock(list[0].pace) }} /km, then settle at {{ clock(list[list.length - 1].pace) }}.
        <template v-if="instead && plan.goalSeconds">Your goal is {{ clock(plan.goalSeconds) }}, but your latest result points to this, so start here.</template>
        <template v-else-if="plan.goalSeconds && guess && guess > plan.goalSeconds * 1.02">Your latest result points to {{ clock(guess) }}, so this would be a stretch.</template>
        <template v-else-if="!plan.goalSeconds">That’s what your latest result predicts.</template>
      </p>
      <table class="num">
        <thead><tr><th>km</th><th>Pace</th><th>Clock</th></tr></thead>
        <tbody>
          <tr v-for="s in list" :key="s.km" :class="{ five: s.km % 5 === 0 }"><td>{{ num(s.km) }}</td><td>{{ clock(s.pace) }}</td><td>{{ clock(s.at) }}</td></tr>
        </tbody>
      </table>
      <h2>Food and drink</h2>
      <p>{{ food.text }}</p>
      <ul v-if="food.gels.length" class="rows num"><li v-for="(g, i) in food.gels" :key="g"><b>Gel {{ i + 1 }}</b><span class="grow end">{{ g }}</span></li></ul>
      <p class="muted">Eat breakfast 2 to 3 hours before. Use only what you’ve already tried on long runs. Check how many carbs your gels have; these times count 25 g each.</p>
    </template>
    <p v-else class="muted">Set a goal time in Settings, or log a 5K test, to get km times.</p>
  </main>
</template>
<style scoped>
table { width: 100%; border-collapse: collapse; }
th { font-weight: 500; color: var(--muted); font-size: var(--t2); }
th, td { text-align: right; padding: 6px 0; border-bottom: 1px solid var(--line); }
th:first-child, td:first-child { text-align: left; }
.five td { font-weight: 600; background: var(--panel); }
b { font-weight: 600; }
.end { text-align: right; }
</style>
