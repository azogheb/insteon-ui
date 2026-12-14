<template>
  <q-page padding>
    <div class="row items-center q-mb-lg">
      <div class="text-h5 text-weight-bold">Scenes</div>
      <q-space />
      <q-btn color="primary" unelevated icon="add" label="New scene" @click="openNew" />
    </div>

    <div v-if="!store.scenes.length" class="text-grey-6 q-pa-xl text-center">
      <q-icon name="movie" size="48px" class="q-mb-sm" /><br />
      No scenes yet. Create one to control several devices with a single group.
    </div>

    <div class="row q-col-gutter-md">
      <div v-for="s in store.scenes" :key="s.name" class="col-12 col-sm-6 col-md-4">
        <q-card flat bordered>
          <q-card-section class="row items-center">
            <q-avatar color="accent" text-color="white" icon="movie" />
            <div class="q-ml-md">
              <div class="text-subtitle1 text-weight-medium">{{ s.name }}</div>
              <div class="text-caption text-grey-7">group {{ s.group }} · {{ s.members.length }} devices</div>
              <div v-if="s.keypad" class="text-caption text-primary">
                <q-icon name="dialpad" size="14px" /> {{ s.keypad }} · {{ btnLabel(s.button) }}
              </div>
            </div>
          </q-card-section>
          <q-list dense>
            <q-item v-for="m in s.members" :key="m.device">
              <q-item-section avatar><q-icon name="lightbulb" color="grey-5" size="18px" /></q-item-section>
              <q-item-section>{{ m.device }}</q-item-section>
              <q-item-section side class="text-caption">{{ levelPct(m.data[0]) }}%</q-item-section>
            </q-item>
          </q-list>
          <q-separator />
          <q-card-actions>
            <q-btn flat dense color="positive" icon="play_arrow" label="On" @click="trigger(s, true)" />
            <q-btn flat dense color="grey-8" icon="stop" label="Off" @click="trigger(s, false)" />
            <q-space />
            <q-btn flat dense color="primary" icon="cable" label="Wire up" @click="apply(s)" />
            <q-btn flat dense round color="negative" icon="delete" @click="remove(s)" />
          </q-card-actions>
        </q-card>
      </div>
    </div>

    <!-- editor -->
    <q-dialog v-model="editor.open">
      <q-card style="min-width: 440px">
        <q-card-section class="bg-accent text-white text-h6">New scene</q-card-section>
        <q-card-section class="q-gutter-md">
          <q-input v-model="editor.name" outlined dense label="Scene name" autofocus />
          <q-input v-model.number="editor.group" type="number" outlined dense label="Group number"
                   hint="A unique channel across your network" />
          <div class="row q-col-gutter-sm">
            <q-select class="col" v-model="editor.keypad" :options="keypadOptions" emit-value map-options
                      outlined dense clearable label="Triggered by keypad (optional)" />
            <q-select v-if="editor.keypad" class="col-5" v-model="editor.button" :options="BUTTONS"
                      emit-value map-options outlined dense label="Button" />
          </div>
          <div class="text-subtitle2">Members</div>
          <div v-for="(m, i) in editor.members" :key="i" class="row items-center q-gutter-sm">
            <q-select v-model="m.device" :options="deviceNames" outlined dense label="Device" class="col" />
            <div class="col-4">
              <div class="text-caption">{{ m.pct }}%</div>
              <q-slider v-model="m.pct" :min="0" :max="100" dense color="primary" />
            </div>
            <q-btn flat round dense icon="close" color="grey-6" @click="editor.members.splice(i, 1)" />
          </div>
          <q-btn flat dense color="primary" icon="add" label="Add device" @click="addMember" />
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancel" v-close-popup />
          <q-btn unelevated color="accent" label="Save" :disable="!editor.name" @click="save" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-page>
</template>

<script setup>
import { reactive, computed, onMounted } from 'vue'
import { useQuasar } from 'quasar'
import { useInsteonStore } from '@/stores/insteon'
import { api } from '@/api'
import { levelToPct, pctToLevel, BUTTONS, buttonLabel } from '@/lib/insteon'

const store = useInsteonStore()
const $q = useQuasar()
const deviceNames = computed(() =>
  store.devices.filter((d) => d.model !== 'modem').map((d) => d.name))
const keypadOptions = computed(() =>
  store.devices.filter((d) => d.model === '2487S').map((d) => ({ label: d.name, value: d.name })))
const levelPct = levelToPct
const btnLabel = buttonLabel

const editor = reactive({ open: false, name: '', group: 1, members: [], keypad: null, button: 3 })
function openNew() {
  Object.assign(editor, { open: true, name: '', group: suggestGroup(), members: [], keypad: null, button: 3 })
}
function suggestGroup() {
  const used = new Set(store.scenes.map((s) => s.group))
  let g = 1
  while (used.has(g)) g++
  return g
}
function addMember() {
  editor.members.push({ device: deviceNames.value[0] || '', pct: 100 })
}
async function save() {
  const scene = {
    name: editor.name,
    group: editor.group,
    keypad: editor.keypad || null,
    button: editor.button,
    members: editor.members
      .filter((m) => m.device)
      .map((m) => ({ device: m.device, role: 'responder', data: [pctToLevel(m.pct), 28, 1] })),
  }
  await store.saveScene(scene)
  editor.open = false
  $q.notify({ type: 'positive', message: `Scene "${scene.name}" saved` })
}
async function remove(s) {
  await store.deleteScene(s.name)
  $q.notify({ message: `Deleted "${s.name}"` })
}
async function apply(s) {
  $q.notify({ message: `Wiring up "${s.name}"…` })
  try {
    await store.applyScene(s.name)
    $q.notify({ type: 'positive', message: `"${s.name}" wired up on the devices` })
  } catch (e) {
    $q.notify({ type: 'negative', message: `Failed: ${e}` })
  }
}
async function trigger(s, on) {
  if (on) await api.sceneOn(s.group)
  else await api.sceneOff(s.group)
  $q.notify({ message: `Scene ${s.name} ${on ? 'on' : 'off'}`, timeout: 900 })
}

onMounted(() => store.loadScenes())
</script>
