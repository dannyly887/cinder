import { createRouter, createWebHashHistory } from 'vue-router'
import { closeTopSheet, sheetOpen } from './sheets'
import { state } from './store'
import TodayView from './views/TodayView.vue'
import PlanView from './views/PlanView.vue'
import RunView from './views/RunView.vue'
import ProgressView from './views/ProgressView.vue'
import SettingsView from './views/SettingsView.vue'
import SetupView from './views/SetupView.vue'
import BuildView from './views/BuildView.vue'
import RaceView from './views/RaceView.vue'

// Must be added before the router's own listener.
let popping = false
window.addEventListener('popstate', () => {
  popping = true
  setTimeout(() => { popping = false })
})

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: TodayView, meta: { tab: 'today', needs: true } },
    { path: '/plan', component: PlanView, meta: { tab: 'plan', needs: true } },
    { path: '/run/:id', component: RunView, props: true, meta: { tab: 'plan', needs: true } },
    { path: '/progress', component: ProgressView, meta: { tab: 'progress' } },
    { path: '/settings', component: SettingsView, meta: { tab: 'settings' } },
    { path: '/race', component: RaceView, meta: { tab: 'plan', needs: true } },
    { path: '/build/:id?', component: BuildView, meta: { full: true, needs: true } },
    { path: '/setup', component: SetupView, meta: { full: true } },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

router.beforeEach((to) => {
  // The phone's back button closes an open sheet first.
  if (popping && sheetOpen()) {
    closeTopSheet()
    return false
  }
  if (to.meta.needs && !state.plan) return '/setup'
})
