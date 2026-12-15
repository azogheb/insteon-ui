<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card style="width: 640px; max-width: 95vw" data-testid="scene-dialog">
      <q-card-section class="row items-center q-pb-sm">
        <q-icon :name="original ? 'edit' : 'add_circle'" size="22px" color="primary" class="q-mr-sm" />
        <div class="text-h6">{{ original ? `Edit ${original.title}` : 'New scene' }}</div>
      </q-card-section>
      <q-card-section class="q-pt-none text-caption text-grey-7">
        A scene is a controller sending a group; each member reacts at its own level.
        Changes go to the offline working copy and reach the devices on <b>Sync</b>.
      </q-card-section>

      <q-card-section class="q-pt-none q-gutter-y-md">
        <q-input v-model="form.name" outlined dense label="Name (optional)" maxlength="80" data-testid="scene-name" />

        <!-- trigger -->
        <div class="row q-col-gutter-sm">
          <q-select class="col" v-model="form.controller" :options="controllerOptions" emit-value map-options outlined dense
                    label="Triggered by" data-testid="scene-controller" />
          <q-select v-if="controllerIsKeypad" class="col-4" v-model="form.group" :options="buttonOptions" emit-value map-options
                    outlined dense label="Button" data-testid="scene-button" />
          <q-input v-else class="col-4" v-model.number="form.group" type="number" outlined dense label="Group" :min="0" :max="255"
                   :error="!groupValid" error-message="0–255" hide-bottom-space data-testid="scene-group" />
        </div>
        <div v-if="groupTaken" class="text-caption text-negative" data-testid="scene-group-taken">
          {{ controllerDevice.name }} already has a scene on {{ triggerLabel }} — pick another.
        </div>

        <!-- members -->
        <div>
          <div class="text-subtitle2 q-mb-xs">Members</div>
          <div v-for="(m, i) in form.members" :key="i" class="member row items-center q-col-gutter-sm q-mb-sm" data-testid="scene-member">
            <q-select class="col-12 col-sm-4" v-model="m.address" :options="memberOptions(i)" emit-value map-options outlined dense
                      :label="m.ledOnly ? 'Keypad' : 'Device'" :data-testid="`member-device-${i}`" />
            <!-- keypads: respond with their Load, or only light one of buttons A–D (phase 7) -->
            <q-select v-if="memberIsKeypad(m)" class="col-6 col-sm-3" :model-value="respondsWith(m)" :options="respondOptions"
                      emit-value map-options outlined dense label="Responds with" :data-testid="`member-responds-${i}`"
                      @update:model-value="(v) => setRespondsWith(m, v)" />
            <template v-if="memberIsKeypad(m) && respondsWith(m) !== 1">
              <div class="col">
                <q-toggle :model-value="m.data[0] > 0" dense color="amber-8" :data-testid="`member-led-on-${i}`"
                          :label="m.data[0] > 0 ? 'LED on when the scene turns on' : 'LED off when the scene turns on'"
                          @update:model-value="(v) => (m.data[0] = v ? 255 : 0)" />
              </div>
            </template>
            <template v-else>
              <div class="col">
                <div class="row items-center text-caption"><span>On-level</span><q-space /><b>{{ levelToPct(m.data[0]) }}%</b></div>
                <q-slider :model-value="levelToPct(m.data[0])" :min="0" :max="100" dense color="primary"
                          :data-testid="`member-level-${i}`" @update:model-value="(v) => (m.data[0] = pctToLevel(v))" />
              </div>
              <q-select class="col-6 col-sm-2" :model-value="nearestRamp(m.data[1])" :options="RAMP_OPTIONS" emit-value map-options
                        outlined dense label="Ramp" @update:model-value="(v) => (m.data[1] = v)" />
            </template>
            <div class="col-auto">
              <q-btn flat round dense icon="close" color="grey-6" :data-testid="`member-remove-${i}`" @click="form.members.splice(i, 1)" />
            </div>
          </div>
          <div v-if="dupRows.size" class="text-caption text-negative q-mb-xs" data-testid="scene-dup-rows">
            The same keypad button is listed twice — pick a different “Responds with”.
          </div>
          <div v-if="keptUnknown.length" class="text-caption text-grey-6 q-mb-xs">
            Kept as-is (not configured devices): {{ keptUnknown.join(', ') }}
          </div>
          <q-btn flat dense no-caps color="primary" icon="add" label="Add member" data-testid="member-add" @click="addMember" />
          <q-btn flat dense no-caps color="amber-9" icon="radio_button_checked" label="Add button LED" data-testid="member-add-led"
                 :disable="!keypadsAvailable" @click="addLed">
            <q-tooltip>Make a keypad button light up (or go dark) when this scene turns on — nothing is switched</q-tooltip>
          </q-btn>
        </div>

        <q-banner v-if="preview.length" dense rounded class="bg-grey-2 text-grey-9" style="font-size: 12px" data-testid="scene-preview">
          {{ preview.length }} record change(s) across {{ previewDevices }} device(s), offline until Sync.
        </q-banner>
        <q-banner v-if="error" dense rounded class="bg-red-1 text-red-10" data-testid="scene-error">{{ error }}</q-banner>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn flat label="Cancel" color="grey-8" @click="emit('update:modelValue', false)" />
        <q-btn unelevated color="primary" :label="original ? 'Save' : 'Create'" :disable="!valid" :loading="saving"
               data-testid="scene-save" @click="save" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
