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

    <!-- search + needs-attention filter -->
    <div class="row items-center q-gutter-sm q-mb-md">
      <q-input v-model="search" dense outlined clearable placeholder="Search name, address, product…"
               style="min-width: 280px" data-testid="device-search">
        <template #prepend><q-icon name="search" /></template>
      </q-input>
      <q-toggle v-model="attentionOnly" dense color="amber-8" data-testid="attention-toggle"
                :label="`Needs attention (${attentionCount})`" />
      <q-space />
      <div class="text-caption text-grey-6">showing {{ visibleDevices.length }} of {{ store.devices.length }}</div>
    </div>

    <div class="row q-col-gutter-md">
      <div v-for="d in visibleDevices" :key="d.name" class="col-12 col-sm-6 col-md-4">
        <q-card flat bordered class="fit column" data-testid="device-card" :data-device="d.name">
          <q-card-section class="row items-center no-wrap">
            <q-avatar :color="iconColor(d)" text-color="white" :icon="deviceIcon(d.product, d.model)" size="42px" />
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

          <!-- link insights (from the offline working copy; no hardware traffic) -->
          <q-card-section class="q-pt-none q-pb-sm" data-testid="card-insights"
                          :data-controls="sum(d).controls" :data-controlled-by="sum(d).controlledBy"
                          :data-one-sided="sum(d).oneSided" :data-hub-issues="sum(d).hubIssues">
            <div v-if="!sum(d).loaded" class="text-caption text-grey-6">
              <q-icon name="cloud_download" size="14px" /> links not read yet
            </div>
            <div v-else class="row items-center q-gutter-xs">
              <q-chip dense square color="indigo-1" text-color="indigo-9" icon="call_made" class="q-ml-none">
                controls {{ sum(d).controls }}<q-tooltip>Distinct devices this one controls</q-tooltip>
              </q-chip>
              <q-chip dense square color="teal-1" text-color="teal-9" icon="call_received">
                controlled by {{ sum(d).controlledBy }}<q-tooltip>Distinct devices that control this one</q-tooltip>
              </q-chip>
              <q-chip v-if="sum(d).oneSided" dense square color="amber-2" text-color="amber-10" icon="warning" clickable
                      data-testid="chip-one-sided" @click="openDetails(d, 'oneSided')">
                {{ sum(d).oneSided }} one-sided<q-tooltip>Links missing the record on the other device — click to see them</q-tooltip>
              </q-chip>
              <q-chip v-if="sum(d).hubIssues" dense square clickable color="red-1" text-color="red-9" icon="router"
                      data-testid="chip-hub" @click="$router.push({ name: 'hub' })">
                hub: {{ sum(d).hubIssues }} issue(s)<q-tooltip>The hub doesn't fully hear or control this device — open Hub check</q-tooltip>
              </q-chip>
              <q-chip v-if="sum(d).pending" dense square color="amber-1" text-color="amber-10" icon="edit_note">
                {{ sum(d).pending }} unsynced
              </q-chip>
              <q-chip v-if="sum(d).noHubLink" dense square color="amber-1" text-color="amber-10" icon="link_off">
                no hub link<q-tooltip>No record for the hub in this device's link database</q-tooltip>
              </q-chip>
              <q-chip v-if="sum(d).incomplete" dense square color="orange-2" text-color="orange-10" icon="warning">incomplete read</q-chip>
            </div>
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
              <div v-for="b in KEYPAD_BUTTONS" :key="b.value" class="row items-center no-wrap q-py-xs"
                   data-testid="kp-button-row" :data-button="b.label">
                <q-icon name="crop_square" size="16px" color="grey-6" class="q-mr-sm" />
                <div class="col text-body2 ellipsis">
                  {{ b.label }}
                  <template v-if="b.value !== 1">
                    <router-link v-if="buttonScene(d, b)" class="scene-link text-caption q-ml-xs"
                                 :to="{ name: 'scenes', query: { scene: buttonScene(d, b).key } }">{{ buttonScene(d, b).title }}</router-link>
                    <span v-else class="text-caption text-grey-5 q-ml-xs">no scene</span>
                  </template>
                </div>
                <template v-if="b.value === 1">
                  <q-btn size="sm" dense unelevated color="positive" label="On" class="q-mr-xs" @click="on(d)" />
                  <q-btn size="sm" dense outline color="grey-7" label="Off" @click="off(d)" />
                </template>
                <template v-else>
                  <q-btn size="sm" dense unelevated color="positive" label="On" class="q-mr-xs" data-testid="kp-on"
                         :disable="!buttonMirror(d, b)" @click="runButton(d, b, true)" />
                  <q-btn size="sm" dense outline color="grey-7" label="Off" data-testid="kp-off"
                         :disable="!buttonMirror(d, b)" @click="runButton(d, b, false)" />
                  <q-tooltip v-if="!buttonMirror(d, b)" max-width="280px">
                    The app can only start scenes the hub controls. Use “Make runnable” on the Scenes page to add a hub copy of this button's scene.
                  </q-tooltip>
                  <q-tooltip v-else>Runs hub group {{ buttonMirror(d, b).group }} (same members as {{ b.label }})</q-tooltip>
                </template>
              </div>
              <div class="text-caption text-grey-5 q-mt-xs">Load switches the keypad's own load; A–D run their scene through the hub when it has a copy.</div>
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
            <q-btn unelevated dense color="primary" icon="table_rows" label="Details" class="q-px-sm"
                   :to="{ name: 'device', params: { name: d.name } }" data-testid="card-details" />
            <q-btn flat dense color="primary" icon="hub" label="Graph" :to="{ name: 'links', query: { device: d.name } }" />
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
import { useRouter } from 'vue-router'
import { KEYPAD_BUTTONS, levelToPct, deviceIcon } from '@/lib/insteon'
import { deviceSummary } from '@/lib/links'
import { deriveScenes, hubMirror } from '@/lib/scenes'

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
const router = useRouter()

