<template>
  <q-layout view="hHh Lpr lFf">
    <q-header elevated>
      <q-toolbar>
        <q-btn flat dense round icon="menu" @click="drawer = !drawer" />
        <q-toolbar-title class="gt-xs">insteon-ui</q-toolbar-title>
        <q-space class="xs" />

        <q-btn flat dense no-caps icon="cloud_download" :label="phone ? undefined : 'Read'" :loading="reading" class="q-mr-xs"
               aria-label="Read" @click="readAll">
          <q-tooltip>Download all link databases from your devices</q-tooltip>
        </q-btn>
        <q-btn flat dense no-caps icon="cloud_upload" class="q-mr-xs" aria-label="Write" @click="openWrite">
          <span class="gt-xs">Write</span>
          <q-badge v-if="store.pendingDiff" color="orange" floating>{{ store.pendingDiff }}</q-badge>
          <q-tooltip>Review pending changes and push them to your devices</q-tooltip>
        </q-btn>
        <q-btn flat dense no-caps icon="undo" :label="phone ? undefined : 'Revert'" class="q-mr-sm" aria-label="Revert"
               :disable="!store.pendingDiff" :loading="reverting" @click="doRevertAll">
          <q-tooltip>Discard local changes and go back to the last configuration read from your devices</q-tooltip>
        </q-btn>
        <q-btn flat dense no-caps icon="add_link" :label="phone ? undefined : 'Link'" class="q-mr-sm" aria-label="Link"
               @click="openLinking">
          <q-tooltip>Put the hub in linking mode, then press the SET button on a device to link it</q-tooltip>
        </q-btn>

        <q-chip :icon="store.editsEnabled ? 'lock_open' : 'lock'"
                :color="store.editsEnabled ? 'warning' : 'white'"
                :text-color="store.editsEnabled ? 'white' : 'grey-9'" dense class="q-mr-sm" data-testid="readonly-chip">
          <span class="gt-xs">{{ store.editsEnabled ? 'Edits ON' : 'Read-only' }}</span>
          <q-toggle :model-value="store.editsEnabled" size="sm" color="white" dense class="q-ml-xs" @update:model-value="onToggleEdits" />
        </q-chip>
        <q-chip class="gt-xs" :color="store.wsConnected ? 'positive' : 'grey'" text-color="white" dense>{{ store.wsConnected ? 'live' : 'offline' }}</q-chip>
        <q-chip class="gt-xs" :color="store.status.connected ? 'positive' : 'negative'" text-color="white" dense>
          hub: {{ store.status.connected ? store.status.hub_kind : 'disconnected' }}
        </q-chip>
        <!-- phones: one dot for both (green = hub connected and live updates on) -->
        <q-icon class="xs" name="circle" size="14px" data-testid="status-dot"
                :color="store.status.connected && store.wsConnected ? 'positive' : 'negative'">
          <q-tooltip>{{ store.wsConnected ? 'live' : 'offline' }} · hub: {{ store.status.connected ? store.status.hub_kind : 'disconnected' }}</q-tooltip>
        </q-icon>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="drawer" show-if-above bordered>
      <q-list>
        <q-item-label header>Navigation</q-item-label>
        <q-item clickable :to="{ name: 'devices' }" exact>
          <q-item-section avatar><q-icon name="lightbulb" /></q-item-section><q-item-section>Devices</q-item-section>
        </q-item>
        <q-item clickable :to="{ name: 'links' }">
          <q-item-section avatar><q-icon name="hub" /></q-item-section><q-item-section>Link graph</q-item-section>
        </q-item>
        <q-item clickable :to="{ name: 'scenes' }">
          <q-item-section avatar><q-icon name="movie" /></q-item-section><q-item-section>Scenes</q-item-section>
        </q-item>
        <q-item clickable :to="{ name: 'hub' }">
          <q-item-section avatar><q-icon name="router" /></q-item-section><q-item-section>Hub check</q-item-section>
        </q-item>
        <q-item clickable :to="{ name: 'events' }">
          <q-item-section avatar><q-icon name="receipt_long" /></q-item-section><q-item-section>Event log</q-item-section>
        </q-item>
        <q-item clickable :to="{ name: 'settings' }">
          <q-item-section avatar><q-icon name="settings" /></q-item-section><q-item-section>Settings</q-item-section>
        </q-item>
      </q-list>
    </q-drawer>

    <q-page-container><router-view /></q-page-container>

    <!-- global progress bar with ETA -->
    <q-dialog :model-value="!!store.progress" seamless position="bottom">
      <q-card v-if="store.progress" style="width: 520px; max-width: 92vw">
        <q-card-section class="row items-center q-pb-xs">
          <q-icon :name="store.progress.op === 'read' ? 'cloud_download' : 'cloud_upload'" color="primary" class="q-mr-sm" />
          <div class="text-subtitle2">
            {{ store.progress.op === 'read' ? 'Reading link databases' : 'Writing to devices' }}
            <span v-if="store.progress.device" class="text-grey-7"> · {{ store.progress.device }}</span>
          </div>
          <q-space />
          <div class="text-caption text-grey-7">
            {{ store.progress.current }}/{{ store.progress.total }}
            <span v-if="store.progress.eta != null"> · ~{{ Math.ceil(store.progress.eta) }}s left</span>
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none">
          <q-linear-progress :value="progressValue" color="primary" size="12px" rounded stripe />
        </q-card-section>
      </q-card>
    </q-dialog>

    <!-- write / diff dialog -->
    <q-dialog v-model="writeDialog">
      <q-card style="min-width: 660px; max-width: 92vw">
        <q-card-section class="row items-center bg-primary text-white">
          <q-icon name="cloud_upload" class="q-mr-sm" />
          <div class="text-h6">Write changes to devices</div>
          <q-space />
          <q-badge color="white" text-color="primary">{{ diffRows.length }} change(s)</q-badge>
        </q-card-section>
        <q-banner v-if="!store.editsEnabled && diffRows.length" dense class="bg-orange-2 text-orange-10">
          <q-icon name="lock" /> Read-only is on — switch it off in the top bar to write to your devices.
        </q-banner>
        <q-card-section v-if="!diffRows.length" class="text-grey-7">No pending changes to write.</q-card-section>
        <q-card-section v-else class="q-pa-none" style="max-height: 60vh; overflow: auto">
          <q-markup-table flat dense square>
            <thead>
              <tr>
                <th class="text-left">Device</th><th>Change</th><th>Direction</th>
                <th class="text-left">Target</th><th>Group</th><th>On-level</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(r, i) in diffRows" :key="i">
                <td class="text-left">{{ r.device }}</td>
                <td><q-badge :color="actionColor(r.action)">{{ r.action }}</q-badge></td>
                <td>{{ r.controller ? 'controls' : 'responds' }}</td>
                <td class="text-left">{{ r.target || r.address }}</td>
                <td>{{ r.group }}</td>
                <td>
                  <span v-if="r.action === 'remove'">—</span>
                  <span v-else-if="r.action === 'modify'">{{ r.old_level }}% → {{ r.level }}%</span>
                  <span v-else>{{ r.level }}%</span>
                </td>
              </tr>
            </tbody>
          </q-markup-table>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Close" v-close-popup />
          <q-btn v-if="diffRows.length" flat color="negative" icon="undo"
                 label="Discard changes" @click="doRevertAll" />
          <q-btn v-if="diffRows.length" unelevated color="primary" icon="cloud_upload"
                 label="Write to devices" :disable="!store.editsEnabled" @click="doWrite" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <!-- hub linking-mode dialog -->
    <q-dialog v-model="linkDialog" persistent>
      <q-card style="min-width: 460px; max-width: 92vw">
        <q-card-section class="row items-center bg-primary text-white">
          <q-icon name="add_link" class="q-mr-sm" />
          <div class="text-h6">Link a device to the hub</div>
        </q-card-section>

        <template v-if="!linking">
          <q-card-section class="text-body2">
            Use this to (re)link a device — the reliable way to fix a keypad the hub can no
            longer control. Choose how the hub should relate to the device, then press Start.
          </q-card-section>
          <q-card-section class="q-gutter-md">
            <q-select v-model="linkMode" :options="LINK_MODES" emit-value map-options outlined dense
                      label="Link type" />
            <q-input v-model.number="linkGroup" type="number" min="1" max="255" outlined dense
                     label="Group / button (1 = the load)" />
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat label="Cancel" v-close-popup />
            <q-btn unelevated color="primary" icon="sensors" label="Start linking mode"
                   :loading="linkBusy" @click="startLink" />
          </q-card-actions>
        </template>

        <template v-else>
          <q-card-section class="column items-center text-center q-py-lg">
            <q-spinner-radio color="primary" size="48px" class="q-mb-md" />
            <div class="text-subtitle1 text-weight-medium">Hub is in linking mode</div>
            <div class="text-body2 q-mt-sm" style="max-width: 340px">
              Now press &amp; hold the <b>SET button</b> on the device you want to link until it
              double-beeps. The hub will create the link automatically.
            </div>
            <div class="text-caption text-grey-6 q-mt-sm">Linking mode times out on its own after a few minutes.</div>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn unelevated color="grey-7" icon="stop" label="Stop / Done"
                   :loading="linkBusy" @click="stopLink" />
          </q-card-actions>
        </template>
      </q-card>
    </q-dialog>
  </q-layout>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'

