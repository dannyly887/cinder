import { answer } from './landing'
import { createApp } from 'vue'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import './style.css'
import './install'
import App from './App.vue'
import { start } from './coros'
import { router } from './router'
import { init } from './store'

void init().then(() => start(answer)).then(() => createApp(App).use(router).mount('#app'))
