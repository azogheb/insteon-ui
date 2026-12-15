<template>
  <q-page padding>
    <div v-if="!device" class="text-grey-6 q-pa-xl text-center">
      <q-icon name="search_off" size="48px" class="q-mb-sm" /><br />
      No device named <b>{{ name }}</b>.
      <div class="q-mt-md"><q-btn flat color="primary" icon="arrow_back" label="All devices" :to="{ name: 'devices' }" /></div>
    </div>

    <template v-else>
      <!-- header -->
      <div class="row items-center q-mb-md no-wrap">
        <q-btn flat round dense icon="arrow_back" :to="{ name: 'devices' }" class="q-mr-sm">
          <q-tooltip>All devices</q-tooltip>
        </q-btn>
        <q-avatar :color="isHubDevice ? 'grey-7' : 'primary'" text-color="white" :icon="deviceIcon(device.product, device.model)" size="46px" />
        <div class="q-ml-md col overflow-hidden">
          <div class="text-h5 text-weight-bold ellipsis" data-testid="device-title">{{ device.name }}</div>
          <div class="mono text-grey-8 ellipsis">
            {{ device.address }}<span v-if="device.product"> · {{ device.product }}</span>
            <span v-if="device.description" class="text-grey-6"> · {{ device.description }}</span>
          </div>
        </div>
        <div class="row q-gutter-xs items-center no-wrap">
          <q-chip v-if="summary.pending" dense color="amber-2" text-color="amber-10" icon="edit_note">{{ summary.pending }} unsynced</q-chip>
          <q-chip v-if="summary.incomplete" dense color="orange-2" text-color="orange-10" icon="warning">incomplete read</q-chip>
          <q-chip v-if="summary.hubIssues" dense clickable color="red-1" text-color="red-9" icon="router" data-testid="detail-hub-chip"
                  @click="$router.push({ name: 'hub' })">
            hub: {{ summary.hubIssues }} issue(s)<q-tooltip>Open Hub check to see and fix them</q-tooltip>
          </q-chip>
          <q-chip v-if="summary.noHubLink" dense color="amber-1" text-color="amber-10" icon="link_off">
            no hub link
            <q-tooltip>This device's link database has no record for the hub, so the hub can't hear it.</q-tooltip>
          </q-chip>
          <q-btn unelevated color="primary" icon="hub" label="Open in graph" class="q-ml-sm"
                 :to="{ name: 'links', query: { device: device.name } }" data-testid="open-graph" />
        </div>
      </div>

      <!-- device settings: live on the device, not part of the offline working copy -->
      <q-card v-if="settingsSupported" flat bordered class="q-mb-md" data-testid="device-settings">
        <q-card-section class="row items-center q-col-gutter-md q-py-sm">
          <div class="col-12 col-md-auto text-subtitle2 row items-center no-wrap">
            <q-icon name="tune" size="20px" color="grey-7" class="q-mr-xs" />Device settings
          </div>
          <div class="col-12 col-sm" style="min-width: 220px">
            <div class="row items-center text-caption no-wrap">
              <q-icon name="light_mode" size="16px" color="amber-8" class="q-mr-xs" />
              <span>{{ isKeypad(device.model) ? 'Button backlight' : 'Status LED' }} brightness</span>
              <q-space />
              <b v-if="led.known" data-testid="led-value">{{ led.pct }}%</b>
              <span v-else class="text-grey-6" data-testid="led-value">{{ led.loading ? 'reading…' : 'unknown' }}</span>
              <q-spinner v-if="led.saving" size="14px" color="primary" class="q-ml-xs" />
            </div>
            <q-slider v-model="led.pct" :min="0" :max="100" dense color="amber-8" label :label-value="`${led.pct}%`"
                      :disable="led.loading || led.saving" data-testid="led-slider" @change="saveLed" />
          </div>
          <div class="col-12 col-sm-auto">
            <q-toggle :model-value="keyBeep.on" dense color="deep-orange" :disable="keyBeep.loading || keyBeep.saving"
                      data-testid="keybeep-toggle" @update:model-value="saveKeyBeep">
              Beep on key press
              <span class="text-caption text-grey-6">({{ keyBeep.loading ? 'reading…' : keyBeep.known ? (keyBeep.on ? 'on' : 'off') : 'unknown' }})</span>
            </q-toggle>
          </div>
          <div class="col-auto">
            <q-btn flat round dense icon="refresh" color="grey-7" :loading="led.loading || keyBeep.loading"
                   data-testid="settings-refresh" @click="loadSettings">
              <q-tooltip>Read the settings from the device again</q-tooltip>
            </q-btn>
          </div>
        </q-card-section>
        <q-card-section class="q-pt-none text-caption text-grey-6">
          Applied to the device immediately (not part of Sync).
        </q-card-section>
      </q-card>

      <q-banner v-if="!summary.loaded" rounded class="bg-blue-1 text-blue-10 q-mb-md">
        <template #avatar><q-icon name="cloud_download" color="blue-8" /></template>
        This device's links haven't been read yet — use <b>Read</b> in the top bar to download them.
      </q-banner>

      <template v-else>
        <!-- summary tiles (click to filter) -->
        <div class="row q-col-gutter-sm q-mb-md">
          <div v-for="t in tiles" :key="t.key" class="col-6 col-sm-4 col-md">
            <q-card flat bordered class="tile cursor-pointer" :class="{ 'tile--active': activeTile === t.key, [`tile--${t.tone}`]: t.value > 0 }"
                    :data-testid="`tile-${t.key}`" @click="applyTile(t.key)">
              <q-card-section class="q-py-sm">
                <div class="text-caption text-grey-7">{{ t.label }}</div>
                <div class="text-h5 text-weight-bold">{{ t.value }}</div>
                <div class="text-caption text-grey-6 ellipsis">{{ t.hint }}</div>
              </q-card-section>
            </q-card>
          </div>
        </div>

        <!-- partners strip -->
        <div v-if="partnerList.length" class="row items-center q-gutter-xs q-mb-md">
          <span class="text-caption text-grey-7 q-mr-xs">Linked with</span>
          <q-chip v-for="p in partnerList" :key="p.name" dense clickable
                  :outline="filters.partner !== p.name"
                  :color="p.oneSided ? 'amber-8' : 'primary'" :text-color="filters.partner === p.name ? 'white' : (p.oneSided ? 'amber-10' : 'primary')"
                  :icon="p.oneSided ? 'warning' : undefined" data-testid="partner-chip"
                  @click="filters.partner = filters.partner === p.name ? null : p.name">
            {{ p.name }} · {{ p.count }}
            <q-tooltip v-if="p.oneSided">{{ p.oneSided }} one-sided link(s) with {{ p.name }}</q-tooltip>
          </q-chip>
        </div>

        <!-- filters -->
        <div class="row items-center q-gutter-sm q-mb-sm">
          <q-input v-model="filters.search" dense outlined clearable placeholder="Search device, group, scene…"
                   style="min-width: 260px" data-testid="link-search">
            <template #prepend><q-icon name="search" /></template>
          </q-input>
          <q-btn-toggle v-model="filters.direction" dense no-caps unelevated toggle-color="primary" color="grey-2" text-color="grey-8"
                        :options="[{ value: 'all', label: 'All' }, { value: 'ctrl', label: 'Controls' }, { value: 'resp', label: 'Controlled by' }]" />
          <q-toggle v-model="filters.oneSidedOnly" dense label="One-sided only" color="amber-8" />
          <q-toggle v-model="filters.pendingOnly" dense label="Unsynced only" color="amber-8" />
          <q-toggle v-model="filters.hideHub" dense label="Hide hub links" color="grey-7" />
          <q-space />
          <q-btn v-if="filtersActive" flat dense no-caps color="grey-7" icon="filter_alt_off" label="Clear filters" @click="resetFilters" />
          <q-btn outline dense no-caps color="grey-8" icon="download" label="Export CSV" :disable="!visibleRows.length"
                 data-testid="export-csv" @click="exportCsv" />
        </div>

        <!-- record-level editing (offline working copy; Sync writes to the device) -->
        <div class="row items-center q-gutter-sm q-mb-sm">
          <q-btn unelevated dense no-caps color="primary" icon="add_link" label="Add record" class="q-px-sm"
                 data-testid="add-record" @click="openAdd" />
          <q-space />
          <template v-if="summary.pending">
            <q-btn flat dense no-caps color="negative" icon="undo" :label="`Revert (${summary.pending})`"
                   :loading="reverting" data-testid="revert-device" @click="revertDevice" />
            <q-btn unelevated dense no-caps color="primary" icon="cloud_upload" class="q-px-sm"
                   :label="`Sync this device (${summary.pending})`" :disable="!store.editsEnabled"
                   :loading="syncing" data-testid="sync-device" @click="syncDevice">
              <q-tooltip v-if="!store.editsEnabled">Turn off Read-only in the top bar to write to the device</q-tooltip>
            </q-btn>
          </template>
        </div>

        <!-- links table -->
        <q-table :rows="visibleRows" :columns="columns" row-key="id" flat bordered dense
                 :pagination="{ rowsPerPage: 0, sortBy: 'other' }" hide-pagination data-testid="links-table"
                 no-data-label="No links match these filters">
          <template #body-cell-direction="props">
            <q-td :props="props">
              <span class="row items-center no-wrap" :data-direction="props.row.controller ? 'ctrl' : 'resp'">
                <q-icon :name="props.row.controller ? 'call_made' : 'call_received'" size="16px"
                        :style="{ color: props.row.controller ? '#6366f1' : '#14b8a6' }" class="q-mr-xs" />
                {{ props.row.direction }}
              </span>
            </q-td>
          </template>
          <template #body-cell-other="props">
            <q-td :props="props">
              <router-link v-if="props.row.otherKnown" :to="{ name: 'device', params: { name: props.row.other } }"
                           class="partner-link" data-testid="partner-link">{{ props.row.other }}</router-link>
              <span v-else class="mono text-grey-7">{{ props.row.otherAddr }} <q-badge color="grey-4" text-color="grey-8" label="unknown device" /></span>
              <q-icon v-if="props.row.hub" name="router" size="14px" color="grey-6" class="q-ml-xs"><q-tooltip>hub link</q-tooltip></q-icon>
            </q-td>
          </template>
          <template #body-cell-group="props">
            <q-td :props="props">
              <span :data-group="props.row.group">g{{ props.row.group }}</span><span v-if="props.row.scene" class="text-grey-7"> · “{{ props.row.scene }}”</span>
              <q-badge v-if="props.row.duplicate" color="orange-2" text-color="orange-10" label="duplicate" class="q-ml-xs" data-testid="dup-badge">
                <q-tooltip>{{ device.name }} holds this record (same device, group and role) more than once —
                  it wastes a link-database slot. Delete the extra one.</q-tooltip>
              </q-badge>
            </q-td>
          </template>
          <template #body-cell-level="props">
            <q-td :props="props">
              <template v-if="props.row.levelPct != null">
                <b>{{ props.row.levelPct }}%</b> · {{ props.row.ramp }}
                <span v-if="props.row.levelOn !== device.name" class="text-grey-6 text-caption"> on {{ props.row.levelOn }}</span>
              </template>
              <span v-else class="text-grey-5">—</span>
            </q-td>
          </template>
          <template #body-cell-both="props">
            <q-td :props="props">
              <span :data-both="props.row.both" data-testid="both">
                <q-icon :name="BOTH[props.row.both].icon" :color="BOTH[props.row.both].color" size="18px" />
                <span class="q-ml-xs" :class="`text-${BOTH[props.row.both].color}`">{{ BOTH[props.row.both].label }}</span>
                <q-tooltip max-width="320px">{{ props.row.bothText }}</q-tooltip>
              </span>
            </q-td>
          </template>
          <template #body-cell-status="props">
            <q-td :props="props">
              <q-badge v-if="props.row.status" :color="props.row.status === 'removed' ? 'red-2' : 'amber-2'"
                       :text-color="props.row.status === 'removed' ? 'red-10' : 'amber-10'"
                       :label="{ added: 'new', modified: 'edited', removed: 'removed' }[props.row.status]" />
              <span v-else class="text-grey-6">synced</span>
            </q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props" auto-width class="row-actions">
              <template v-if="props.row.status === 'removed'">
                <q-btn flat round dense size="sm" icon="restore" color="primary" data-testid="row-restore"
                       @click="restoreRow(props.row)"><q-tooltip>Restore this record</q-tooltip></q-btn>
              </template>
              <template v-else>
                <q-btn v-if="props.row.both === 'missing'" flat round dense size="sm" icon="build" color="amber-9"
                       data-testid="row-fix" @click="openFix(props.row)">
                  <q-tooltip>Add the missing record on {{ props.row.other }}</q-tooltip>
                </q-btn>
                <q-btn flat round dense size="sm" icon="edit" color="grey-8" data-testid="row-edit"
                       @click="openEdit(props.row)"><q-tooltip>Edit this record</q-tooltip></q-btn>
                <q-btn flat round dense size="sm" icon="delete" color="negative" data-testid="row-delete"
                       @click="deleteRow(props.row)"><q-tooltip>Delete this record</q-tooltip></q-btn>
              </template>
              <q-btn flat round dense size="sm" icon="hub" color="grey-6"
                     :to="{ name: 'links', query: { device: device.name } }">
                <q-tooltip>Open in graph</q-tooltip>
              </q-btn>
            </q-td>
          </template>
        </q-table>
        <div class="text-caption text-grey-6 q-mt-sm">
          {{ visibleRows.length }} of {{ rows.length }} link records ·
          a link works only when both devices hold a record for it (controller record on one,
          responder record on the other). Edits stay offline until you Sync this device.
        </div>
      </template>

      <RecordDialog v-model="dialog.open" :mode="dialog.mode" :device="dialog.device" :initial="dialog.initial"
                    :devices="store.devices" :scene-names="ctx.sceneNames" :partner-for="partnerForDialog"
                    :on-save="saveRecord" />
    </template>
  </q-page>
