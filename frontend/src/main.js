import { createApp } from 'vue'
import { Quasar, Notify, Dialog } from 'quasar'
import { createPinia } from 'pinia'

import '@quasar/extras/material-icons/material-icons.css'
import 'quasar/src/css/index.sass'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'
import './css/app.css'

import App from './App.vue'
import router from './router'

createApp(App)
  .use(Quasar, { plugins: { Notify, Dialog } })
  .use(createPinia())
  .use(router)
  .mount('#app')
