<template>
  <q-page padding>
    <div class="text-h5 text-weight-bold q-mb-md">Settings</div>

    <!-- status banner -->
    <q-banner rounded class="q-mb-lg" :class="store.status.connected ? 'bg-positive text-white' : 'bg-grey-4 text-grey-9'">
      <template #avatar>
        <q-icon :name="store.status.connected ? 'cloud_done' : 'cloud_off'" size="28px" />
      </template>
      <div class="text-subtitle1">
        {{ store.status.connected ? `Connected — ${hub.kind}${hub.kind !== 'sim' ? ' @ ' + hub.host : ' (demo)'}`
                                   : 'Not connected to a hub' }}
      </div>
      <div class="text-caption">Hub address: {{ modemAddress }} · {{ store.status.devices }} devices</div>
      <template #action>
        <q-btn flat :color="store.status.connected ? 'white' : 'primary'" label="Reconnect" @click="reconnect" />
      </template>
    </q-banner>

    <div class="row q-col-gutter-lg">
      <!-- hub connection -->
      <div class="col-12 col-md-6">
        <q-card flat bordered>
          <q-card-section class="row items-center">
            <q-icon name="router" size="22px" class="q-mr-sm text-primary" />
            <div class="text-subtitle1 text-weight-medium">Hub connection</div>
          </q-card-section>
          <q-separator />
          <q-card-section>
            <div class="row q-col-gutter-md">
              <q-select class="col-12" v-model="hub.kind" outlined dense label="Hub type"
                        :options="hubKinds" emit-value map-options />
              <q-input class="col-8" v-model="hub.host" outlined dense label="Host / IP" :disable="hub.kind === 'sim'" />
              <q-input class="col-4" v-model.number="hub.port" type="number" outlined dense label="Port" :disable="hub.kind === 'sim'" />
              <template v-if="hub.kind === 'hub2014'">
                <q-input class="col-12" v-model.number="hub.poll_ms" type="number" outlined dense label="Poll interval (ms)" />
                <q-input class="col-6" v-model="hub.user" outlined dense label="Hub login" />
                <q-input class="col-6" v-model="hub.password" outlined dense label="Hub password" data-testid="hub-password"
                         :placeholder="passwordSet ? 'stored, leave blank to keep' : ''" :stack-label="passwordSet"
                         :type="showPw ? 'text' : 'password'">
                  <template #append>
                    <q-icon :name="showPw ? 'visibility_off' : 'visibility'" class="cursor-pointer" @click="showPw = !showPw" />
                  </template>
                </q-input>
                <div class="col-12 text-caption text-grey-6">
                  Login/password are on the back of the hub — not your Insteon website account.
                </div>
              </template>
            </div>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat color="grey-8" icon="search" label="Detect hub address" :loading="detecting" @click="detect" />
            <q-btn unelevated color="primary" icon="save" label="Save & connect" :loading="saving" @click="save" />
          </q-card-actions>
        </q-card>
      </div>

      <!-- backups -->
      <div class="col-12 col-md-6">
        <q-card flat bordered>
          <q-card-section class="row items-center">
            <q-icon name="backup" size="22px" class="q-mr-sm text-secondary" />
            <div class="text-subtitle1 text-weight-medium">Backups</div>
            <q-space />
            <q-btn unelevated color="secondary" size="sm" icon="save" label="Back up now" :loading="backingUp" @click="backup" />
          </q-card-section>
          <q-separator />
          <q-list separator>
            <q-item v-for="f in backups" :key="f">
              <q-item-section class="mono">{{ f }}</q-item-section>
              <q-item-section side>
                <q-btn flat dense color="primary" label="Restore modem" @click="restore(f)" />
              </q-item-section>
            </q-item>
            <q-item v-if="!backups.length"><q-item-section class="text-grey-6">No backups yet</q-item-section></q-item>
          </q-list>
        </q-card>
      </div>
    </div>
  </q-page>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import axios from 'axios'
import { useInsteonStore } from '@/stores/insteon'
import { api } from '@/api'

const store = useInsteonStore()
const $q = useQuasar()
const hub = reactive({ kind: 'sim', host: '', port: 25105, poll_ms: 1000, user: '', password: '' })
const modemAddress = ref('—')
const showPw = ref(false)
const saving = ref(false)
const detecting = ref(false)
const passwordSet = ref(false)
const backingUp = ref(false)
const backups = ref([])

const hubKinds = [
  { label: 'Insteon Hub 2014+ (2245)', value: 'hub2014' },
  { label: 'Legacy hub (pre-2014)', value: 'legacy' },
  { label: 'Simulator (demo, no hardware)', value: 'sim' },
]

async function loadConfig() {
  const cfg = await api.getConfig()
  // the server never sends the stored password, only whether one is set
  const { password_set: pwSet, ...rest } = cfg.hub || {}
  Object.assign(hub, rest, { password: '' })
  passwordSet.value = !!pwSet
  modemAddress.value = cfg.modem_address
}
async function save() {
  saving.value = true
  try {
    // a blank password field means "keep the stored one": don't send it
    const { password, ...rest } = hub
    await api.updateHub(password ? { ...rest, password } : rest)
    if (password) { passwordSet.value = true; hub.password = '' }
    await store.refreshStatus()
    $q.notify({ type: 'positive', message: 'Saved to config.yaml & reconnected' })
  } catch (e) {
    $q.notify({ type: 'negative', message: `Save failed: ${e}` })
  } finally {
    saving.value = false
  }
}
async function detect() {
  detecting.value = true
  try {
    const r = await api.detectModem()
    if (r.detail?.address) {
      modemAddress.value = r.detail.address
      $q.notify({ type: 'positive', message: `Hub address: ${r.detail.address}` })
    } else {
      $q.notify({ type: 'warning', message: 'No reply from hub' })
    }
  } finally {
    detecting.value = false
  }
}
async function reconnect() {
  await api.reconnect()
  await store.refreshStatus()
  $q.notify({ message: 'Reconnected' })
}
async function backup() {
  backingUp.value = true
  try {
    await axios.post('/api/backups')
    await loadBackups()
    $q.notify({ type: 'positive', message: 'Backup saved' })
  } finally {
    backingUp.value = false
  }
}
async function loadBackups() {
  backups.value = (await axios.get('/api/backups')).data
}
async function restore(f) {
  const r = (await axios.post(`/api/backups/${f}/restore-modem`)).data
  $q.notify({ type: 'positive', message: `Restored ${r.detail?.records_written} modem records` })
}

onMounted(async () => {
  await loadConfig()
  await loadBackups()
})
</script>