</template>

<script setup>
import { computed, reactive, ref, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { exportFile, useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'
import { deviceIcon, isKeypad, hasLeds, ledToPct, pctToLed } from '@/lib/insteon'
import { linkRows, deviceSummary, filterRows, partners, rowsToCsv, partnerOf } from '@/lib/links'
import RecordDialog from '@/components/RecordDialog.vue'

const store = useInsteonStore()
const route = useRoute()
const $q = useQuasar()

const name = computed(() => String(route.params.name))
const device = computed(() => store.devices.find((d) => d.name === name.value) || null)
const isHubDevice = computed(() => ['2413U', '2448A7', 'modem'].includes(device.value?.model))
const ctx = computed(() => ({
  devices: store.devices,
  aldbByName: store.aldbCache,
  sceneNames: store.sceneNames || {},
}))
const rows = computed(() => linkRows(name.value, ctx.value))
const summary = computed(() => deviceSummary(name.value, ctx.value))
const partnerList = computed(() => partners(rows.value))

const BOTH = {
  ok: { icon: 'check_circle', color: 'positive', label: 'both ends' },
  missing: { icon: 'warning', color: 'amber-9', label: 'one-sided' },
  unknown: { icon: 'help_outline', color: 'grey-6', label: 'unknown' },
  'n/a': { icon: 'remove', color: 'grey-5', label: 'n/a' },
}

const EMPTY = { search: '', direction: 'all', oneSidedOnly: false, pendingOnly: false, hideHub: false, partner: null }
const filters = reactive({ ...EMPTY })
const activeTile = ref('links')
const filtersActive = computed(() => Object.keys(EMPTY).some((k) => (filters[k] || EMPTY[k]) !== EMPTY[k]))
function resetFilters() { Object.assign(filters, EMPTY); activeTile.value = 'links' }
const visibleRows = computed(() => filterRows(rows.value, filters))

const tiles = computed(() => [
  { key: 'links', label: 'Links', value: summary.value.links, hint: 'records in this device', tone: 'plain' },
  { key: 'controls', label: 'Controls', value: summary.value.controls, hint: 'devices it controls', tone: 'plain' },
  { key: 'controlledBy', label: 'Controlled by', value: summary.value.controlledBy, hint: 'devices controlling it', tone: 'plain' },
  { key: 'oneSided', label: 'One-sided', value: summary.value.oneSided, hint: 'device links missing the other end', tone: 'warn' },
  { key: 'pending', label: 'Unsynced', value: summary.value.pending, hint: 'changes not written yet', tone: 'warn' },
])
function applyTile(key) {
  Object.assign(filters, EMPTY)
  activeTile.value = key
  if (key === 'controls') filters.direction = 'ctrl'
  if (key === 'controlledBy') filters.direction = 'resp'
  if (key === 'oneSided') { filters.oneSidedOnly = true; filters.hideHub = true } // hub: see Hub check
  if (key === 'pending') filters.pendingOnly = true
}

const columns = [
  { name: 'direction', label: 'Direction', field: 'direction', align: 'left', sortable: true },
  { name: 'other', label: 'Other device', field: 'other', align: 'left', sortable: true },
  { name: 'myButton', label: 'This button', field: 'myButton', align: 'left', sortable: true, format: (v) => v || '—' },
  { name: 'otherButton', label: 'Their button', field: 'otherButton', align: 'left', sortable: true, format: (v) => v || '—' },
  { name: 'group', label: 'Group / scene', field: 'group', align: 'left', sortable: true },
  { name: 'level', label: 'On-level · ramp', field: 'levelPct', align: 'left', sortable: true },
  { name: 'both', label: 'Both ends', field: 'both', align: 'left', sortable: true },
  { name: 'status', label: 'Status', field: (r) => r.status || '', align: 'left', sortable: true },
  { name: 'actions', label: '', field: 'id', align: 'right' },
]

function exportCsv() {
  const ok = exportFile(`${name.value.replace(/\s+/g, '-').toLowerCase()}-links.csv`, rowsToCsv(visibleRows.value), 'text/csv')
  if (ok !== true) $q.notify({ type: 'warning', message: 'Your browser blocked the download' })
}

// --- record-level editing (phase 4) ------------------------------------------
const dialog = reactive({ open: false, mode: 'add', device: '', initial: null })
const syncing = ref(false)
const reverting = ref(false)
// a responder record's identity includes its button (data3): keypads hold one per button
const keyOf = (row) => ({ address: row.otherAddr.toUpperCase(), group: row.group, is_controller: row.controller,
  ...(row.controller ? {} : { button: row.record.data[2] }) })
const partnerKey = (p) => ({ device: p.device, address: p.address, group: p.group, is_controller: p.is_controller,
  ...(p.is_controller ? {} : { button: p.data[2] }) })
const partnerForDialog = (key) => partnerOf(dialog.device, key, ctx.value)

function openAdd() {
  Object.assign(dialog, { open: true, mode: 'add', device: name.value, initial: null })
}
function openEdit(row) {
  Object.assign(dialog, { open: true, mode: 'edit', device: name.value, initial: { ...keyOf(row), data: [...row.record.data] } })
}
function openFix(row) {
  const p = partnerOf(name.value, keyOf(row), ctx.value)
  if (!p) return
  Object.assign(dialog, {
    open: true, mode: 'fix', device: p.device,
    initial: { address: p.address, group: p.group, is_controller: p.is_controller, data: p.data },
  })
}

async function reload(...names) {
  await Promise.all([...new Set(names.filter(Boolean))].map((n) => store.readAldb(n).catch(() => null)))
}

// one record (+ optionally its partner) — each call is an offline, revertable edit
async function saveRecord({ record, original, partner }) {
  const dev = dialog.device
  const oldPartner = original ? partnerOf(dev, original, ctx.value) : null
  await store.upsertRecord({ device: dev, ...record, original })
  const touched = [dev]
  if (partner) {
    const next = partnerOf(dev, record, ctx.value)
    if (dialog.mode === 'edit' && oldPartner?.exists) {
      // move the existing partner to the new key, keeping its data
      await store.removeLinkRecord(partnerKey(oldPartner))
      if (next) await store.upsertRecord({ device: next.device, address: next.address, group: next.group, is_controller: next.is_controller, data: oldPartner.data })
      touched.push(oldPartner.device)
    } else if (next && !next.exists) {
      await store.upsertRecord({ device: next.device, address: next.address, group: next.group, is_controller: next.is_controller, data: next.data })
    }
    if (next) touched.push(next.device)
  }
  await reload(...touched, name.value)
  $q.notify({ type: 'positive', message: dialog.mode === 'edit' ? 'Record updated (not synced yet)' : 'Record added (not synced yet)', timeout: 1500 })
}

function deleteRow(row) {
  const key = keyOf(row)
  const p = partnerOf(name.value, key, ctx.value)
  $q.dialog({
    title: 'Delete this record?',
    message: `${row.direction} ${row.other} · group ${row.group}. It is removed from ${name.value} on the next Sync.`,
    cancel: true,
    ok: { label: 'Delete', color: 'negative' },
    options: p?.exists ? { type: 'checkbox', model: ['partner'], items: [{ label: `Also delete the matching record on ${p.device}`, value: 'partner' }] } : undefined,
  }).onOk(async (opts) => {
    await store.removeLinkRecord({ device: name.value, ...key })
    if (p?.exists && Array.isArray(opts) && opts.includes('partner')) {
      await store.removeLinkRecord(partnerKey(p))
    }
    await reload(name.value, p?.device)
    $q.notify({ message: 'Record deleted (not synced yet)', timeout: 1500 })
  })
}

async function restoreRow(row) {
  await store.upsertRecord({ device: name.value, ...keyOf(row), data: [...row.record.data] })
  await reload(name.value)
}

async function syncDevice() {
  syncing.value = true
  try {
    const r = await store.writeDevice(name.value)
    const { writes = 0, expected = 0 } = r.detail || {}
    $q.notify(writes < expected
      ? { type: 'warning', timeout: 9000, message: `${name.value}: only ${writes}/${expected} change(s) applied — re-read the device and retry` }
      : { type: 'positive', message: `Synced ${name.value} — ${writes} record(s) written` })
  } catch { /* surfaced by global toast */ } finally { syncing.value = false }
}
function revertDevice() {
  $q.dialog({
    title: `Revert ${name.value}?`,
    message: `Discard ${summary.value.pending} unsynced change(s) on this device. The device itself is not touched.`,
    cancel: true, ok: { label: 'Revert', color: 'negative' },
  }).onOk(async () => {
    reverting.value = true
    try {
      await store.revertDevice(name.value)
      await reload(name.value)
    } finally { reverting.value = false }
  })
}

// --- device settings (docs/device_settings_design.md) --------------------------
const settingsSupported = computed(() => hasLeds(device.value?.model))
const led = reactive({ pct: 50, known: false, loading: false, saving: false })
const keyBeep = reactive({ on: false, known: false, loading: false, saving: false })
let settingsFor = null // ignore late answers for a device we navigated away from

async function loadSettings() {
  const n = name.value
  settingsFor = n
  Object.assign(led, { known: false, loading: true })
  Object.assign(keyBeep, { known: false, loading: true })
  const [l, k] = await Promise.allSettled([store.getLedBrightness(n), store.getKeyBeep(n)])
  if (settingsFor !== n) return
  led.loading = false
  keyBeep.loading = false
  if (l.status === 'fulfilled' && l.value?.level != null) Object.assign(led, { pct: ledToPct(l.value.level), known: true })
  if (k.status === 'fulfilled' && k.value?.on != null) Object.assign(keyBeep, { on: k.value.on, known: true })
}
async function saveLed(pct) {
  led.saving = true
  try {
    const r = await store.setLedBrightness(name.value, pctToLed(pct))
    if (r?.ok) {
      led.known = true
      $q.notify({ icon: 'light_mode', message: `${name.value}: LED brightness ${pct}%`, timeout: 1200 })
    } else {
      $q.notify({ type: 'warning', message: `${name.value} didn't acknowledge the change — try again` })
    }
  } catch { /* surfaced by global toast */ } finally { led.saving = false }
}
async function saveKeyBeep(on) {
  keyBeep.saving = true
  try {
    const r = await store.setKeyBeep(name.value, on)
    if (r?.detail?.ok) Object.assign(keyBeep, { on, known: true })
    else $q.notify({ type: 'warning', message: `${name.value} didn't acknowledge the change — try again` })
  } catch { /* surfaced by global toast */ } finally { keyBeep.saving = false }
}
watch([name, settingsSupported], ([, ok]) => { if (ok) loadSettings() }, { immediate: true })

// a different device (partner link) resets the filters; ?show=<tile> preselects one
watch(name, resetFilters)
if (route.query.show) applyTile(String(route.query.show))
onMounted(async () => {
  if (!store.devices.length) await store.loadDevices()
  store.loadSceneNames()
  await store.loadAllAldb().catch(() => {})
})
</script>

<style scoped>
.tile { transition: box-shadow 0.15s, border-color 0.15s; }
.tile:hover { box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08); }
.tile--active { border-color: #6366f1; box-shadow: 0 0 0 1px #6366f1 inset; }
.tile--warn .text-h5 { color: #b45309; }
.partner-link { color: #4f46e5; text-decoration: none; font-weight: 500; }
.partner-link:hover { text-decoration: underline; }
.row-actions { white-space: nowrap; }
</style>
