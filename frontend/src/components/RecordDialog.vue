<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="(v) => emit('update:modelValue', v)">
    <q-card style="width: 560px; max-width: 94vw" data-testid="record-dialog">
      <q-card-section class="row items-center q-pb-sm">
        <q-icon :name="mode === 'edit' ? 'edit' : 'add_link'" size="22px" color="primary" class="q-mr-sm" />
        <div class="text-h6">{{ title }}</div>
      </q-card-section>
      <q-card-section class="q-pt-none text-caption text-grey-7">
        Changes go to the offline working copy of <b>{{ device }}</b> and reach the device on <b>Sync</b>.
      </q-card-section>

      <q-card-section class="q-pt-none q-gutter-y-md">
        <!-- role -->
        <div>
          <q-btn-toggle v-model="form.is_controller" spread no-caps unelevated toggle-color="primary" color="grey-2" text-color="grey-8"
                        :options="[{ value: true, label: 'Controller' }, { value: false, label: 'Responder' }]"
                        data-testid="role-toggle" />
          <div class="text-caption text-grey-7 q-mt-xs">
            {{ form.is_controller
              ? `${device} sends group ${form.group}; the other device must hold a responder record.`
              : `${device} reacts to the other device's group ${form.group}.` }}
          </div>
        </div>

        <!-- other device -->
        <div class="row q-col-gutter-sm">
          <q-select class="col" v-model="otherChoice" :options="otherOptions" emit-value map-options outlined dense
                    label="Other device" data-testid="other-select" />
          <q-input v-if="otherChoice === OTHER" class="col-5" v-model="customAddress" outlined dense label="Address"
                   placeholder="AA.BB.CC" :error="!!customAddress && !addressValid" error-message="format AA.BB.CC"
                   hide-bottom-space data-testid="other-address" />
        </div>

        <!-- group -->
        <q-input v-model.number="form.group" type="number" outlined dense label="Group" :min="0" :max="255"
                 :error="!groupValid" error-message="0–255" :hint="groupHint" data-testid="group-input" />

        <!-- data bytes: raw, always visible -->
        <div>
          <div class="text-caption text-grey-7 q-mb-xs">Data bytes (raw, 0–255)</div>
          <div class="row q-col-gutter-sm">
            <q-input v-for="i in [0, 1, 2]" :key="i" class="col" v-model.number="form.data[i]" type="number" outlined dense
                     :label="`data${i + 1}`" :min="0" :max="255" :error="!byteValid(form.data[i])" hide-bottom-space
                     :data-testid="`data${i + 1}`" />
          </div>
        </div>

        <!-- friendly helpers bound to the same bytes -->
        <div v-if="!form.is_controller" class="helpers q-pa-sm">
          <div class="row items-center">
            <span class="text-body2">On-level</span><q-space /><b>{{ levelPct }}%</b>
          </div>
          <q-slider :model-value="levelPct" :min="0" :max="100" color="primary" data-testid="level-slider"
                    @update:model-value="(v) => (form.data[0] = pctToLevel(v))" />
          <div class="row q-col-gutter-sm">
            <q-select class="col" :model-value="nearestRamp(form.data[1] || 0)" :options="RAMP_OPTIONS" emit-value map-options
                      outlined dense label="Ramp (data2)" @update:model-value="(v) => (form.data[1] = v)" />
            <q-select class="col" :model-value="form.data[2]" :options="buttonOptions" emit-value map-options
                      outlined dense label="Button (data3)" @update:model-value="(v) => (form.data[2] = v)" />
          </div>
        </div>
        <div v-else-if="isKeypad(deviceModel)" class="helpers q-pa-sm">
          <q-select :model-value="form.data[2]" :options="buttonOptions" emit-value map-options outlined dense
                    label="Button (data3)" @update:model-value="(v) => (form.data[2] = v)" />
          <div class="text-caption text-grey-6 q-mt-xs">data1 / data2 on controller records are device-specific — edit them raw above.</div>
        </div>

        <!-- other end -->
        <q-checkbox v-if="partnerLabel" v-model="form.partner" :label="partnerLabel" data-testid="partner-checkbox" />

        <q-banner v-if="error" dense rounded class="bg-red-1 text-red-10" data-testid="record-error">{{ error }}</q-banner>
      </q-card-section>

      <q-card-actions align="right">
        <q-btn flat label="Cancel" color="grey-8" @click="emit('update:modelValue', false)" />
        <q-btn unelevated color="primary" :label="mode === 'edit' ? 'Save' : 'Add'" :disable="!valid" :loading="saving"
               data-testid="record-save" @click="save" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
// Record-level editor for one ALDB record on `device` (offline working copy).
// Raw data bytes are always editable; friendly helpers write the same bytes.
// See docs/device_insights_design.md (phase 4).
import { computed, reactive, ref, watch } from 'vue'
import { RAMP_OPTIONS, nearestRamp, pctToLevel, levelToPct, isKeypad, KEYPAD_BUTTONS, BUTTONS } from '@/lib/insteon'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  mode: { type: String, default: 'add' }, // 'add' | 'edit' | 'fix'
  device: { type: String, required: true },
  devices: { type: Array, default: () => [] },
  // { address, group, is_controller, data } — prefill (edit/fix) or null (add)
  initial: { type: Object, default: null },
  // (key) => partner info from partnerOf(); used for the checkbox wording
  partnerFor: { type: Function, default: () => null },
  // "<controller addr>|<group>" -> scene name
  sceneNames: { type: Object, default: () => ({}) },
  // async ({ record, original, partner }) => void; throw to show the error inline
  onSave: { type: Function, required: true },
})
const emit = defineEmits(['update:modelValue'])

