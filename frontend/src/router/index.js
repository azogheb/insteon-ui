import { createRouter, createWebHistory } from 'vue-router'
import MainLayout from '@/layouts/MainLayout.vue'

const routes = [
  {
    path: '/',
    component: MainLayout,
    children: [
      { path: '', redirect: '/devices' },
      { path: 'devices', name: 'devices', component: () => import('@/pages/DevicesPage.vue') },
      { path: 'devices/:name', name: 'device', component: () => import('@/pages/DeviceDetailPage.vue') },
      { path: 'links', name: 'links', component: () => import('@/pages/LinkGraphPage.vue') },
      { path: 'hub', name: 'hub', component: () => import('@/pages/HubCheckPage.vue') },
      { path: 'scenes', name: 'scenes', component: () => import('@/pages/ScenesPage.vue') },
      { path: 'events', name: 'events', component: () => import('@/pages/EventLogPage.vue') },
      { path: 'settings', name: 'settings', component: () => import('@/pages/SettingsPage.vue') },
    ],
  },
]

export default createRouter({
  history: createWebHistory(),
  routes,
})
