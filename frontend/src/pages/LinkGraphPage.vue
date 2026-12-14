<template>
  <q-page class="row no-wrap" style="height: calc(100vh - 50px)">
    <!-- left rail: configuring + available devices -->
    <div class="col-auto bg-white column" style="width: 250px; border-right: 1px solid #e2e8f0; overflow: auto">
      <div class="q-pa-md">
        <div class="text-caption text-grey-7">Configuring</div>
        <q-select v-model="selected" :options="deviceNames" dense outlined class="q-mt-xs" @update:model-value="load" />
        <div v-if="aldb && aldb.loaded" class="row items-center q-mt-xs">
          <div class="text-caption text-grey-7">{{ records.length }} links</div>
          <q-badge v-if="aldb.complete === false" color="orange" class="q-ml-xs">incomplete</q-badge>
          <q-space />
          <q-btn flat dense size="sm" icon="cloud_sync" :loading="rereading" @click="reread">
            <q-tooltip>Re-read this device from hardware (repairs incomplete reads)</q-tooltip>
          </q-btn>
          <q-btn flat dense size="sm" icon="biotech" color="deep-orange" :loading="diagnosing" @click="diagnose">
            <q-tooltip>Diagnose the ALDB read (see raw records + gaps)</q-tooltip>
          </q-btn>
          <q-btn v-if="hasSavedLayout" flat dense size="sm" icon="grid_off" color="grey-7" @click="resetLayout">
            <q-tooltip>Reset the saved graph layout for this device to the default</q-tooltip>
          </q-btn>
        </div>
        <q-banner v-else-if="aldb && !aldb.loaded" dense rounded class="bg-blue-1 text-blue-10 q-mt-xs" style="font-size: 12px">
          <template #avatar><q-icon name="cloud_download" color="blue-8" size="18px" /></template>
          Not loaded yet — click <b>Read</b> in the top bar to download links from your devices.
        </q-banner>
        <q-btn v-if="aldb && aldb.loaded" class="full-width q-mt-sm" size="sm"
               :color="aldb.pending ? 'primary' : 'grey-4'" :outline="!aldb.pending" unelevated
               :disable="!aldb.pending || !store.editsEnabled" :loading="syncing" icon="cloud_upload"
               :label="aldb.pending ? `Sync this device (${aldb.pending})` : 'No pending changes'"
               @click="syncDevice">
          <q-tooltip v-if="aldb.pending && !store.editsEnabled">Enable "Edits" in the top bar to write</q-tooltip>
        </q-btn>
        <q-btn v-if="aldb && aldb.loaded && aldb.pending" flat dense size="sm" class="full-width q-mt-xs"
               color="negative" icon="undo" :label="`Revert this device (${aldb.pending})`"
               :loading="reverting" @click="revertDevice">
          <q-tooltip>Discard this device's local changes and restore its last-read configuration</q-tooltip>
        </q-btn>
      </div>
      <q-separator />
      <div class="q-px-md q-pt-md text-caption text-grey-7">
        Available devices — drag onto the canvas (or click) to wire one up
      </div>
      <q-list dense class="q-pa-sm">
        <q-item v-for="d in palette" :key="d.name" class="palette-item" draggable="true"
                @dragstart="onDragStart($event, d)" @click="stage(d.name)">
          <q-item-section avatar><q-icon :name="iconFor(d.model)" color="primary" size="20px" /></q-item-section>
          <q-item-section>
            <q-item-label>{{ d.name }}</q-item-label>
            <q-item-label caption class="mono">{{ d.address }}</q-item-label>
          </q-item-section>
          <q-item-section side v-if="isLinked(d)"><q-icon name="link" color="teal" size="16px" /></q-item-section>
        </q-item>
      </q-list>
    </div>

    <!-- graph -->
    <div class="col graph-wrap relative-position" @drop="onDrop" @dragover.prevent @dragenter.prevent>
      <q-inner-loading :showing="loading" color="primary" label="Reading link database…" label-class="text-primary" />
      <VueFlow v-if="selected" :key="graphKey" :nodes="nodes" :edges="edges" :default-viewport="{ zoom: 0.85 }"
               fit-view-on-init @connect="onConnect" @edge-click="onEdgeClick" @node-drag-stop="onNodeDragStop"
               @node-click="onNodeClick" @pane-click="clearSel">
        <template #node-device="np"><DeviceNode :data="np.data" /></template>
        <Background pattern-color="#cbd5e1" :gap="18" />
        <Controls />
      </VueFlow>
      <div v-else class="flex flex-center text-grey-6 column" style="height: 100%">
        <q-icon name="hub" size="64px" class="q-mb-md" />
        <div>Pick a device to see what it's linked to</div>
      </div>
    </div>

    <!-- properties pane -->
    <div class="col-auto bg-white column" style="width: 330px; border-left: 1px solid #e2e8f0; overflow: auto">
      <div class="q-pa-md">
        <div v-if="!sel.type" class="text-grey-6 text-center q-mt-xl">
          <q-icon name="touch_app" size="40px" class="q-mb-sm" /><br />
          Select a device or link to see its properties
        </div>

        <template v-else-if="sel.type === 'node'">
          <div class="text-h6 text-weight-bold">{{ sel.node.data.label }}</div>
          <div class="mono q-mb-md">{{ sel.node.data.address }}</div>
          <div v-if="sel.node.data.model !== 'modem' && sel.node.data.model !== '2413U'" class="q-gutter-sm">
            <q-btn unelevated color="positive" icon="power_settings_new" label="On" @click="quickOn(sel.node.id)" />
            <q-btn outline color="grey-8" icon="power_off" label="Off" @click="quickOff(sel.node.id)" />
          </div>
          <q-btn v-if="sel.node.data.model !== 'modem' && sel.node.data.model !== '2413U'"
                 class="q-mt-sm full-width" flat color="deep-orange" icon="volume_up"
                 label="Beep to identify" :loading="beeping === sel.node.id" @click="beepDevice(sel.node.id)" />
          <q-item v-if="sel.node.data.model !== 'modem' && sel.node.data.model !== '2413U'"
                  tag="label" class="q-px-none q-mt-xs">
            <q-item-section>
              <q-item-label>Beep on key press</q-item-label>
              <q-item-label caption>
                {{ keyBeepLoading ? 'reading…' : keyBeepKnown ? (keyBeep ? 'on' : 'off') : 'unknown — toggle to set' }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-toggle :model-value="keyBeep" color="deep-orange"
                        :disable="keyBeepLoading || keyBeepBusy" @update:model-value="toggleKeyBeep" />
            </q-item-section>
          </q-item>
          <q-btn v-if="sel.node.id !== selected" class="q-mt-md full-width" color="primary" outline
                 icon="tune" label="Configure this device" @click="configure(sel.node.id)" />
          <q-btn v-if="sel.node.id !== selected" class="q-mt-sm full-width" color="negative" outline
                 icon="link_off" :label="`Remove all links to ${sel.node.data.label}`"
                 :loading="busy" @click="removeDeviceLinks" />
        </template>

        <template v-else>
          <div class="row items-center q-mb-sm">
            <q-icon :name="sel.edge.data.controller ? 'call_made' : 'call_received'"
                    :color="sel.edge.data.controller ? 'primary' : 'teal'" size="22px" class="q-mr-sm" />
            <div class="text-h6 text-weight-bold">{{ sel.edge.data.controller ? 'Controller link' : 'Responder link' }}</div>
          </div>
          <div class="text-body2 q-mb-sm">{{ sel.edge.data.summary }}</div>
          <q-chip dense square color="grey-3" text-color="grey-8" :label="`scene / group ${sel.edge.data.group}`" />
          <q-separator class="q-my-md" />
          <div class="text-caption text-grey-7">{{ sel.edge.data.desc }}</div>
          <template v-if="!sel.edge.data.controller">
            <div class="q-mt-md">
              <div class="row items-center"><span class="text-body2">Turns on to</span><q-space /><b>{{ edit.brightness }}%</b></div>
              <q-slider v-model="edit.brightness" :min="0" :max="100" color="primary" @change="applyLevel" />
            </div>
            <q-select v-model="edit.ramp" :options="RAMP_OPTIONS" emit-value map-options outlined dense
                      label="Ramp time" class="q-mt-sm" @update:model-value="applyLevel" />
          </template>
          <div v-else class="text-caption text-grey-6 q-mt-md">
            Brightness is stored on <b>{{ sel.edge.data.linked }}</b> — configure that device to change it.
          </div>
          <q-btn class="q-mt-lg full-width" color="negative" outline icon="link_off" label="Remove link"
                 :loading="busy" @click="unlink" />
        </template>
      </div>
    </div>

    <!-- diagnostics dialog -->
    <q-dialog v-model="diagDialog">
      <q-card style="min-width: 720px; max-width: 94vw">
        <q-card-section class="row items-center bg-deep-orange text-white">
          <q-icon name="biotech" class="q-mr-sm" />
          <div class="text-h6">ALDB diagnostic — {{ diag ? diag.device : selected }}</div>
          <q-space />
          <q-badge v-if="diag" :color="diag.complete ? 'green-4' : 'red-4'">{{ diag.complete ? 'complete' : 'INCOMPLETE' }}</q-badge>
          <q-badge v-else color="white" text-color="deep-orange">running…</q-badge>
        </q-card-section>

        <!-- live activity while an actual read runs -->
        <template v-if="diagnosing && !diag">
          <q-card-section class="row items-center">
            <q-spinner-gears color="deep-orange" size="30px" class="q-mr-md" />
            <div>
              <div class="text-subtitle2">{{ diagPhaseLabel }}</div>
              <div class="text-caption text-grey-7">
                {{ store.diagActivity.count }} record(s) streamed
                <span v-if="store.diagActivity.lastOffset">· last {{ store.diagActivity.lastOffset }}</span>
              </div>
            </div>
          </q-card-section>
          <q-linear-progress indeterminate color="deep-orange" />
          <q-card-section class="q-pa-none">
            <div ref="diagLogEl" class="diag-log mono">
              <div v-for="(l, i) in store.diagActivity.log" :key="i"
                   :class="{ 'text-negative': l.miss, 'text-weight-bold text-deep-orange': l.head }">{{ l.text }}</div>
              <div v-if="!store.diagActivity.log.length" class="text-grey-6">waiting for the device to respond…</div>
            </div>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat label="Close" v-close-popup />
          </q-card-actions>
        </template>

        <!-- interactive editor when we have data (from cache or a read) -->
        <template v-else-if="diag">
          <q-card-section class="row items-center q-col-gutter-md text-caption q-py-sm">
            <div class="col-auto"><b>{{ editRows.length }}</b> slots</div>
            <div class="col-auto">stop <b class="mono">{{ diag.stop_offset || '—' }}</b></div>
            <div class="col-auto">
              <b :class="diag.complete ? 'text-positive' : 'text-negative'">{{ diag.complete ? 'complete' : 'incomplete' }}</b>
            </div>
            <div v-if="diag.cached" class="col-auto text-grey-6"><q-icon name="bolt" size="13px" /> cached — Read to refresh</div>
            <q-space />
            <q-badge v-if="pendingSlotCount" color="orange">{{ pendingSlotCount }} pending</q-badge>
          </q-card-section>
          <q-banner v-if="!diag.complete" dense class="bg-orange-1 text-orange-10" style="font-size: 12px">
            <q-icon name="warning" /> This read is incomplete — Read the device fully before editing/writing.
          </q-banner>
          <q-banner dense class="bg-blue-1 text-blue-10" style="font-size: 12px">
            <q-icon name="drag_indicator" /> Drag a row by its handle onto another to swap the two records. Hub links are written first, the STOP record last.
          </q-banner>
          <q-separator />
          <q-card-section class="q-pa-none" style="max-height: 52vh; overflow: auto">
            <q-markup-table flat dense square>
              <thead>
                <tr><th></th><th class="text-left">Offset</th><th>Use</th><th>Dir</th><th>Group</th><th class="text-left">Target</th><th class="text-left">Data</th></tr>
              </thead>
              <tbody>
                <tr v-for="(r, i) in editRows" :key="r.offset"
                    :class="{ 'row-changed': rowChanged(r), 'row-drop': dropIdx === i }"
                    @dragover.prevent="dropIdx = i" @drop="onRowDrop(i)" @dragleave="dropIdx = null">
                  <td class="drag-handle" draggable="true" @dragstart="dragIdx = i" @dragend="dragIdx = null; dropIdx = null">
                    <q-icon name="drag_indicator" color="grey-6" />
                  </td>
                  <td class="text-left mono">{{ r.offset }}</td>
                  <td>{{ r.in_use ? '✓' : '·' }}</td>
                  <td :class="{ 'text-weight-bold text-deep-orange': !r.high_water }">
                    {{ !r.high_water ? 'STOP' : r.controller ? 'CTRL' : 'RESP' }}
                  </td>
                  <td>{{ r.group }}</td>
                  <td class="text-left mono" :class="{ 'text-primary text-weight-bold': isHub(r) }">{{ addrLabel(r.addr) }}</td>
                  <td class="text-left mono">{{ (r.data || []).join(' ') }}</td>
                </tr>
              </tbody>
            </q-markup-table>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat label="Close" v-close-popup />
            <q-btn v-if="pendingSlotCount" flat color="grey-7" icon="undo" label="Reset" @click="resetEdits" />
            <q-btn flat color="deep-orange" icon="cloud_download" label="Read from device"
                   :loading="diagnosing" @click="rereadDiag" />
            <q-btn unelevated color="primary" icon="save" :label="`Write ${pendingSlotCount} change(s)`"
                   :disable="!pendingSlotCount || !store.editsEnabled || !diag.complete"
                   :loading="writingSlots" @click="writeSlots">
              <q-tooltip v-if="pendingSlotCount && !store.editsEnabled">Enable "Edits" in the top bar to write</q-tooltip>
            </q-btn>
          </q-card-actions>
        </template>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { VueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { Controls } from '@vue-flow/controls'
import DeviceNode from '@/components/DeviceNode.vue'
import { useInsteonStore } from '@/stores/insteon'
import { activeRecords as activeRecs, buildDeviceNodes, buildLinkEdges, withNames } from '@/lib/graph'
import { RAMP_OPTIONS, parseGroup, parseButton, pctToLevel, levelToPct } from '@/lib/insteon'

const store = useInsteonStore()
const route = useRoute()
const $q = useQuasar()

const selected = ref(null)
const busy = ref(false)
const loading = ref(false)
const rereading = ref(false)
const syncing = ref(false)
const reverting = ref(false)
const beeping = ref(null)
const keyBeep = ref(false)
const keyBeepKnown = ref(false)
const keyBeepLoading = ref(false)
const keyBeepBusy = ref(false)
const diagLogEl = ref(null)
const diagPhaseLabel = computed(() => ({
  stream: 'Streaming ALDB records from the device…',
  walk: 'Walking the chain, peeking any gaps…',
  done: 'Finishing…',
}[store.diagActivity.phase] || 'Starting…'))
const diagnosing = ref(false)
const diagDialog = ref(false)
const diag = ref(null)
// interactive ALDB editor state
const editRows = ref([])
const origByOffset = ref({})
const dragIdx = ref(null)
const dropIdx = ref(null)
const writingSlots = ref(false)
const modemAddr = computed(() =>
  (store.devices.find((d) => d.model === '2413U' || d.model === 'modem')?.address || '').toUpperCase())
const isHub = (r) => String(r.addr).toUpperCase() === modemAddr.value
const rowChanged = (r) => {
  const o = origByOffset.value[r.offset]
  return !!o && (o.type !== r.type || o.group !== r.group
    || String(o.addr).toUpperCase() !== String(r.addr).toUpperCase()
    || JSON.stringify(o.data) !== JSON.stringify(r.data))
}
const pendingSlotCount = computed(() => editRows.value.filter(rowChanged).length)
const addrLabel = (addr) => (String(addr) === '00.00.00' ? '—' : (nameForAddr(addr) || addr))
const staged = reactive(new Set())

const deviceNames = computed(() => store.devices.map((d) => d.name))
const selectedModel = computed(() => store.deviceByName(selected.value)?.model)
const iconFor = (m) => ({ '2477D': 'lightbulb', '2477S': 'toggle_on', '2487S': 'dialpad', '2413U': 'router', modem: 'router' }[m] || 'device_hub')

const addrToName = computed(() => Object.fromEntries(store.devices.map((d) => [d.address.toUpperCase(), d.name])))
const modelByAddr = computed(() => Object.fromEntries(store.devices.map((d) => [d.address.toUpperCase(), d.model])))
const aldb = computed(() => (selected.value ? store.aldbCache[selected.value] : null))
const records = computed(() => withNames(activeRecs(aldb.value), addrToName.value))

// names/addresses of everything the selected device is linked to
const linkedNames = computed(() => new Set(records.value.map((r) => r.name)))

// only the selected device + its linked devices + anything staged from the palette
const visibleDevices = computed(() => {
  const sel = store.deviceByName(selected.value)
  if (!sel) return []
  const list = [sel]
  const seen = new Set([sel.name])
  const addDev = (name, address) => {
    if (seen.has(name)) return
    seen.add(name)
    list.push(store.devices.find((d) => d.name === name) || { name, address, model: 'generic' })
  }
  records.value.forEach((r) => addDev(r.name, r.addr))
  staged.forEach((name) => addDev(name))
  return list
})

const palette = computed(() => store.devices.filter((d) => d.name !== selected.value))
const isLinked = (d) => linkedNames.value.has(d.name)

// per-selected-device saved node layout (persisted so a redraw keeps the arrangement)
const LAYOUT_KEY = 'insteon-graph-layout'
function loadLayouts() {
  try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) || '{}') } catch { return {} }
}
const layouts = ref(loadLayouts())
const savedForSel = computed(() => layouts.value[selected.value] || {})
const hasSavedLayout = computed(() => Object.keys(savedForSel.value).length > 0)
const nodes = computed(() => buildDeviceNodes(selected.value, visibleDevices.value, savedForSel.value))
const edges = computed(() =>
  buildLinkEdges(selected.value, selectedModel.value, records.value, addrToName.value, modelByAddr.value))
