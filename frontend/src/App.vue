<template>
  <router-view />
</template>

<script setup>
import { onMounted } from 'vue'
import { useInsteonStore } from '@/stores/insteon'

const store = useInsteonStore()

onMounted(async () => {
  await store.refreshStatus()
  await store.loadDevices()
  store.connectWebSocket()
})
</script>
