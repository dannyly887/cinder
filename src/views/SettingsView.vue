<script setup lang="ts">
import { computed, ref } from 'vue'
import { backup } from '../backup'
import { num, shortDate, today as dayOf } from '../lib/days'
import { clock, parseClock } from '../lib/pace'
import { GOALS } from '../lib/plan'
import { connect, copyFormat, coros, disconnect } from '../coros'
import { askInstall, installed, installPrompt, ios } from '../install'
import { changePlan, exportBackup, importBackup, logs, state, today } from '../store'
import Segments from '../components/Segments.vue'
import Sheet from '../components/Sheet.vue'
import TimeField from '../components/TimeField.vue'
import TimePicker from '../components/TimePicker.vue'
import Icon from '../components/Icon.vue'

const editing = ref<'goal' | 'recent' | null>(null)
const time = ref('')
const km = ref(5)
function open(what: 'goal' | 'recent') {
  const p = state.plan
  if (!p) return
  const seconds = what === 'goal' ? p.goalSeconds : p.basis?.seconds
  time.value = seconds ? clock(seconds) : ''
  km.value = p.basis?.km ?? 5
  editing.value = what
}
const seconds = computed(() => parseClock(time.value))
const distance = computed(() => (editing.value === 'goal' ? state.plan?.input.goalKm ?? 5 : km.value))
/** Faster than the world record, or slower than a walk, is a typing slip. */
const ok = computed(() => !!seconds.value && seconds.value / distance.value > 145 && seconds.value / distance.value < 900)
/** A goal can be taken away. A result can't, because the paces come from it. */
const none = computed(() => editing.value === 'goal' && !time.value)
function save() {
  if (editing.value === 'goal' && (ok.value || none.value)) {
    void changePlan({ goalSeconds: seconds.value }, none.value ? 'Goal time removed.' : 'Goal changed.')
    editing.value = null
    return
  }
  if (!ok.value || !seconds.value) return
  void changePlan({ basis: { km: km.value, seconds: seconds.value, date: today.value } }, 'Paces updated.')
  editing.value = null
}
const file = ref<HTMLInputElement>()
function pick() {
  const f = file.value?.files?.[0]
  if (f) void importBackup(f)
  if (file.value) file.value.value = ''
}
</script>
<template>
  <main class="page">
    <header class="top"><h1>Settings</h1></header>
    <template v-if="!installed">
      <h2>Put Cinder on your home screen</h2>
      <button v-if="installPrompt" class="btn main" @click="askInstall">Install Cinder</button>
      <p v-else-if="ios">In Safari, tap Share, then Add to Home Screen.</p>
      <p v-else>Open your browser menu and tap Install app or Add to Home screen.</p>
    </template>
    <template v-if="state.plan">
      <h2>Plan</h2>
      <div v-if="!state.plan.input.starter" class="rows">
        <button @click="open('goal')">
          <span class="grow"><span class="name">Goal time</span><span class="muted small">{{ GOALS[state.plan.input.goalKm].name }}</span></span>
          <b class="num">{{ state.plan.goalSeconds ? clock(state.plan.goalSeconds) : 'None' }}</b><Icon name="right" class="muted" />
        </button>
        <button @click="open('recent')">
          <span class="grow"><span class="name">Recent result</span><span class="muted small">Sets your easy, tempo and interval paces</span></span>
          <b class="num">{{ state.plan.basis ? `${num(state.plan.basis.km)} km in ${clock(state.plan.basis.seconds)}` : 'None' }}</b><Icon name="right" class="muted" />
        </button>
      </div>
      <div class="field">
        Strength days a week
        <Segments
          :model-value="state.plan.strength ?? 0"
          label="Strength days a week"
          :options="[0, 1, 2, 3].map((n) => ({ value: n, label: n ? String(n) : 'None' }))"
          @update:model-value="changePlan({ strength: $event }, 'Strength days changed.')"
        />
      </div>
    </template>
    <RouterLink class="btn line" to="/setup">{{ state.plan ? 'Make a new plan' : 'Make a plan' }}</RouterLink>
    <h2>COROS</h2>
    <template v-if="coros.on">
      <p>Connected. Sending workouts to the watch isn’t ready yet.</p>
      <p class="muted small">To help finish it, copy COROS’s workout format and send it to whoever gave you Cinder. It holds nothing about you.</p>
      <div class="pair">
        <button class="btn line" @click="copyFormat">Copy workout format</button>
        <button class="btn line" :disabled="coros.busy" @click="disconnect">Disconnect COROS</button>
      </div>
    </template>
    <template v-else>
      <p v-if="coros.needsSignIn">COROS signed you out. Connect again to carry on.</p>
      <button class="btn line" :disabled="coros.busy" @click="connect">{{ coros.busy ? 'Opening COROS' : 'Connect COROS' }}</button>
      <p class="muted small">
        You sign in on COROS’s own page. COROS gives full access, including health data. Cinder only uses your runs and training calendar.
        Your sign-in stays on this device.
      </p>
    </template>
    <h2>Backup</h2>
    <p class="muted">
      Your plan and {{ logs.length }} logged {{ logs.length === 1 ? 'run is' : 'runs are' }} only on this device.
      Save a copy before you clear your browser or change phones.
      <template v-if="backup.saved">Last saved {{ shortDate(dayOf(new Date(backup.saved))) }}.</template>
    </p>
    <div class="pair">
      <button class="btn" @click="exportBackup">Save a backup</button>
      <button class="btn line" @click="file?.click()">Add a backup</button>
    </div>
    <input
      ref="file"
      type="file"
      accept="application/json,.json"
      hidden
      @change="pick"
    />
  </main>
  <Sheet v-if="editing" :title="editing === 'goal' ? 'Goal time' : 'Recent result'" @close="editing = null">
    <div v-if="editing === 'recent'" class="field">
      Distance
      <Segments v-model="km" label="Distance" :options="[{ value: 5, label: '5K' }, { value: 10, label: '10K' }, { value: 21.0975, label: 'Half' }, { value: 42.195, label: 'Marathon' }]" />
    </div>
    <TimePicker
      v-if="editing === 'goal'"
      v-model="time"
      label="Time"
      :km="distance"
    />
    <TimeField
      v-else
      v-model="time"
      label="Time"
      placeholder="23:00"
    />
    <p v-if="ok && seconds" class="num muted">{{ clock(seconds / distance) }} /km</p>
    <p v-if="editing === 'recent'" class="muted">Use an all-out race or test, not an easy run.</p>
    <p v-if="time && !ok" class="small muted" role="status">
      {{ editing === 'recent' ? 'Check the time. It should look like 23:00 or 1:40:00.'
        : seconds ? 'That’s too fast or too slow for this distance.' : 'Choose the minutes too.' }}
    </p>
    <template #foot><button class="btn main" :disabled="!ok && !none" @click="save">Save</button></template>
  </Sheet>
</template>
<style scoped>
.name, b { font-weight: 600; }
</style>