function onNodeDragStop({ node }) {
  if (!selected.value || !node) return
  const sel = layouts.value[selected.value] || (layouts.value[selected.value] = {})
  sel[node.id] = { x: Math.round(node.position.x), y: Math.round(node.position.y) }
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layouts.value))
}
function resetLayout() {
  delete layouts.value[selected.value]
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layouts.value))
  clearSel(); load()
}
// remount the flow when the node/edge set changes so edges never arrive before their nodes
const graphKey = computed(() => `${selected.value}|${records.value.length}|${staged.size}|${visibleDevices.value.length}`)

async function load() {
  if (!selected.value) return
  clearSel()
  staged.clear()
  loading.value = true
  try {
    await store.readAldb(selected.value)
  } finally {
    loading.value = false
  }
}
function configure(name) { selected.value = name; load() }
async function syncDevice() {
  syncing.value = true
  try {
    const r = await store.writeDevice(selected.value)
    const { writes = 0, expected = 0 } = r.detail || {}
    if (writes < expected) {
      $q.notify({ type: 'warning', timeout: 9000,
        message: `${selected.value}: only ${writes}/${expected} change(s) applied — re-read the device and retry` })
    } else {
      $q.notify({ type: 'positive', message: `Synced ${selected.value} — ${writes} record(s) written` })
    }
  } catch { /* surfaced by global toast */ }
  finally { syncing.value = false }
}
function revertDevice() {
  const n = aldb.value?.pending || 0
  $q.dialog({
    title: `Revert ${selected.value}?`,
    message: `Discard ${n} un-written change(s) on this device and restore its last-read `
      + 'configuration. The device itself is not touched.',
    cancel: true, ok: { label: 'Revert', color: 'negative' },
  }).onOk(async () => {
    reverting.value = true
    try {
      const r = await store.revertDevice(selected.value)
      $q.notify({ type: 'positive', message: `Reverted ${selected.value} — discarded ${r.detail?.discarded} change(s)` })
    } catch { /* surfaced by global toast */ }
    finally { reverting.value = false }
  })
}
const nameForAddr = (addr) => addrToName.value[String(addr).toUpperCase()] || null
function setDiag(d) {
  diag.value = d
  editRows.value = (d.rows || []).map((r) => ({ ...r, data: [...(r.data || [])] }))
  origByOffset.value = Object.fromEntries(
    (d.rows || []).map((r) => [r.offset, { ...r, data: [...(r.data || [])] }]))
  dragIdx.value = null; dropIdx.value = null
}
async function diagnose() {
  diag.value = null
  diagDialog.value = true
  // show cached data instantly if we already have a full local read; only hit the
  // device when the user explicitly asks (Read from device / Run again).
  try {
    const cached = await store.aldbRows(selected.value)
    if (cached.loaded) {
      setDiag({ device: selected.value, complete: cached.complete, count: cached.count,
                stop_offset: cached.stop_offset, rows: cached.rows, cached: true })
      return
    }
  } catch { /* fall through to a read */ }
  await rereadDiag()
}
async function rereadDiag() {
  diag.value = null; diagnosing.value = true
  try {
    const r = await store.diagnose(selected.value)
    setDiag({ ...r, cached: false })
  } catch { if (!diag.value) diagDialog.value = false } finally { diagnosing.value = false }
}
function onRowDrop(targetIdx) {
  const src = dragIdx.value
  dropIdx.value = null
  if (src === null || src === targetIdx) return
  const rows = editRows.value.map((r) => ({ ...r }))
  const a = rows[src], b = rows[targetIdx]
  for (const k of ['type', 'in_use', 'controller', 'high_water', 'group', 'addr', 'data', 'source']) {
    const t = a[k]; a[k] = b[k]; b[k] = t
  }
  editRows.value = rows
  dragIdx.value = null
}
function resetEdits() { if (diag.value) setDiag(diag.value) }
async function writeSlots() {
  const slots = editRows.value.filter(rowChanged).map((r) => ({
    offset: r.offset, addr: r.addr, group: r.group, type: r.type, data: r.data,
  }))
  if (!slots.length) return
  writingSlots.value = true
  try {
    const res = await store.writeAldbSlots(selected.value, slots)
    const d = res.detail || {}
    if (d.failed?.length) {
      $q.notify({ type: 'warning', timeout: 8000,
        message: `Wrote ${d.written}/${d.expected}; ${d.failed.length} slot(s) failed (${d.failed.join(', ')}) — Write again to retry` })
    } else {
      $q.notify({ type: 'positive', message: `Wrote ${d.written} record(s) to ${selected.value}` })
    }
    const cached = await store.aldbRows(selected.value)
    if (cached.loaded) {
      setDiag({ device: selected.value, complete: cached.complete, count: cached.count,
                stop_offset: cached.stop_offset, rows: cached.rows, cached: true })
    }
    await store.readAldb(selected.value)  // keep the graph/working view roughly in sync
  } catch { /* surfaced by global toast */ } finally { writingSlots.value = false }
}
async function beepDevice(name) {
  beeping.value = name
  try {
    await store.beep(name)
    $q.notify({ icon: 'volume_up', message: `Beeped ${name}`, timeout: 900 })
  } catch { /* surfaced by global toast */ } finally { beeping.value = null }
}
async function reread() {
  rereading.value = true
  try {
    const r = await store.readDevice(selected.value)
    const { sane, links = 0 } = r.detail || {}
    $q.notify({ type: sane ? 'positive' : 'warning',
      message: sane ? `Re-read ${links} links` : `Still incomplete (${links} links) — try again` })
  } catch { /* surfaced by global toast in api.js */ }
  finally { rereading.value = false }
}

