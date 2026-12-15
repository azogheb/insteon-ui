import axios from 'axios'
import { Notify } from 'quasar'

const http = axios.create({ baseURL: '/api' })

// Global failure visibility: every failed request raises a debug toast showing the
// endpoint, HTTP status and the backend's real error message — so nothing ever
// fails silently. Toasts are grouped per endpoint so a flurry collapses into one
// with a repeat counter instead of spamming. The error is still rejected so local
// handlers can add context or react.
http.interceptors.response.use(
  (r) => r,
  (err) => {
    const detail = err.response?.data?.detail || err.message || 'request failed'
    const status = err.response?.status
    const method = (err.config?.method || 'get').toUpperCase()
    const url = err.config?.url || ''
    Notify.create({
      type: 'negative',
      message: status ? `[${status}] ${method} ${url}` : `${method} ${url} — no response`,
      caption: String(detail),
      timeout: 9000,
      group: `${method} ${url}`,
      multiLine: true,
      actions: [{ icon: 'close', color: 'white', round: true, dense: true }],
    })
    return Promise.reject(new Error(detail))
  },
)

export const api = {
  status: () => http.get('/system/status').then((r) => r.data),
  connect: () => http.post('/system/connect').then((r) => r.data),
  disconnect: () => http.post('/system/disconnect').then((r) => r.data),
  devices: () => http.get('/devices').then((r) => r.data),
  readAldb: (name) => http.get(`/devices/${name}/aldb`).then((r) => r.data),
  deviceStatus: (name) => http.get(`/devices/${encodeURIComponent(name)}/status`).then((r) => r.data),
  deviceOn: (name, level = 255) => http.post(`/devices/${name}/on`, { level }).then((r) => r.data),
  deviceOff: (name) => http.post(`/devices/${name}/off`).then((r) => r.data),
  deviceBeep: (name) => http.post(`/devices/${encodeURIComponent(name)}/beep`).then((r) => r.data),
  remoteLink: (name, group = 1) => http.post(`/devices/${encodeURIComponent(name)}/remote-link`, { group }).then((r) => r.data),
  startLinking: (group = 1, mode = 'controller') => http.post('/system/linking/start', { group, mode }).then((r) => r.data),
  cancelLinking: () => http.post('/system/linking/cancel').then((r) => r.data),
  getKeyBeep: (name) => http.get(`/devices/${encodeURIComponent(name)}/keybeep`).then((r) => r.data),
  setKeyBeep: (name, on) => http.post(`/devices/${encodeURIComponent(name)}/keybeep`, { on }).then((r) => r.data),
  getLedBrightness: (name) => http.get(`/devices/${encodeURIComponent(name)}/led-brightness`).then((r) => r.data),
  setLedBrightness: (name, level) =>
    http.post(`/devices/${encodeURIComponent(name)}/led-brightness`, { level }).then((r) => r.data),
  addDevice: (d) => http.post('/devices', d).then((r) => r.data),
  deleteDevice: (name) => http.delete(`/devices/${encodeURIComponent(name)}`).then((r) => r.data),
  renameDevice: (name, newName) =>
    http.patch(`/devices/${encodeURIComponent(name)}/rename`, { name: newName }).then((r) => r.data),
  syncDevices: () => http.post('/devices/sync').then((r) => r.data),
  autodiscover: () => http.post('/devices/autodiscover').then((r) => r.data),
  reconnect: () => http.post('/system/reconnect').then((r) => r.data),
  detectModem: () => http.post('/system/detect-modem').then((r) => r.data),
  setSafeMode: (enabled) => http.put('/system/safe-mode', { enabled }).then((r) => r.data),
  link: (body) => http.post('/links', body).then((r) => r.data),
  unlink: (body) => http.request({ method: 'DELETE', url: '/links', data: body }).then((r) => r.data),
  removeLinkRecord: (body) => http.request({ method: 'DELETE', url: '/links/record', data: body }).then((r) => r.data),
  removeDeviceLinks: (body) => http.request({ method: 'DELETE', url: '/links/device', data: body }).then((r) => r.data),
  setLinkLevel: (body) => http.patch('/links/level', body).then((r) => r.data),
  sceneOn: (group) => http.post('/scenes/on', { group }).then((r) => r.data),
  sceneOff: (group) => http.post('/scenes/off', { group }).then((r) => r.data),
  discover: () => http.get('/discover').then((r) => r.data),
  events: (params) => http.get('/events', { params }).then((r) => r.data),
  // offline working-copy ALDB
  aldbRead: () => http.post('/aldb/read').then((r) => r.data),
  aldbReadDevice: (name) => http.post(`/aldb/read/device/${encodeURIComponent(name)}`).then((r) => r.data),
  aldbDiagnose: (name) => http.post(`/aldb/diagnose/${encodeURIComponent(name)}`).then((r) => r.data),
  aldbRows: (name) => http.get(`/devices/${encodeURIComponent(name)}/aldb/rows`).then((r) => r.data),
  writeAldbSlots: (name, slots) => http.post(`/devices/${encodeURIComponent(name)}/aldb/slots`, { slots }).then((r) => r.data),
  aldbWrite: () => http.post('/aldb/write').then((r) => r.data),
  aldbWriteDevice: (name) => http.post(`/aldb/write/device/${encodeURIComponent(name)}`).then((r) => r.data),
  aldbRevert: () => http.post('/aldb/revert').then((r) => r.data),
  aldbRevertDevice: (name) => http.post(`/aldb/revert/device/${encodeURIComponent(name)}`).then((r) => r.data),
  aldbDiff: () => http.get('/aldb/diff').then((r) => r.data),
  aldbDevice: (name) => http.get(`/aldb/device/${encodeURIComponent(name)}`).then((r) => r.data),
  aldbLink: (body) => http.post('/aldb/link', body).then((r) => r.data),
  aldbUpsertRecord: (body) => http.put('/aldb/record', body).then((r) => r.data),
  aldbRemoveRecord: (body) => http.request({ method: 'DELETE', url: '/aldb/record', data: body }).then((r) => r.data),
  aldbRemoveDevice: (body) => http.request({ method: 'DELETE', url: '/aldb/device', data: body }).then((r) => r.data),
  aldbLevel: (body) => http.patch('/aldb/level', body).then((r) => r.data),
  getConfig: () => http.get('/config').then((r) => r.data),
  updateHub: (body) => http.put('/config/hub', body).then((r) => r.data),
  sceneNames: () => http.get('/scene-names').then((r) => r.data),
  setSceneName: (key, name) => http.put(`/scene-names/${encodeURIComponent(key)}`, { name }).then((r) => r.data),
  listScenes: () => http.get('/scenes').then((r) => r.data),
  saveScene: (scene) => http.post('/scenes', scene).then((r) => r.data),
  deleteScene: (name) => http.delete(`/scenes/${encodeURIComponent(name)}`).then((r) => r.data),
  applyScene: (name) => http.post(`/scenes/${encodeURIComponent(name)}/apply`).then((r) => r.data),
}