// New / edit scene. The edit is planned as record operations (planSceneEdit in
// lib/scenes.js) that the page runs against the offline working copy.
// See docs/scenes_design.md.
import { computed, reactive, ref, watch } from 'vue'
import { RAMP_OPTIONS, nearestRamp, pctToLevel, levelToPct, isKeypad, KEYPAD_BUTTONS } from '@/lib/insteon'
import { planSceneEdit, freeHubGroup, isHub, DEFAULT_RESPONDER, LED_BUTTONS } from '@/lib/scenes'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  original: { type: Object, default: null }, // derived scene being edited, or null
  devices: { type: Array, default: () => [] },
  scenes: { type: Array, default: () => [] },
  // async ({ ops, name, key, oldKey }) => void; throw to show the error inline
  onSave: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue'])

const form = reactive({ name: '', controller: null, group: 1, members: [] })
const error = ref('')
const saving = ref(false)
const up = (a) => String(a || '').toUpperCase()

const hub = computed(() => props.devices.find((d) => isHub(d.model)) || null)
const controllerOptions = computed(() => props.devices.map((d) => ({ label: d.name, value: up(d.address) })))
const controllerDevice = computed(() => props.devices.find((d) => up(d.address) === form.controller) || null)
const controllerIsKeypad = computed(() => isKeypad(controllerDevice.value?.model))
const buttonOptions = KEYPAD_BUTTONS.map((b) => ({ label: b.label, value: b.value }))
const memberIsKeypad = (m) => (m.ledOnly && !m.address) || isKeypad(props.devices.find((d) => up(d.address) === m.address)?.model)
// the hub isn't offered as a new member, but a row that already holds it keeps
// showing its name (not a bare address)
const memberOptions = (i) => props.devices
  .filter((d) => (!isHub(d.model) || form.members[i]?.address === up(d.address)) && up(d.address) !== form.controller
    && (!form.members[i]?.ledOnly || isKeypad(d.model))
    // a keypad may be on several rows (Load + button LEDs); other devices once
    && (isKeypad(d.model) || !form.members.some((m, j) => j !== i && m.address === up(d.address))))
  .map((d) => ({ label: d.name, value: up(d.address) }))
const keypadsAvailable = computed(() => props.devices.some((d) => isKeypad(d.model) && up(d.address) !== form.controller))
// the same keypad + button twice would be the same record
const dupRows = computed(() => {
  const seen = new Set()
  const dups = new Set()
  form.members.forEach((m, i) => {
    if (!m.address) return
    const k = `${m.address}|${m.data[2]}`
    if (seen.has(k)) dups.add(i)
    seen.add(k)
  })
  return dups
})