function stage(name) { if (name !== selected.value) staged.add(name) }
function onDragStart(ev, d) { ev.dataTransfer.setData('device', d.name); ev.dataTransfer.effectAllowed = 'move' }
function onDrop(ev) {
  const name = ev.dataTransfer.getData('device')
  if (name) stage(name)
}

// --- selection / properties ---
const sel = reactive({ type: null, node: null, edge: null })
const edit = reactive({ brightness: 100, ramp: 28 })
function clearSel() { sel.type = null; sel.node = null; sel.edge = null }
function onNodeClick({ node }) {
  sel.type = 'node'; sel.node = node; sel.edge = null
  keyBeep.value = false; keyBeepKnown.value = false
  const m = node.data.model
  if (m !== 'modem' && m !== '2413U') loadKeyBeep(node.id)
}
async function loadKeyBeep(name) {
  keyBeepLoading.value = true
  try {
    const r = await store.getKeyBeep(name)
    if (r.on !== null) { keyBeep.value = r.on; keyBeepKnown.value = true }
  } catch { /* surfaced by global toast */ } finally { keyBeepLoading.value = false }
}
async function toggleKeyBeep(on) {
  if (!sel.node) return
  keyBeepBusy.value = true
  try {
    const r = await store.setKeyBeep(sel.node.id, on)
    if (r.detail?.ok) { keyBeep.value = on; keyBeepKnown.value = true }
    $q.notify({ icon: 'volume_up', timeout: 900,
      message: `Beep on key press ${on ? 'enabled' : 'disabled'} for ${sel.node.id}` })
  } catch { /* surfaced by global toast */ } finally { keyBeepBusy.value = false }
}
function onEdgeClick({ edge }) {
  sel.type = 'edge'; sel.edge = edge; sel.node = null
  edit.brightness = levelToPct(edge.data.record.data[0]); edit.ramp = edge.data.record.data[1]
}
async function removeDeviceLinks() {
  busy.value = true
  try {
    await store.removeDeviceLinks({ device: selected.value, address: sel.node.data.address })
    $q.notify({ message: `Removed all links to ${sel.node.data.label}` })
    clearSel(); await load()
  } catch { /* surfaced by global toast */ }
  finally { busy.value = false }
}
async function quickOn(name) {
  const r = await store.deviceOn(name)
  $q.notify(r?.ok === false
    ? { type: 'warning', timeout: 5000, message: `${name} did not acknowledge — the command may not have applied (device unreachable or not linked to the hub)` }
    : { type: 'positive', message: `${name} on`, timeout: 800 })
}
async function quickOff(name) {
  const r = await store.deviceOff(name)
  $q.notify(r?.ok === false
    ? { type: 'warning', timeout: 5000, message: `${name} did not acknowledge — the command may not have applied (device unreachable or not linked to the hub)` }
    : { message: `${name} off`, timeout: 800 })
}