// link insights per device (offline working copies, loaded on mount)
const linkCtx = computed(() => ({ devices: store.devices, aldbByName: store.aldbCache, sceneNames: store.sceneNames || {} }))
const summaries = computed(() => Object.fromEntries(store.devices.map((d) => [d.name, deviceSummary(d.name, linkCtx.value)])))
const sum = (d) => summaries.value[d.name] || { loaded: false }
const search = ref('')
const attentionOnly = ref(false)
const attentionCount = computed(() => store.devices.filter((d) => sum(d).attention).length)
const visibleDevices = computed(() => {
  const q = (search.value || '').trim().toLowerCase()
  return store.devices.filter((d) => {
    if (attentionOnly.value && !sum(d).attention) return false
    if (!q) return true
    return [d.name, d.address, d.product, d.description].filter(Boolean).join(' ').toLowerCase().includes(q)
  })
})
function openDetails(d, tile) {
  router.push({ name: 'device', params: { name: d.name }, query: tile ? { show: tile } : {} })
}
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

// keypad buttons A–D: their scene is (keypad address, button group). The app can
// only start it through a hub scene with the same members (its "mirror").
// (Before v0.4.0 these called scene_on(button) = an unrelated HUB group.)
const scenes = computed(() => deriveScenes(linkCtx.value))
const buttonScene = (d, b) => scenes.value.find((s) => s.controllerAddr === d.address.toUpperCase() && s.group === b.value) || null
const buttonMirror = (d, b) => { const s = buttonScene(d, b); return s ? hubMirror(s, scenes.value) : null }
async function runButton(d, b, turnOn) {
  const m = buttonMirror(d, b)
  if (!m) return
  if (turnOn) await store.sceneOn(m.group)
  else await store.sceneOff(m.group)
  $q.notify({ type: turnOn ? 'positive' : undefined, message: `${d.name} · ${b.label} scene ${turnOn ? 'on' : 'off'} (hub group ${m.group})`, timeout: 900 })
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

onMounted(async () => {
  // this page can mount before App.vue has fetched the device list (fresh load of
  // /devices), so make sure it's there before loading every working copy
  if (!store.devices.length) await store.loadDevices().catch(() => {})
  store.loadAllAldb().catch(() => {})
  store.loadSceneNames()
  refreshAll()
})
</script>

<style scoped>
.scene-link { color: #4f46e5; text-decoration: none; }
.scene-link:hover { text-decoration: underline; }
</style>