// false: show-if-above still opens it on wide screens; phones start with it closed
const drawer = ref(false)
const store = useInsteonStore()
const $q = useQuasar()
const phone = computed(() => $q.screen.xs) // top bar: icon-only below 600px
const reading = ref(false)
const reverting = ref(false)
const writeDialog = ref(false)
const linkDialog = ref(false)
const linking = ref(false)
const linkBusy = ref(false)
const linkMode = ref('controller')
const linkGroup = ref(1)
const LINK_MODES = [
  { label: 'Hub controls the device (most common)', value: 'controller' },
  { label: 'Hub responds to the device', value: 'responder' },
  { label: 'Auto — let the device decide', value: 'auto' },
]
const diffRows = ref([])

const progressValue = computed(() => {
  const p = store.progress
  return p && p.total ? p.current / p.total : 0
})

async function readAll() {
  reading.value = true
  try {
    const r = await store.readAll()
    const devices = r.detail?.devices || []
    const bad = devices.filter((d) => d.error || d.sane === false)
    if (bad.length) {
      $q.notify({ type: 'warning', timeout: 8000,
        message: `${bad.length} device(s) read incomplete: ${bad.map((d) => d.name).join(', ')}`,
        actions: [{ label: 'Re-read them', color: 'white', handler: () => rereadIncomplete(bad.map((d) => d.name)) }] })
    } else {
      $q.notify({ type: 'positive', message: `Read ${devices.length} devices` })
    }
  } catch { /* failures are surfaced by the global toast in api.js */ } finally { reading.value = false }
}
async function rereadIncomplete(names) {
  let ok = 0
  for (const n of names) {
    try { const r = await store.readDevice(n); if (r.detail?.sane) ok++ } catch { /* keep going */ }
  }
  $q.notify({ type: 'positive', message: `Re-read done — ${ok}/${names.length} now complete` })
}
async function openWrite() {
  diffRows.value = await store.aldbDiff()
  writeDialog.value = true
}
async function doWrite() {
  writeDialog.value = false
  try {
    const r = await store.writeAll()
    const devices = r.detail?.devices || []
    const written = devices.reduce((s, d) => s + (d.writes || 0), 0)
    const partial = devices.filter((d) => (d.writes || 0) < (d.expected || 0))
    if (partial.length) {
      $q.notify({ type: 'warning', timeout: 9000,
        message: `Wrote ${written} record(s), but some changes didn't apply: `
          + partial.map((d) => `${d.name} ${d.writes}/${d.expected}`).join(', ')
          + '. Re-read those devices and try again.' })
    } else {
      $q.notify({ type: 'positive', message: `Changes written — ${written} record(s)` })
    }
  } catch { /* failures are surfaced by the global toast in api.js */ }
}
function actionColor(a) { return a === 'add' ? 'positive' : a === 'remove' ? 'negative' : 'warning' }