// --- create link by dragging output -> input ---
async function onConnect({ source, target, sourceHandle, targetHandle }) {
  if (source !== selected.value && target !== selected.value) {
    $q.notify({ type: 'warning', message: 'One end of a link must be the device you are configuring' })
    return
  }
  const group = parseGroup(sourceHandle)
  const button = parseButton(targetHandle)
  try {
    await store.link({ controller: source, responder: target, group, responder_data: [255, 28, button] })
    $q.notify({ type: 'positive', message: `Linked ${source} → ${target}` })
    await load()
  } catch { /* surfaced by global toast */ }
}

async function applyLevel() {
  try {
    await store.setLinkLevel({
      responder: selected.value, controller_address: sel.edge.data.addr, group: sel.edge.data.group,
      level: pctToLevel(edit.brightness), ramp: edit.ramp, button: sel.edge.data.record.data[2],
    })
    $q.notify({ type: 'positive', message: 'On-level updated', timeout: 900 })
    await load()
  } catch { /* surfaced by global toast */ }
}
async function unlink() {
  busy.value = true
  try {
    const d = sel.edge.data
    // single-sided removal keyed by address — works even if the other end is gone
    await store.removeLinkRecord({
      device: selected.value, address: d.addr, group: d.group, is_controller: d.controller,
    })
    $q.notify({ message: 'Link removed' })
    clearSel(); await load()
  } catch { /* surfaced by global toast */ }
  finally { busy.value = false }
}

watch(selected, clearSel)
// reload the graph when the working copy is reloaded elsewhere (e.g. a revert)
watch(() => store.dataVersion, () => { if (selected.value) { clearSel(); load() } })
// keep the live diagnostic log scrolled to the newest line
watch(() => store.diagActivity.log.length, () => {
  nextTick(() => { const el = diagLogEl.value; if (el) el.scrollTop = el.scrollHeight })
})
onMounted(async () => {
  if (!store.devices.length) await store.loadDevices()
  if (route.query.device) { selected.value = String(route.query.device); await load() }
})
</script>

<style scoped>
.diag-log {
  max-height: 42vh;
  overflow: auto;
  padding: 8px 14px;
  font-size: 12px;
  line-height: 1.55;
  background: #0f172a;
  color: #cbd5e1;
  white-space: pre-wrap;
}
.drag-handle { cursor: grab; width: 30px; text-align: center; }
.drag-handle:active { cursor: grabbing; }
.row-changed td { background: #ecfdf5; color: #047857; font-weight: 600; }
.row-drop td { box-shadow: inset 0 2px 0 0 #6366f1; }
</style>
