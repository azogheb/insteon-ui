<template>
  <!-- data-link-* describe the link for acceptance tests and debugging -->
  <g class="link-edge" :data-link-source="source" :data-link-target="target"
     :data-link-sh="sourceHandleId || ''" :data-link-th="targetHandleId || ''"
     :data-link-kind="data?.controller ? 'ctrl' : 'resp'" :data-link-status="data?.status || ''"
     :data-link-hub="data?.hub ? '1' : ''" :data-link-count="data?.count || 1">
    <BaseEdge :id="id" :path="geo.path" :marker-end="markerEnd" :style="style"
              :label="text || undefined" :label-x="geo.labelX" :label-y="geo.labelY"
              :label-style="labelStyle" :label-show-bg="true" :label-bg-style="labelBgStyle"
              :label-bg-padding="[5, 3]" :label-bg-border-radius="5" :interaction-width="18" />
  </g>
</template>

<script setup>
// Custom edge: geometry from the pure linkPath() — control points leave each
// handle on its own side, so the curve stays in the gap between columns; parallel
// edges are separated vertically by data.offset (assignOffsets in graph.js).
import { computed } from 'vue'
import { BaseEdge } from '@vue-flow/core'
import { linkPath } from '@/lib/graph'

// Vue Flow passes every edge prop; only the declared ones are used.
defineOptions({ inheritAttrs: false })

const props = defineProps({
  id: { type: String, required: true },
  source: { type: String, default: '' },
  target: { type: String, default: '' },
  sourceHandleId: { type: String, default: null },
  targetHandleId: { type: String, default: null },
  sourceX: { type: Number, required: true },
  sourceY: { type: Number, required: true },
  targetX: { type: Number, required: true },
  targetY: { type: Number, required: true },
  sourcePosition: { type: String, default: 'right' },
  targetPosition: { type: String, default: 'left' },
  markerEnd: { type: String, default: undefined },
  style: { type: Object, default: () => ({}) },
  data: { type: Object, default: () => ({}) },
})

const geo = computed(() => linkPath({
  sx: props.sourceX, sy: props.sourceY, tx: props.targetX, ty: props.targetY,
  sourcePos: props.sourcePosition, targetPos: props.targetPosition,
  offset: props.data?.offset || 0,
  labelT: props.data?.labelT ?? 0.5,
}))
// short label when idle, full sentence when hovered/selected (#9)
const text = computed(() => (props.data?.active ? props.data?.labelFull : props.data?.labelShort) || '')
const labelStyle = computed(() => ({
  fill: props.style?.stroke, fontWeight: 600, fontSize: '11px', opacity: props.data?.dim ? 0.15 : 1,
}))
const labelBgStyle = computed(() => ({
  fill: '#fff', stroke: props.style?.stroke, strokeWidth: 0.6, opacity: props.data?.dim ? 0.15 : 0.94,
}))
</script>