// a keypad member's data3: 1 = its Load (switches, level/ramp apply);
// 3–6 = only button A–D's LED follows (data1 > 0 lights it, 0 turns it off)
const respondOptions = [
  { label: 'Load (switches its light)', value: 1 },
  ...LED_BUTTONS.map((v) => ({ label: `Button ${KEYPAD_BUTTONS.find((b) => b.value === v).label} LED`, value: v })),
]
const respondsWith = (m) => (LED_BUTTONS.includes(m.data[2]) ? m.data[2] : 1)
function setRespondsWith(m, v) {
  const wasLed = LED_BUTTONS.includes(m.data[2])
  m.data[2] = v
  if (LED_BUTTONS.includes(v) && !wasLed) m.data[0] = 255 // a lit LED by default
}
function addLed() {
  form.members.push({ address: null, data: [255, 28, LED_BUTTONS[0]], ledOnly: true })
}

const groupValid = computed(() => Number.isInteger(form.group) && form.group >= 0 && form.group <= 255)
const triggerLabel = computed(() => (controllerIsKeypad.value
  ? `button ${KEYPAD_BUTTONS.find((b) => b.value === form.group)?.label}` : `group ${form.group}`))
// another existing scene already uses this controller + group
const groupTaken = computed(() => !!controllerDevice.value && props.scenes.some((s) =>
  s.controllerAddr === form.controller && s.group === form.group && s.health !== 'deleting'
  && s.key !== props.original?.key))
const keptUnknown = computed(() => (props.original?.members || []).filter((m) => !m.known).map((m) => m.name))

const edited = computed(() => ({
  controller: controllerDevice.value ? { name: controllerDevice.value.name, address: up(controllerDevice.value.address) } : null,
  group: form.group,
  members: form.members.filter((m) => m.address).map((m) => ({
    name: props.devices.find((d) => up(d.address) === m.address)?.name, address: m.address, data: [...m.data],
    // an untouched row of the original: plan nothing for it (see planSceneEdit)
    keep: !!m.orig && m.orig.address === m.address && m.orig.data.every((v, i) => v === m.data[i]),
  })),
}))
const valid = computed(() => !!edited.value.controller && groupValid.value && !groupTaken.value && !dupRows.value.size
  && (edited.value.members.length > 0 || !!props.original))
const preview = computed(() => (valid.value ? planSceneEdit(props.original, edited.value) : []))
const previewDevices = computed(() => new Set(preview.value.map((o) => o.device)).size)

function addMember() {
  form.members.push({ address: null, data: [...DEFAULT_RESPONDER] })
}
function reset() {
  const o = props.original
  error.value = ''
  form.name = o?.name || ''
  if (o) {
    form.controller = o.controllerAddr
    form.group = o.group
    form.members = o.members.filter((m) => m.known && m.state !== 'removing')
      .map((m) => {
        const data = m.data ? [...m.data] : [...DEFAULT_RESPONDER]
        return { address: m.addr, data, orig: { address: m.addr, data: [...data] } }
      })
  } else {
    form.controller = hub.value ? up(hub.value.address) : null
    form.group = hub.value ? freeHubGroup(props.scenes, hub.value.address) : 1
    form.members = [{ address: null, data: [...DEFAULT_RESPONDER] }]
  }
}
watch(() => props.modelValue, (open) => { if (open) reset() })
// switching to a keypad snaps the group to a button; to the hub, to a free group
watch(() => form.controller, (now, was) => {
  if (!was || now === was || props.original?.controllerAddr === now) return
  if (controllerIsKeypad.value) form.group = KEYPAD_BUTTONS[1].value
  else if (isHub(controllerDevice.value?.model)) form.group = freeHubGroup(props.scenes, now)
})

async function save() {
  error.value = ''
  saving.value = true
  try {
    await props.onSave({
      ops: preview.value,
      name: form.name.trim(),
      key: `${form.controller}|${form.group}`,
      oldKey: props.original?.key || null,
    })
    emit('update:modelValue', false)
  } catch (e) {
    error.value = e?.message || String(e)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.member { border-bottom: 1px dashed #e2e8f0; }
</style>
