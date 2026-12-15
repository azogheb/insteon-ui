<template>
  <q-page padding>
    <div class="row items-center q-mb-md">
      <div>
        <div class="text-h5 text-weight-bold">Hub check</div>
        <div class="text-caption text-grey-7">
          The hub should <b>hear</b> every device (so it sees local button presses) and <b>control</b> every device (group 0).
          Each needs a record on both ends.
        </div>
      </div>
      <q-space />
      <q-btn unelevated color="primary" icon="auto_fix_high" label="Link everything to the hub" :disable="!withIssues.length"
             data-testid="hub-fix-all" @click="openFixAll" />
    </div>

    <q-banner v-if="!hub" rounded class="bg-orange-1 text-orange-10 q-mb-md">
      No hub (2413U / 2448A7) is configured, so there's nothing to check against.
    </q-banner>

    <q-banner v-if="store.pendingDiff" rounded class="bg-amber-1 text-amber-10 q-mb-md" data-testid="hub-pending">
      <template #avatar><q-icon name="edit_note" color="amber-9" /></template>
      {{ store.pendingDiff }} unsynced change(s) — this page shows the new configuration; the devices get it on Sync.
      Devices you can't reach right now will fail to sync and can be retried later.
      <template #action>
        <q-btn flat color="negative" icon="undo" label="Revert all" :loading="reverting" data-testid="hub-revert" @click="revertAll" />
        <q-btn unelevated color="primary" icon="cloud_upload" label="Sync all" :disable="!store.editsEnabled" :loading="syncing"
               data-testid="hub-sync" @click="syncAll">
          <q-tooltip v-if="!store.editsEnabled">Turn off Read-only in the top bar to write to the devices</q-tooltip>
        </q-btn>
      </template>
    </q-banner>

    <div class="row q-col-gutter-sm q-mb-md">
      <div class="col-6 col-sm-3"><q-card flat bordered><q-card-section class="q-py-sm">
        <div class="text-caption text-grey-7">Devices</div><div class="text-h5 text-weight-bold">{{ rows.length }}</div>
      </q-card-section></q-card></div>
      <div class="col-6 col-sm-3"><q-card flat bordered><q-card-section class="q-py-sm">
        <div class="text-caption text-grey-7">Fully linked</div>
        <div class="text-h5 text-weight-bold text-positive" data-testid="hub-ok-count">{{ rows.filter((r) => r.loaded && !r.issues).length }}</div>
      </q-card-section></q-card></div>
      <div class="col-6 col-sm-3"><q-card flat bordered><q-card-section class="q-py-sm">
        <div class="text-caption text-grey-7">With issues</div>
        <div class="text-h5 text-weight-bold" :class="withIssues.length ? 'text-amber-9' : ''" data-testid="hub-issue-count">{{ withIssues.length }}</div>
      </q-card-section></q-card></div>
      <div class="col-6 col-sm-3"><q-card flat bordered><q-card-section class="q-py-sm">
        <div class="text-caption text-grey-7">Not read yet</div><div class="text-h5 text-weight-bold text-grey-6">{{ rows.filter((r) => !r.loaded).length }}</div>
      </q-card-section></q-card></div>
    </div>

    <q-table :rows="rows" :columns="columns" row-key="name" flat bordered dense :pagination="{ rowsPerPage: 0 }" hide-pagination
             data-testid="hub-table">
      <template #body="props">
        <q-tr :props="props" data-testid="hub-row" :data-device="props.row.name" :data-issues="props.row.issues"
              :data-control="props.row.control">
          <q-td key="name" :props="props">
            <router-link :to="{ name: 'device', params: { name: props.row.name } }" class="dev-link">{{ props.row.name }}</router-link>
            <div class="mono text-caption text-grey-6">{{ props.row.address }}</div>
          </q-td>
          <q-td key="hearing" :props="props">
            <q-chip v-for="h in props.row.hearing" :key="h.group" dense square :color="HEAR[h.state].color" :text-color="HEAR[h.state].text"
                    :icon="HEAR[h.state].icon" data-testid="hear-chip" :data-group="h.group" :data-state="h.state">
              {{ h.label }}
              <q-tooltip max-width="300px">{{ hearText(props.row, h) }}</q-tooltip>
            </q-chip>
          </q-td>
          <q-td key="control" :props="props">
            <span class="row items-center no-wrap">
              <q-icon :name="CONTROL[props.row.control].icon" :color="CONTROL[props.row.control].color" size="18px" class="q-mr-xs" />
              {{ CONTROL[props.row.control].label }}
              <q-tooltip max-width="300px">{{ controlText(props.row) }}</q-tooltip>
            </span>
          </q-td>
          <q-td key="issues" :props="props">
            <q-badge v-if="props.row.issues" color="amber-2" text-color="amber-10" :label="`${props.row.issues} issue(s)`" />
            <span v-else-if="props.row.loaded" class="text-positive">ok</span>
            <span v-else-if="props.row.incomplete" class="text-orange-9" data-testid="hub-incomplete">
              read refused / incomplete
              <q-tooltip max-width="320px">{{ props.row.name }}'s link database couldn't be read. Newer (i2CS) devices refuse
                link-database reads and writes from a hub that isn't in their own link database — link it once with its set
                button (top bar → Link), then re-read it.</q-tooltip>
            </span>
            <span v-else class="text-grey-6">not read</span>
          </q-td>
          <q-td key="actions" :props="props" auto-width>
            <q-btn v-if="props.row.issues" unelevated dense no-caps size="sm" color="primary" icon="build" label="Fix"
                   data-testid="hub-fix" @click="fixOne(props.row)" />
            <q-btn v-if="props.row.incomplete" unelevated dense no-caps size="sm" color="orange-8" icon="settings_remote"
                   label="Link remotely" :disable="!store.editsEnabled" :loading="linking === props.row.name"
                   data-testid="hub-remote-link" @click="remoteLink(props.row)">
              <q-tooltip max-width="320px">{{ store.editsEnabled
                ? `Puts the hub in linking mode and asks ${props.row.name} to link (like pressing its set button), then re-reads it.`
                : 'Turn off Read-only in the top bar first — this creates a link on the device.' }}</q-tooltip>
            </q-btn>
          </q-td>
        </q-tr>
      </template>
    </q-table>
    <div class="text-caption text-grey-6 q-mt-sm">
      Added records use the values your network already uses: hub responder [0, 0, 0], device → hub [0, 0, group],
      hub controller [0, 0, 0], device responder for hub group 0 [0, 28, 0]. Nothing reaches a device until you Sync.
    </div>

    <!-- link everything: choose devices -->
    <q-dialog v-model="fixAll.open">
      <q-card style="width: 520px; max-width: 94vw" data-testid="hub-fix-all-dialog">
        <q-card-section class="text-h6">Link everything to the hub</q-card-section>
        <q-card-section class="q-pt-none text-body2">
          Adds the missing hub records for the devices below, offline. Untick any device you can't reach right now
          (for example one that's been unlinked or is behind furniture).
        </q-card-section>
        <q-card-section class="q-pt-none" style="max-height: 50vh; overflow: auto">
          <q-checkbox v-for="r in withIssues" :key="r.name" v-model="fixAll.selected" :val="r.name" class="full-width"
                      :label="`${r.name} — ${r.issues} issue(s)`" :data-testid="`fix-all-${r.name}`" />
        </q-card-section>
        <q-card-section class="q-pt-none text-caption text-grey-7" data-testid="hub-fix-all-preview">
          {{ fixAllOps.length }} record(s) to add across {{ fixAll.selected.length }} device(s) and the hub.
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancel" color="grey-8" v-close-popup />
          <q-btn unelevated color="primary" label="Add records" :disable="!fixAllOps.length" :loading="fixAll.running"
                 data-testid="hub-fix-all-confirm" @click="runFixAll" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
// Hub link sanity check + "link everything to the hub". See docs/scenes_design.md,
// phase 6. All fixes are offline record operations until Sync.
import { computed, reactive, ref, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'
import { hubCheck, findHub, planHubFix, planHubFixAll } from '@/lib/hub'

const store = useInsteonStore()
const $q = useQuasar()

const HEAR = {
  ok: { color: 'green-1', text: 'green-9', icon: 'hearing' },
  deaf: { color: 'red-1', text: 'red-9', icon: 'hearing_disabled' },
  unconfirmed: { color: 'amber-1', text: 'amber-10', icon: 'error_outline' },
  missing: { color: 'grey-3', text: 'grey-8', icon: 'link_off' },
  unknown: { color: 'grey-2', text: 'grey-6', icon: 'help_outline' },
}
const CONTROL = {
  ok: { icon: 'check_circle', color: 'positive', label: 'yes' },
  'no-device-record': { icon: 'warning', color: 'amber-9', label: 'device record missing' },
  'no-hub-record': { icon: 'warning', color: 'amber-9', label: 'hub record missing' },
  missing: { icon: 'link_off', color: 'grey-6', label: 'not linked' },
  unknown: { icon: 'help_outline', color: 'grey-5', label: 'unknown' },
}
function hearText(r, h) {
  return {
    ok: `The hub hears ${r.name}'s ${h.label}.`,
    deaf: `${r.name} sends ${h.label} to the hub, but the hub has no record for it — the hub can't hear it.`,
    unconfirmed: `The hub listens for ${h.label}, but ${r.name} doesn't list the hub — it works on broadcast only, less reliably.`,
    missing: `No link between ${r.name}'s ${h.label} and the hub.`,
    unknown: `${r.name}'s or the hub's link database isn't read yet.`,
  }[h.state]
}
function controlText(r) {
  return {
    ok: `The hub controls ${r.name} on group 0.`,
    'no-device-record': `The hub lists ${r.name} on group 0, but ${r.name} has no responder record for the hub.`,
    'no-hub-record': `${r.name} responds to hub group 0, but the hub has no controller record for it.`,
    missing: `The hub has no group-0 link with ${r.name}.`,
    unknown: 'Link database not read yet.',
  }[r.control]
}

const ctx = computed(() => ({ devices: store.devices, aldbByName: store.aldbCache }))
const hub = computed(() => findHub(store.devices))
const rows = computed(() => (hub.value ? hubCheck(ctx.value) : []))
const withIssues = computed(() => rows.value.filter((r) => r.issues))
const columns = [
  { name: 'name', label: 'Device', field: 'name', align: 'left', sortable: true },
  { name: 'hearing', label: 'Hub hears', field: 'name', align: 'left' },
  { name: 'control', label: 'Hub controls', field: 'control', align: 'left', sortable: true },
  { name: 'issues', label: 'Issues', field: 'issues', align: 'left', sortable: true },
  { name: 'actions', label: '', field: 'name', align: 'right' },
]

async function runOps(ops) {
  for (const o of ops) {
    await store.upsertRecord({ device: o.device, address: o.address, group: o.group, is_controller: o.is_controller, data: o.data })
  }
  await store.loadAllAldb()
}
async function fixOne(r) {
  const ops = planHubFix(r.name, ctx.value)
  await runOps(ops)
  $q.notify({ type: 'positive', message: `${r.name}: ${ops.length} hub record(s) added (not synced yet)`, timeout: 1500 })
}

// devices whose read was refused (i2CS, hub not in their link database): ask them to
// link remotely (hub linking mode + extended 0x09), then re-read device and hub
const linking = ref(null)
async function remoteLink(r) {
  linking.value = r.name
  try {
    const res = await store.remoteLink(r.name, 1)
    const d = res.detail || {}
    if (d.linked) {
      await store.readDevice(r.name).catch(() => null)
      if (hub.value) await store.readDevice(hub.value.name).catch(() => null)
      await store.loadAllAldb()
      $q.notify({ type: 'positive', message: `${r.name} linked to the hub and re-read`, timeout: 2500 })
    } else {
      const why = d.reply === 'nak' ? `refused (NAK ${d.nak_code}${d.nak_code === 'FF' ? ': hub not in its link database' : ''})`
        : d.reply === 'none' ? 'no reply (out of range?)' : d.hub_linking ? 'did not complete the link' : 'the hub could not enter linking mode'
      $q.notify({ type: 'warning', timeout: 9000, message: `${r.name}: ${why} — press its set button with the hub in linking mode instead` })
    }
  } catch { /* surfaced by global toast */ } finally { linking.value = null }
}

const fixAll = reactive({ open: false, selected: [], running: false })
const fixAllOps = computed(() => planHubFixAll(ctx.value, withIssues.value.map((r) => r.name).filter((n) => !fixAll.selected.includes(n))))
function openFixAll() {
  fixAll.selected = withIssues.value.map((r) => r.name)
  fixAll.open = true
}
async function runFixAll() {
  fixAll.running = true
  try {
    const ops = fixAllOps.value
    await runOps(ops)
    fixAll.open = false
    $q.notify({ type: 'positive', message: `${ops.length} hub record(s) added — review, then Sync`, timeout: 2500 })
  } finally { fixAll.running = false }
}

const syncing = ref(false)
const reverting = ref(false)
async function syncAll() {
  syncing.value = true
  try {
    await store.writeAll()
    await store.loadAllAldb()
  } catch { /* surfaced by global toast */ } finally { syncing.value = false }
}
function revertAll() {
  $q.dialog({
    title: 'Revert all unsynced changes?', message: `Discard ${store.pendingDiff} change(s) on every device.`,
    cancel: true, ok: { label: 'Revert all', color: 'negative' },
  }).onOk(async () => {
    reverting.value = true
    try { await store.revertAll(); await store.loadAllAldb() } finally { reverting.value = false }
  })
}

onMounted(async () => {
  if (!store.devices.length) await store.loadDevices().catch(() => {})
  await Promise.all([store.loadAllAldb().catch(() => {}), store.refreshDiff()])
})
</script>

<style scoped>
.dev-link { color: #4f46e5; text-decoration: none; font-weight: 500; }
.dev-link:hover { text-decoration: underline; }
</style>
