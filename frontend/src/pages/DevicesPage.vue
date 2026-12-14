<template>
  <q-page padding>
    <div class="row items-center q-mb-lg">
      <div>
        <div class="text-h5 text-weight-bold">Devices</div>
        <div class="text-caption text-grey-7">{{ store.devices.length }} configured</div>
      </div>
      <q-space />
      <q-btn flat color="grey-8" icon="refresh" label="Read states" :loading="readingAll" @click="refreshAll" />
      <q-btn flat color="grey-8" icon="sync" label="Sync" :loading="syncing" class="q-ml-sm" @click="sync">
        <q-tooltip>Ping every device, refresh types, remove the ones that don't answer</q-tooltip>
      </q-btn>
      <q-btn color="primary" unelevated icon="travel_explore" label="Discover" :loading="discovering" class="q-ml-sm" @click="discover" />
      <q-btn color="primary" outline icon="add" label="Add manually" class="q-ml-sm" @click="showAdd = !showAdd" />
    </div>

    <q-slide-transition>
      <q-card v-show="showAdd" flat bordered class="q-mb-lg" style="max-width: 760px">
        <q-card-section class="text-subtitle2 text-weight-medium q-pb-none">Add a device</q-card-section>
        <q-card-section>
          <div class="row q-col-gutter-md items-center">
            <q-input class="col-12 col-sm" v-model="add.name" outlined dense label="Name (optional)" hide-bottom-space />
            <q-input class="col-12 col-sm" v-model="add.address" outlined dense label="Address" placeholder="AA.BB.CC"
                     hide-bottom-space :error="!!add.address && !addrValid" />
            <q-select class="col-8 col-sm-3" v-model="add.model" outlined dense label="Type" hide-bottom-space
                      :options="deviceModels" emit-value map-options />
            <div class="col-auto">
              <q-btn color="primary" unelevated icon="add" label="Add" :disable="!addrValid" @click="addDevice" />
            </div>
          </div>
        </q-card-section>
      </q-card>
    </q-slide-transition>

    <div class="row q-col-gutter-md">
      <div v-for="d in store.devices" :key="d.name" class="col-12 col-sm-6 col-md-4">
        <q-card flat bordered class="fit column">
          <q-card-section class="row items-center no-wrap">
            <q-avatar :color="iconColor(d)" text-color="white" :icon="iconFor(d.model)" size="42px" />
            <div class="q-ml-md col overflow-hidden">
              <div class="text-subtitle1 text-weight-medium cursor-pointer ellipsis">
                {{ d.name }}
                <q-icon name="edit" size="14px" color="grey-5" />
                <q-popup-edit :model-value="d.name" v-slot="scope" @save="(v) => rename(d.name, v)" buttons>
                  <q-input v-model="scope.value" dense autofocus @keyup.enter="scope.set" />
                </q-popup-edit>
              </div>
              <div class="mono ellipsis">{{ d.address }}<span v-if="d.product"> · {{ d.product }}</span></div>
              <div v-if="d.description" class="text-caption text-grey-6 ellipsis">{{ d.description }}</div>
            </div>
            <q-chip dense square clickable :label="modelLabel(d.model)" color="grey-3" text-color="grey-8" icon-right="expand_more">
              <q-tooltip>Change type</q-tooltip>
              <q-menu auto-close anchor="bottom right" self="top right">
                <q-list dense style="min-width: 150px">
                  <q-item v-for="m in deviceModels" :key="m.value" clickable @click="changeType(d, m.value)" :active="d.model === m.value">
                    <q-item-section>{{ m.label }}</q-item-section>
                  </q-item>
                </q-list>
              </q-menu>
            </q-chip>
          </q-card-section>

          <q-separator v-if="controllable(d)" />
          <q-card-section v-if="controllable(d)" class="col">
            <div class="row items-center q-mb-sm">
              <q-badge :color="stateColor(d)" :label="stateLabel(d)" />
              <q-space />
              <q-btn flat round dense size="sm" icon="refresh" :loading="reading[d.name]" @click="refresh(d)">
                <q-tooltip>Read current state</q-tooltip>
              </q-btn>
            </div>

            <!-- keypad: every button -->
            <template v-if="d.model === '2487S'">
              <div v-for="b in KEYPAD_BUTTONS" :key="b.value" class="row items-center q-py-xs">
                <q-icon name="crop_square" size="16px" color="grey-6" class="q-mr-sm" />
                <div class="col text-body2">{{ b.label }}</div>
                <q-btn size="sm" dense unelevated color="positive" label="On" class="q-mr-xs" @click="buttonOn(d, b)" />
                <q-btn size="sm" dense outline color="grey-7" label="Off" @click="buttonOff(d, b)" />
              </div>
              <div class="text-caption text-grey-5 q-mt-xs">A–D trigger their scene group; Load switches the main load.</div>
            </template>

            <!-- switch / dimmer -->
            <template v-else>
              <div class="row q-gutter-sm">
                <q-btn unelevated color="positive" icon="power_settings_new" label="On" @click="on(d)" />
                <q-btn outline color="grey-8" icon="power_off" label="Off" @click="off(d)" />
              </div>
              <div v-if="d.model === '2477D'" class="q-mt-md">
                <div class="row items-center">
                  <q-icon name="brightness_6" color="grey-6" class="q-mr-sm" />
                  <div class="text-caption text-grey-7">Brightness</div>
                  <q-space />
                  <div class="text-caption text-weight-medium">{{ levels[d.name] != null ? levels[d.name] + '%' : '—' }}</div>
                </div>
                <q-slider :model-value="levels[d.name] ?? 0" @change="(v) => setLevel(d, v)" :min="0" :max="100" color="primary" />
              </div>
            </template>
          </q-card-section>

          <q-separator />
          <q-card-actions>
            <q-btn flat dense color="primary" icon="hub" label="Links" :to="{ name: 'links', query: { device: d.name } }" />
            <q-space />
            <q-btn flat dense round color="negative" icon="delete" @click="removeDevice(d.name)" />
          </q-card-actions>
        </q-card>
      </div>
    </div>
  </q-page>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'