function openLinking() { linking.value = false; linkDialog.value = true }
async function startLink() {
  linkBusy.value = true
  try {
    const r = await store.startLinking(linkGroup.value, linkMode.value)
    if (r.detail?.ok) {
      linking.value = true
    } else {
      $q.notify({ type: 'warning', message: 'The hub did not enter linking mode — try again' })
    }
  } catch { /* surfaced by global toast */ } finally { linkBusy.value = false }
}
async function stopLink() {
  linkBusy.value = true
  try {
    await store.cancelLinking()
    $q.notify({ type: 'positive', message: 'Linking mode ended. Read the device to see the new link.' })
  } catch { /* surfaced by global toast */ } finally {
    linkBusy.value = false; linking.value = false; linkDialog.value = false
  }
}

function doRevertAll() {
  const n = store.pendingDiff
  $q.dialog({
    title: 'Discard local changes?',
    message: `This throws away ${n} un-written change(s) and restores the working copy `
      + 'to the last configuration read from your devices. Your devices are not touched.',
    cancel: true, ok: { label: 'Discard changes', color: 'negative' },
  }).onOk(async () => {
    reverting.value = true
    try {
      const r = await store.revertAll()
      writeDialog.value = false
      $q.notify({ type: 'positive', message: `Reverted — discarded ${r.detail?.discarded} change(s)` })
    } catch { /* failures are surfaced by the global toast in api.js */ } finally { reverting.value = false }
  })
}

function onToggleEdits(val) {
  // val = "edits enabled"; safe/read-only mode is the inverse
  const apply = () => store.setSafeMode(!val)
  if (val && store.status.hub_kind !== 'sim') {
    $q.dialog({
      title: 'Enable edits?',
      message: 'This lets the app write to the link database of your real devices. '
        + 'A backup is saved automatically before each change, but proceed carefully.',
      cancel: true, ok: { label: 'Enable edits', color: 'warning' },
    }).onOk(apply)
  } else {
    apply()
  }
}

onMounted(() => store.refreshDiff())
</script>