const OTHER = '__other__'
const ADDR = /^[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}$/
const form = reactive({ is_controller: false, group: 1, data: [255, 28, 1], partner: true })
const otherChoice = ref(null)
const customAddress = ref('')
const error = ref('')
const saving = ref(false)

const deviceModel = computed(() => props.devices.find((d) => d.name === props.device)?.model)
const otherOptions = computed(() => [
  ...props.devices.filter((d) => d.name !== props.device).map((d) => ({ label: `${d.name} (${d.address})`, value: d.address.toUpperCase() })),
  { label: 'Other address…', value: OTHER },
])
const address = computed(() => (otherChoice.value === OTHER ? customAddress.value.trim().toUpperCase() : otherChoice.value) || '')
const addressValid = computed(() => ADDR.test(address.value) && address.value !== '00.00.00')
const groupValid = computed(() => Number.isInteger(form.group) && form.group >= 0 && form.group <= 255)
const byteValid = (v) => Number.isInteger(v) && v >= 0 && v <= 255
const valid = computed(() => addressValid.value && groupValid.value && form.data.every(byteValid))

const levelPct = computed(() => levelToPct(form.data[0] || 0))
const buttonOptions = computed(() => (isKeypad(deviceModel.value)
  ? KEYPAD_BUTTONS.map((b) => ({ label: `${b.label} (${b.value})`, value: b.value }))
  : BUTTONS.map((b) => ({ label: `${b.label} (${b.value})`, value: b.value }))))
const otherDevice = computed(() => props.devices.find((d) => d.address.toUpperCase() === address.value) || null)
const groupHint = computed(() => {
  const parts = []
  const ctrlModel = form.is_controller ? deviceModel.value : otherDevice.value?.model
  const btn = isKeypad(ctrlModel) && KEYPAD_BUTTONS.find((b) => b.value === form.group)
  if (btn) parts.push(`button ${btn.label} on ${form.is_controller ? props.device : otherDevice.value.name}`)
  const myAddr = props.devices.find((d) => d.name === props.device)?.address?.toUpperCase()
  const scene = props.sceneNames[`${form.is_controller ? myAddr : address.value}|${form.group}`]
  if (scene) parts.push(`scene “${scene}”`)
  return parts.join(' · ')
})

const keyChanged = computed(() => props.mode === 'edit' && props.initial && (
  props.initial.address.toUpperCase() !== address.value || props.initial.group !== form.group
  || props.initial.is_controller !== form.is_controller))
const partnerLabel = computed(() => {
  if (props.mode === 'fix' || !addressValid.value || !otherDevice.value) return ''
  const name = otherDevice.value.name
  if (props.mode === 'add') {
    const p = props.partnerFor({ address: address.value, group: form.group, is_controller: form.is_controller })
    return p?.exists ? '' : `Also add the matching ${form.is_controller ? 'responder' : 'controller'} record on ${name}`
  }
  if (!keyChanged.value) return ''
  const old = props.partnerFor(props.initial)
  return old?.exists ? `Also move the matching record on ${old.device}` : ''
})

function reset() {
  const i = props.initial
  form.is_controller = i ? !!i.is_controller : false
  form.group = i ? i.group : 1
  form.data = i ? [...i.data] : [255, 28, 1]
  form.partner = true
  const known = i && props.devices.some((d) => d.address.toUpperCase() === i.address.toUpperCase() && d.name !== props.device)
  otherChoice.value = i ? (known ? i.address.toUpperCase() : OTHER) : null
  customAddress.value = i && !known ? i.address.toUpperCase() : ''
  error.value = ''
}
watch(() => props.modelValue, (open) => { if (open) reset() })
// switching role on a new record swaps in that role's default bytes
watch(() => form.is_controller, (ctrl, was) => {
  if (props.mode === 'add' && ctrl !== was) form.data = ctrl ? [0, 0, form.group] : [255, 28, 1]
})

const title = computed(() => ({
  add: `Add a record on ${props.device}`,
  edit: `Edit record on ${props.device}`,
  fix: `Add the missing record on ${props.device}`,
}[props.mode]))

async function save() {
  error.value = ''
  saving.value = true
  try {
    await props.onSave({
      record: { address: address.value, group: form.group, is_controller: form.is_controller, data: [...form.data] },
      original: props.mode === 'edit' && props.initial
        ? { address: props.initial.address.toUpperCase(), group: props.initial.group, is_controller: !!props.initial.is_controller,
            ...(props.initial.is_controller ? {} : { button: props.initial.data[2] }) }
        : null,
      partner: !!partnerLabel.value && form.partner,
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
.helpers { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; }
</style>