import { api } from '@/api'
import { KEYPAD_BUTTONS, levelToPct } from '@/lib/insteon'

const store = useInsteonStore()
const $q = useQuasar()
const discovering = ref(false)
const syncing = ref(false)
const readingAll = ref(false)
const levels = reactive({})   // name -> pct
const states = reactive({})   // name -> bool | undefined
const reading = reactive({})  // name -> bool
const showAdd = ref(false)
const add = reactive({ name: '', address: '', model: '2477D' })

const deviceModels = [
  { label: 'Dimmer (2477D)', value: '2477D' },
  { label: 'Switch (2477S)', value: '2477S' },
  { label: 'Keypad (2487S)', value: '2487S' },
  { label: 'Hub / PLM (2413U)', value: '2413U' },
]
const MODELS = { '2477D': 'Dimmer', '2477S': 'Switch', '2487S': 'Keypad', '2413U': 'Hub / PLM', modem: 'Hub / PLM', generic: 'Other' }
const modelLabel = (m) => MODELS[m] || m
const controllable = (d) => ['2477D', '2477S', '2487S'].includes(d.model)
const iconFor = (m) => ({ '2477D': 'lightbulb', '2477S': 'toggle_on', '2487S': 'dialpad', '2413U': 'router', modem: 'router' }[m] || 'device_hub')
const iconColor = (d) => (d.model === 'modem' || d.model === '2413U' ? 'grey-7' : 'primary')
const addrValid = computed(() => /^[0-9a-fA-F]{2}\.[0-9a-fA-F]{2}\.[0-9a-fA-F]{2}$/.test(add.address))

function stateColor(d) {
  const s = states[d.name]
  return s === undefined ? 'grey-4' : s ? 'positive' : 'grey-5'
}
function stateLabel(d) {
  const s = states[d.name]
  if (s === undefined) return 'state unknown'
  if (!s) return 'Off'
  return d.model === '2477D' && levels[d.name] != null ? `On · ${levels[d.name]}%` : 'On'
}

async function refresh(d) {
  reading[d.name] = true
  try {
    const s = await api.deviceStatus(d.name)
    if (s.level != null) { levels[d.name] = levelToPct(s.level); states[d.name] = s.on }
    else states[d.name] = undefined
  } catch { states[d.name] = undefined } finally { reading[d.name] = false }
}
async function refreshAll() {
  readingAll.value = true
  for (const d of store.devices) if (controllable(d)) await refresh(d)
  readingAll.value = false
}

async function on(d) { await store.deviceOn(d.name); states[d.name] = true; levels[d.name] = 100; $q.notify({ type: 'positive', message: `${d.name} on`, timeout: 700 }) }
async function off(d) { await store.deviceOff(d.name); states[d.name] = false; levels[d.name] = 0; $q.notify({ message: `${d.name} off`, timeout: 700 }) }
async function setLevel(d, pct) { levels[d.name] = pct; states[d.name] = pct > 0; await store.deviceOn(d.name, Math.round((pct / 100) * 255)) }

async function buttonOn(d, b) {
  if (b.value === 1) return on(d)
  await api.sceneOn(b.value)
  $q.notify({ type: 'positive', message: `${d.name} · ${b.label} scene on`, timeout: 700 })
}
async function buttonOff(d, b) {
  if (b.value === 1) return off(d)
  await api.sceneOff(b.value)
  $q.notify({ message: `${d.name} · ${b.label} scene off`, timeout: 700 })
}

async function addDevice() {
  try {
    await store.addDevice({ ...add })
    Object.assign(add, { name: '', address: '', model: '2477D' })
    showAdd.value = false
    $q.notify({ type: 'positive', message: 'Device added' })
  } catch (e) { $q.notify({ type: 'negative', message: String(e) }) }
}
async function rename(oldName, newName) {
  if (!newName || newName === oldName) return
  await store.renameDevice(oldName, newName)
  $q.notify({ type: 'positive', message: `Renamed to ${newName}` })
}
async function changeType(d, model) {
  if (model === d.model) return
  await store.addDevice({ name: d.name, address: d.address, model })
  $q.notify({ type: 'positive', message: `${d.name} → ${modelLabel(model)}` })
}
async function removeDevice(name) {
  await store.deleteDevice(name)
  $q.notify({ message: `Removed ${name} (config only — hardware untouched)` })
}
async function discover() {
  discovering.value = true
  try {
    const r = await store.autodiscover()
    const added = r.detail?.added || []
    $q.notify({ type: 'positive', message: added.length ? `Added ${added.length} device(s) from the hub` : 'No new devices found' })
  } catch (e) { $q.notify({ type: 'negative', message: String(e) }) } finally { discovering.value = false }
}
async function sync() {
  syncing.value = true
  try {
    const r = await store.syncDevices()
    const d = r.detail || {}
    const parts = []
    if (d.updated?.length) parts.push(`updated ${d.updated.length} type(s)`)
    if (d.removed?.length) parts.push(`removed ${d.removed.join(', ')}`)
    $q.notify({ type: 'positive', message: parts.length ? `Sync: ${parts.join('; ')}` : 'All devices up to date' })
  } catch (e) { $q.notify({ type: 'negative', message: String(e) }) } finally { syncing.value = false }
}

onMounted(() => { refreshAll() })
</script>
