<template>
  <div class="dnode" :class="{ 'dnode--center': data.isCenter }" :style="{ width: `${NODE_WIDTH}px` }">
    <div class="dnode__title">
      <q-icon :name="icon" size="16px" class="q-mr-xs dnode__icon" :data-icon="icon" />
      <span class="dnode__name">{{ data.label }}</span>
      <q-icon v-if="data.noHubLink" name="link_off" size="16px" class="dnode__badge-nohub"
              aria-label="No hub link">
        <q-tooltip>No hub link — this device's link database has no record for the hub,
          so the hub can't hear it. Re-link it to the hub when you can reach it.</q-tooltip>
      </q-icon>
    </div>
    <div class="dnode__row" v-for="(row, idx) in rows" :key="idx"
         :class="{ 'dnode__row--sub': idx > 0 }">
      <span class="dnode__row-label">{{ row.label }}</span>
    </div>

    <!-- handles face the centre column; one per row per side (#3) -->
    <template v-for="side in data.handleSides" :key="side">
      <Handle v-for="(row, idx) in rows" :key="side + idx" type="source"
              :position="side === 'l' ? Position.Left : Position.Right" :id="row[side]"
              :style="hStyle(idx)" class="dnode__handle" />
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { NODE_TITLE, NODE_ROW, NODE_WIDTH } from '@/lib/graph'
import { deviceIcon } from '@/lib/insteon'

const props = defineProps({ data: { type: Object, required: true } })

const rows = computed(() => {
  const r = [{ label: 'Device', l: 'l', r: 'r' }]
  if (props.data.isKeypad) {
    props.data.buttons.forEach((b) => r.push({ label: b.label, l: `l-${b.value}`, r: `r-${b.value}` }))
  }
  return r
})

const icon = computed(() => deviceIcon(props.data.product, props.data.model))  // #11

function hStyle(idx) {
  return { top: `${NODE_TITLE + idx * NODE_ROW + NODE_ROW / 2}px` }
}
</script>

<style>
.dnode {
  box-sizing: border-box;
  border-radius: 12px;
  background: #fff;
  border: 1px solid #e2e8f0;
  box-shadow: 0 2px 12px rgba(15, 23, 42, 0.1);
  overflow: hidden;
  font-size: 13px;
  transition: opacity 0.15s;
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
.dnode__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dnode__badge-nohub {
  margin-left: 6px;
  color: #fde68a;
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
  background: #6366f1;
}
</style>
