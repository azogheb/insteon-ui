<template>
  <q-page padding>
    <div class="row items-center q-mb-md">
      <div>
        <div class="text-h5 text-weight-bold">Scenes</div>
        <div class="text-caption text-grey-7">
          {{ userScenes.length }} scenes found in your devices' link databases
          <span v-if="systemCount"> · {{ systemCount }} system links</span>
        </div>
      </div>
      <q-space />
      <q-btn color="primary" unelevated icon="add" label="New scene" data-testid="scene-new" @click="openNew" />
    </div>

    <!-- unsynced edits across devices -->
    <q-banner v-if="store.pendingDiff" rounded class="bg-amber-1 text-amber-10 q-mb-md" data-testid="scenes-pending">
      <template #avatar><q-icon name="edit_note" color="amber-9" /></template>
      {{ store.pendingDiff }} unsynced change(s) across your devices — scenes show their new configuration,
      the devices still have the old one until you Sync.
      <template #action>
        <q-btn flat color="negative" icon="undo" label="Revert all" :loading="reverting" data-testid="scenes-revert" @click="revertAll" />
        <q-btn unelevated color="primary" icon="cloud_upload" label="Sync all" :disable="!store.editsEnabled" :loading="syncing"
               data-testid="scenes-sync" @click="syncAll">
          <q-tooltip v-if="!store.editsEnabled">Turn off Read-only in the top bar to write to the devices</q-tooltip>
        </q-btn>
      </template>
    </q-banner>

    <!-- filters -->
    <div class="row items-center q-gutter-sm q-mb-md">
      <q-input v-model="search" dense outlined clearable placeholder="Search scene, device, button…" style="min-width: 260px"
               data-testid="scene-search">
        <template #prepend><q-icon name="search" /></template>
      </q-input>
      <q-btn-toggle v-model="healthFilter" dense no-caps unelevated toggle-color="primary" color="grey-2" text-color="grey-8"
                    :options="[{ value: 'all', label: 'All' }, { value: 'working', label: 'Working' }, { value: 'attention', label: 'Needs work' }]" />
      <q-toggle v-model="showSystem" dense color="grey-7" label="Show system links" data-testid="scene-system-toggle">
        <q-tooltip>Hub management (hub group 0) and devices reporting their state to the hub</q-tooltip>
      </q-toggle>
      <q-chip v-if="focusKey" removable color="primary" text-color="white" @remove="focusKey = null">one scene</q-chip>
      <q-space />
      <div class="text-caption text-grey-6">showing {{ visible.length }}</div>
    </div>

    <div v-if="!visible.length" class="text-grey-6 q-pa-xl text-center">
      <q-icon name="movie" size="48px" class="q-mb-sm" /><br />
      {{ loaded ? 'No scenes match these filters.' : 'Reading link databases…' }}
    </div>

    <div class="row q-col-gutter-md">
      <div v-for="s in visible" :key="s.key" class="col-12 col-md-6 col-xl-4">
        <q-card flat bordered class="scene-card fit column" data-testid="scene-card" :data-key="s.key" :data-health="s.health" :data-kind="s.kind">
          <!-- header: avatar + title; status chips on their own wrapping line -->
          <q-card-section class="row items-center no-wrap q-pb-xs">
            <q-avatar :color="AVATAR[s.health]" text-color="white" :icon="s.controllerIsHub ? 'router' : s.button ? 'dialpad' : 'lightbulb'" size="40px" />
            <div class="q-ml-md col min-w-0">
              <div class="text-subtitle1 text-weight-medium ellipsis cursor-pointer" data-testid="scene-title">
                {{ s.title }} <q-icon name="edit" size="14px" color="grey-5" />
                <q-popup-edit :model-value="s.name || ''" v-slot="scope" buttons @save="(v) => rename(s, v)">
                  <q-input v-model="scope.value" dense autofocus maxlength="80" placeholder="Scene name" @keyup.enter="scope.set"
                           data-testid="scene-rename-input" />
                </q-popup-edit>
              </div>
              <div class="text-caption text-grey-7 ellipsis">
                <span v-if="s.name">{{ s.trigger }} · </span>{{ live(s).length }} member(s)
              </div>
            </div>
          </q-card-section>
          <div class="chips row items-center q-px-md q-pb-sm">
            <q-chip dense square :color="CHIP[s.health].color" :text-color="CHIP[s.health].text" :icon="CHIP[s.health].icon"
                    class="q-ml-none" data-testid="scene-health">{{ CHIP[s.health].label }}</q-chip>
            <q-chip v-if="s.hubCantHear" dense square clickable color="red-1" text-color="red-9" icon="hearing_disabled"
                    data-testid="scene-hub-deaf" @click="$router.push({ name: 'hub' })">
              hub can't hear<q-tooltip>{{ s.controller }} sends this to the hub, but the hub has no record for it — fix it on Hub check</q-tooltip>
            </q-chip>
            <q-chip v-if="s.pending" dense square color="amber-1" text-color="amber-10" icon="edit_note">{{ s.pending }} unsynced</q-chip>
          </div>

          <!-- members: icon | name (truncates) | level · ramp · button | fix -->
          <div class="col q-px-md q-pb-sm">
            <div v-for="m in s.members" :key="m.id" class="member-row" data-testid="scene-member-row" :data-member="m.name"
                 :data-state="m.state" :data-button="m.data ? m.data[2] : ''">
              <q-icon :name="STATE[m.state].icon" :color="STATE[m.state].color" size="18px">
                <q-tooltip max-width="300px">{{ stateText(s, m) }}</q-tooltip>
              </q-icon>
              <div class="member-name" :class="{ 'text-strike text-grey-6': m.state === 'removing' }">
                <router-link v-if="m.known" :to="{ name: 'device', params: { name: m.name } }" class="member-link">{{ m.name }}</router-link>
                <span v-else class="mono">{{ m.name }}</span>
                <q-badge v-if="m.pending" color="amber-2" text-color="amber-10" label="unsynced" class="q-ml-xs" />
              </div>
              <div class="member-detail text-caption text-grey-8" data-testid="member-detail">
                <span v-if="m.led" class="row inline items-center no-wrap" data-testid="member-led">
                  <q-icon :name="m.ledOn ? 'radio_button_checked' : 'radio_button_unchecked'" size="14px"
                          :color="m.ledOn ? 'amber-8' : 'grey-6'" class="q-mr-xs" />LED {{ m.ledButton }}{{ m.ledOn ? '' : ' off' }}
                  <q-tooltip>{{ m.ledOn ? `Button ${m.ledButton}'s light turns on` : `Button ${m.ledButton}'s light turns off` }} when this scene turns on — nothing is switched</q-tooltip>
                </span>
                <template v-else-if="m.levelPct != null">{{ m.levelPct }}% · {{ m.ramp }}<template v-if="m.button"> · {{ m.button }}</template></template>
                <span v-else class="text-grey-5">—</span>
              </div>
              <div class="member-fix">
                <q-btn v-if="(m.state === 'broken' && m.known) || m.state === 'unconfirmed'" flat round dense size="sm" icon="build"
                       color="amber-9" data-testid="member-fix" @click="fixMember(s, m)">
                  <q-tooltip>{{ m.state === 'broken' ? `Add the responder record on ${m.name}` : `Add the controller record on ${s.controller}` }}</q-tooltip>
                </q-btn>
              </div>
            </div>
          </div>

          <q-separator />
          <q-card-actions class="actions">
            <template v-if="mirrorOf(s)">
              <q-btn flat dense color="positive" icon="play_arrow" label="On" data-testid="scene-on" @click="run(s, true)" />
              <q-btn flat dense color="grey-8" icon="stop" label="Off" data-testid="scene-off" @click="run(s, false)" />
              <span v-if="!s.runnable" class="text-caption text-grey-6">via hub group {{ mirrorOf(s).group }}</span>
              <q-chip v-if="!s.runnable && mirrorFollows(s, mirrorOf(s))" dense square color="amber-1" text-color="amber-10"
                      icon="radio_button_checked" data-testid="scene-follows">
                {{ s.button ? `${s.button} follows` : 'follows' }}
                <q-tooltip>Running it from the app also lights {{ s.controller }}{{ s.button ? ` button ${s.button}` : '' }}</q-tooltip>
              </q-chip>
              <q-btn v-else-if="!s.runnable && s.controllerKnown && !s.controllerIsHub && hubDevice" flat dense no-caps size="sm"
                     color="primary" icon="radio_button_checked" :label="s.button ? `Light ${s.button} too` : 'Follow too'"
                     data-testid="scene-follow" @click="lightButtonToo(s)">
                <q-tooltip>When the app runs this scene, {{ s.controller }}{{ s.button ? `'s button ${s.button}` : '' }} doesn't light yet — add it to the hub copy</q-tooltip>
              </q-btn>
            </template>
            <template v-else>
              <q-btn flat dense color="grey-5" icon="play_arrow" label="On" disable data-testid="scene-on" />
              <q-btn v-if="s.kind === 'scene' && live(s).some(respondsLive) && hubDevice" flat dense no-caps color="primary"
                     icon="smart_button" label="Make runnable" data-testid="scene-mirror" @click="makeRunnable(s)">
                <q-tooltip>The app can only start scenes the hub controls: create a hub scene with the same members</q-tooltip>
              </q-btn>
            </template>
            <q-space />
            <q-btn flat dense round icon="edit" color="grey-8" data-testid="scene-edit" @click="openEdit(s)"><q-tooltip>Edit scene</q-tooltip></q-btn>
            <q-btn flat dense round icon="delete" color="negative" data-testid="scene-delete" @click="deleteScene(s)"><q-tooltip>Delete scene</q-tooltip></q-btn>
          </q-card-actions>
        </q-card>
      </div>
    </div>

    <SceneDialog v-model="dialog.open" :original="dialog.original" :devices="store.devices" :scenes="scenes" :on-save="saveScene" />
  </q-page>
