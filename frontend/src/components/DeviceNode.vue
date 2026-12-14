<template>
  <div class="dnode" :class="{ 'dnode--center': data.isCenter }">
    <div class="dnode__title">
      <q-icon :name="icon" size="16px" class="q-mr-xs" />
      {{ data.label }}
    </div>
    <div class="dnode__row" v-for="(row, idx) in rows" :key="idx"
         :class="{ 'dnode__row--sub': idx > 0 }">
      <span class="dnode__in-label">{{ idx === 0 ? '' : '' }}</span>
      <span class="dnode__row-label">{{ row.label }}</span>
    </div>

    <!-- input handles (left) -->
    <Handle v-for="(row, idx) in rows" :key="'in' + idx" type="target"
            :position="Position.Left" :id="row.in" :style="hStyle(idx)" class="dnode__handle dnode__handle--in" />
    <!-- output handles (right) -->
    <Handle v-for="(row, idx) in rows" :key="'out' + idx" type="source"
            :position="Position.Right" :id="row.out" :style="hStyle(idx)" class="dnode__handle dnode__handle--out" />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'

const props = defineProps({ data: { type: Object, required: true } })

const TITLE = 34
const ROW = 28

const rows = computed(() => {
  const r = [{ label: 'Device', in: 'in', out: 'out' }]
  if (props.data.isKeypad) {
    props.data.buttons.forEach((b) => r.push({ label: b.label, in: `in-${b.value}`, out: `out-${b.value}` }))
  }
  return r
})

const icon = computed(() =>
  ({ '2477D': 'lightbulb', '2477S': 'toggle_on', '2487S': 'dialpad', modem: 'router' }[props.data.model] || 'device_hub'))

function hStyle(idx) {
  return { top: `${TITLE + idx * ROW + ROW / 2}px` }
}
</script>

<style>
.dnode {
  min-width: 170px;
  border-radius: 12px;
  background: #fff;
  border: 1px solid #e2e8f0;
  box-shadow: 0 2px 12px rgba(15, 23, 42, 0.1);
  overflow: hidden;
  font-size: 13px;
}
.dnode--center {
  border: 2px solid #6366f1;
  box-shadow: 0 8px 24px rgba(99, 102, 241, 0.28);
}
.dnode__title {
  height: 34px;
  display: flex;
  align-items: center;
  padding: 0 12px;
  font-weight: 600;
  color: #fff;
  background: linear-gradient(135deg, #6366f1, #8b5cf6);
}
.dnode__row {
  height: 28px;
  display: flex;
  align-items: center;
  padding: 0 14px;
  color: #334155;
  border-top: 1px solid #f1f5f9;
}
.dnode__row--sub { color: #475569; }
.dnode__row-label { flex: 1; }
.dnode__handle {
  width: 11px;
  height: 11px;
  border: 2px solid #fff;
}
.dnode__handle--in { background: #14b8a6; }
.dnode__handle--out { background: #6366f1; }
</style>
