<template>
  <q-page padding>
    <div class="row items-center q-mb-lg">
      <div class="text-h5 text-weight-bold">Event log</div>
      <q-space />
      <q-btn-toggle v-model="filterDir" no-caps unelevated dense
        toggle-color="primary" color="grey-3" text-color="grey-8"
        :options="[{ label: 'All', value: '' }, { label: 'Out', value: 'OUT' }, { label: 'In', value: 'IN' }]" />
      <q-input v-model="filterAddr" label="Filter address" dense outlined clearable
               class="q-ml-md" style="width: 200px">
        <template #prepend><q-icon name="search" /></template>
      </q-input>
      <q-btn class="q-ml-sm" flat round icon="refresh" @click="reload" />
    </div>

    <q-table :rows="rows" :columns="columns" row-key="seq" flat bordered
             :pagination="{ rowsPerPage: 50, sortBy: 'seq', descending: true }"
             :rows-per-page-options="[25, 50, 100, 0]" wrap-cells>
      <template #body-cell-time="props">
        <q-td :props="props" class="mono">{{ fmtTime(props.row.ts) }}</q-td>
      </template>
      <template #body-cell-direction="props">
        <q-td :props="props">
          <q-badge :color="props.row.direction === 'OUT' ? 'primary' : 'teal'"
                   :label="props.row.direction" />
        </q-td>
      </template>
      <template #body-cell-name="props">
        <q-td :props="props" class="text-weight-medium">{{ props.row.name }}</q-td>
      </template>
      <template #body-cell-hex="props">
        <q-td :props="props"><span class="mono">{{ props.row.hex }}</span></q-td>
      </template>
    </q-table>
  </q-page>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useInsteonStore } from '@/stores/insteon'

const store = useInsteonStore()
const filterDir = ref('')
const filterAddr = ref('')

const columns = [
  { name: 'time', label: 'Time', field: 'ts', align: 'left', sortable: true },
  { name: 'direction', label: 'Dir', field: 'direction', align: 'left', sortable: true },
  { name: 'name', label: 'Message', field: 'name', align: 'left', sortable: true },
  { name: 'from_addr', label: 'From', field: 'from_addr', align: 'left' },
  { name: 'to_addr', label: 'To', field: 'to_addr', align: 'left' },
  { name: 'hex', label: 'Bytes', field: 'hex', align: 'left' },
]

function fmtTime(ts) {
  if (!ts) return '—'
  const d = new Date(ts * 1000)
  const ms = String(d.getMilliseconds()).padStart(3, '0')
  return `${d.toLocaleTimeString([], { hour12: false })}.${ms}`
}

const rows = computed(() =>
  store.events.filter((e) => {
    if (filterDir.value && e.direction !== filterDir.value) return false
    if (filterAddr.value) {
      const a = filterAddr.value.toUpperCase()
      if (!(e.from_addr || '').includes(a) && !(e.to_addr || '').includes(a)) return false
    }
    return true
  }),
)

async function reload() {
  await store.loadEvents({ limit: 300 })
}

onMounted(reload)
</script>