</template>

<script setup>
// Scenes found in the devices' link databases (controller + group), edited as
// record operations on the offline working copy. See docs/scenes_design.md.
import { computed, reactive, ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'
import { deriveScenes, hubMirror, mirrorFollows, freeHubGroup, isHub, planDeleteScene, planFixMember, planMirror, planFollow } from '@/lib/scenes'
import SceneDialog from '@/components/SceneDialog.vue'

const store = useInsteonStore()
const route = useRoute()
const $q = useQuasar()

const AVATAR = { working: 'positive', partial: 'amber-8', dead: 'red-5', deleting: 'grey-5' }
const CHIP = {
  working: { label: 'working', color: 'green-1', text: 'green-9', icon: 'check_circle' },
  partial: { label: 'partly working', color: 'amber-1', text: 'amber-10', icon: 'warning' },
  dead: { label: 'dead', color: 'red-1', text: 'red-9', icon: 'block' },
  deleting: { label: 'being deleted', color: 'grey-3', text: 'grey-8', icon: 'delete' },
}
const STATE = {
  ok: { icon: 'check_circle', color: 'positive' },
  unconfirmed: { icon: 'error_outline', color: 'amber-8' },
  broken: { icon: 'block', color: 'negative' },
  unknown: { icon: 'help_outline', color: 'grey-6' },
  removing: { icon: 'remove_circle_outline', color: 'grey-5' },
}
function stateText(s, m) {
  return {
    ok: `${m.name} holds the responder record and ${s.controller} lists it — works.`,
    unconfirmed: `${m.name} reacts to the broadcast, but ${s.controller} has no controller record for it, so it can't confirm (less reliable).`,
    broken: `${s.controller} lists ${m.name}, but ${m.name} has no responder record — it won't react.`,
    unknown: m.known ? `${m.name}'s link database isn't loaded.` : `${m.name} isn't a configured device.`,
    removing: 'Being removed on the next Sync.',
  }[m.state]
}

const loaded = ref(false)
const ctx = computed(() => ({ devices: store.devices, aldbByName: store.aldbCache, sceneNames: store.sceneNames || {} }))
const scenes = computed(() => deriveScenes(ctx.value))
const userScenes = computed(() => scenes.value.filter((s) => s.kind === 'scene'))
const systemCount = computed(() => scenes.value.length - userScenes.value.length)
const hubDevice = computed(() => store.devices.find((d) => isHub(d.model)) || null)
const live = (s) => s.members.filter((m) => m.state !== 'removing')
const respondsLive = (m) => m.state === 'ok' || m.state === 'unconfirmed'
const mirrorOf = (s) => hubMirror(s, scenes.value)

const search = ref('')
const healthFilter = ref('all')
const showSystem = ref(false)
const focusKey = ref(route.query.scene ? String(route.query.scene) : null)
const visible = computed(() => {
  const q = (search.value || '').trim().toLowerCase()
  return scenes.value.filter((s) => {
    if (focusKey.value) return s.key === focusKey.value
    if (!showSystem.value && s.kind !== 'scene') return false
    if (healthFilter.value === 'working' && s.health !== 'working') return false
    if (healthFilter.value === 'attention' && s.health === 'working') return false
    if (!q) return true
    return [s.title, s.trigger, s.controller, ...s.members.map((m) => m.name)].join(' ').toLowerCase().includes(q)
  })
})

// --- running record operations (offline working copy) -------------------------
async function runOps(ops) {
  for (const o of ops) {
    const key = { device: o.device, address: o.address, group: o.group, is_controller: o.is_controller }
    if (o.op === 'delete') await store.removeLinkRecord({ ...key, ...(o.button != null ? { button: o.button } : {}) })
    else await store.upsertRecord({ ...key, data: o.data, ...(o.original ? { original: o.original } : {}) })
  }
  await store.loadAllAldb()
}

async function rename(s, name) {
  await store.setSceneName(s.key, name || '')
}

const dialog = reactive({ open: false, original: null })
function openNew() { Object.assign(dialog, { open: true, original: null }) }
function openEdit(s) { Object.assign(dialog, { open: true, original: s }) }
async function saveScene({ ops, name, key, oldKey }) {
  await runOps(ops)
  if (oldKey && oldKey !== key) await store.setSceneName(oldKey, '') // the name follows the scene
  if (name || (oldKey && store.sceneNames[oldKey])) await store.setSceneName(key, name)
  $q.notify({ type: 'positive', message: `Scene saved — ${ops.length} record change(s), not synced yet`, timeout: 2000 })
}

function deleteScene(s) {
  const ops = planDeleteScene(s)
  $q.dialog({
    title: `Delete ${s.title}?`,
    message: `Removes ${ops.length} record(s) from ${new Set(ops.map((o) => o.device)).size} device(s) on the next Sync.`,
    cancel: true,
    ok: { label: 'Delete', color: 'negative' },
  }).onOk(async () => {
    await runOps(ops)
    if (store.sceneNames[s.key]) await store.setSceneName(s.key, '')
    $q.notify({ message: `${s.title} deleted (not synced yet)`, timeout: 1500 })
  })
}

async function fixMember(s, m) {
  await runOps(planFixMember(s, m))
  $q.notify({ type: 'positive', message: `Fixed ${m.name} in ${s.title} (not synced yet)`, timeout: 1500 })
}

async function makeRunnable(s) {
  const hub = hubDevice.value
  const group = freeHubGroup(scenes.value, hub.address)
  await runOps(planMirror(s, hub, group))
  await store.setSceneName(`${hub.address.toUpperCase()}|${group}`, `${s.title} (app)`)
  $q.notify({ type: 'positive', message: `Hub group ${group} now mirrors ${s.title} — Sync to apply`, timeout: 2500 })
}

async function lightButtonToo(s) {
  const m = mirrorOf(s)
  await runOps(planFollow(s, hubDevice.value, m.group, m))
  $q.notify({ type: 'positive', message: `${s.controller}${s.button ? ` ${s.button}` : ''} now follows hub group ${m.group} — Sync to apply`, timeout: 2500 })
}

async function run(s, on) {
  const m = mirrorOf(s)
  try {
    if (on) await store.sceneOn(m.group)
    else await store.sceneOff(m.group)
    $q.notify({ message: `${s.title} ${on ? 'on' : 'off'}${s.pending ? ' (unsynced changes not on the devices yet)' : ''}`, timeout: 1500 })
  } catch { /* surfaced by global toast */ }
}

const syncing = ref(false)
const reverting = ref(false)
async function syncAll() {
  syncing.value = true
  try {
    await store.writeAll()
    await store.loadAllAldb()
    $q.notify({ type: 'positive', message: 'Synced all devices' })
  } catch { /* surfaced by global toast */ } finally { syncing.value = false }
}
function revertAll() {
  $q.dialog({
    title: 'Revert all unsynced changes?',
    message: `Discard ${store.pendingDiff} change(s) on every device. The devices themselves are not touched.`,
    cancel: true, ok: { label: 'Revert all', color: 'negative' },
  }).onOk(async () => {
    reverting.value = true
    try {
      await store.revertAll()
      await store.loadAllAldb()
    } finally { reverting.value = false }
  })
}

onMounted(async () => {
  if (!store.devices.length) await store.loadDevices().catch(() => {})
  await Promise.all([store.loadSceneNames(), store.loadAllAldb().catch(() => {}), store.refreshDiff()])
  loaded.value = true
})
</script>

<style scoped>
.scene-card { min-width: 0; overflow: hidden; }
/* flex children must be allowed to shrink below their content (long names) */
.scene-card > * { min-width: 0; max-width: 100%; }
.min-w-0 { min-width: 0; }
.chips { gap: 4px; }
.chips .q-chip { margin: 0; }
.member-row {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto 28px;
  align-items: center;
  column-gap: 8px;
  min-height: 32px;
}
.member-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.member-detail { white-space: nowrap; text-align: right; }
.actions { flex-wrap: wrap; row-gap: 4px; }
.member-link { color: #4f46e5; text-decoration: none; }
.member-link:hover { text-decoration: underline; }
</style>
