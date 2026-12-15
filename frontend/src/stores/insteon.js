import { defineStore } from 'pinia'
import { api } from '@/api'

export const useInsteonStore = defineStore('insteon', {
  state: () => ({
    status: { connected: false, hub_kind: '', devices: 0, read_only: true },
    devices: [],
    events: [],
    scenes: [],
    sceneNames: {}, // "<controller address>|<group>" -> name (network scenes)
    aldbCache: {}, // name -> aldb payload
    ws: null,
    wsConnected: false,
    _wsReconnect: null,
    progress: null, // { op, current, total, device, eta, done }
    pendingDiff: 0, // count of un-written offline changes
    dataVersion: 0, // bumped whenever the working copy is reloaded (e.g. revert)
    // live diagnostic activity, fed by 'diagnose' WS events
    diagActivity: { running: false, phase: null, count: 0, lastOffset: null, log: [] },
  }),
  getters: {
    deviceByName: (state) => (name) => state.devices.find((d) => d.name === name),
    controllableDevices: (state) => state.devices.filter((d) => d.model !== 'modem'),
    editsEnabled: (state) => !state.status.read_only,
  },
  actions: {
    async refreshStatus() {
      this.status = await api.status()
    },
    async loadDevices() {
      this.devices = await api.devices()
    },
    async readAldb(name) {
      // reads the offline working copy (instant); populate it via readAll()
      const data = await api.aldbDevice(name)
      this.aldbCache[name] = data
      return data
    },
    // every device's offline working copy (no hardware traffic)
    async loadAllAldb() {
      await Promise.all(this.devices.map((d) => this.readAldb(d.name).catch(() => null)))
    },
    async readAll() {
      const r = await api.aldbRead()
      await this.refreshDiff()
      return r
    },
    async readDevice(name) {
      const r = await api.aldbReadDevice(name)
      await this.readAldb(name)
      await this.refreshDiff()
      return r
    },
    async aldbRows(name) {
      return api.aldbRows(name)
    },
    async writeAldbSlots(name, slots) {
      return api.writeAldbSlots(name, slots)
    },
    async diagnose(name) {
      // reset the live activity so the dialog shows this run from scratch
      this.diagActivity = { running: true, phase: 'stream', count: 0, lastOffset: null, log: [] }
      try {
        return await api.aldbDiagnose(name)
      } finally {
        this.diagActivity.running = false
      }
    },
    async beep(name) {
      return api.deviceBeep(name)
    },
    async startLinking(group = 1, mode = 'controller') {
      return api.startLinking(group, mode)
    },
    async cancelLinking() {
      return api.cancelLinking()
    },
    async getKeyBeep(name) {
      return api.getKeyBeep(name)
    },
    async setKeyBeep(name, on) {
      return api.setKeyBeep(name, on)
    },
    async getLedBrightness(name) {
      return api.getLedBrightness(name)
    },
    async setLedBrightness(name, level) {
      return api.setLedBrightness(name, level)
    },
    async writeAll() {
      const r = await api.aldbWrite()
      await this.refreshDiff()
      return r
    },
    async writeDevice(name) {
      const r = await api.aldbWriteDevice(name)
      await this.readAldb(name)
      await this.refreshDiff()
      return r
    },
    async aldbDiff() {
      return api.aldbDiff()
    },
    async revertAll() {
      const r = await api.aldbRevert()
      this.aldbCache = {} // working copy changed — drop cached views
      this.dataVersion++
      await this.refreshDiff()
      return r
    },
    async revertDevice(name) {
      const r = await api.aldbRevertDevice(name)
      delete this.aldbCache[name]
      this.dataVersion++
      await this.refreshDiff()
      return r
    },
    async refreshDiff() {
      try { this.pendingDiff = (await api.aldbDiff()).length } catch { /* ignore */ }
    },
    async deviceOn(name, level = 255) {
      return api.deviceOn(name, level)
    },
    async deviceOff(name) {
      return api.deviceOff(name)
    },
    async link(body) {
      const r = await api.aldbLink(body); await this.refreshDiff(); return r
    },
    async setLinkLevel(body) {
      const r = await api.aldbLevel(body); await this.refreshDiff(); return r
    },
    // record-level offline edit (details page): add / change / move one record
    async upsertRecord(body) {
      const r = await api.aldbUpsertRecord(body); await this.refreshDiff(); return r
    },
    async removeLinkRecord(body) {
      const r = await api.aldbRemoveRecord(body); await this.refreshDiff(); return r
    },
    async removeDeviceLinks(body) {
      const r = await api.aldbRemoveDevice(body); await this.refreshDiff(); return r
    },
    async setSafeMode(enabled) {
      await api.setSafeMode(enabled)
      await this.refreshStatus()
    },
    async addDevice(d) {
      await api.addDevice(d)
      await this.loadDevices()
    },
    async deleteDevice(name) {
      await api.deleteDevice(name)
      await this.loadDevices()
    },
    async renameDevice(oldName, newName) {
      await api.renameDevice(oldName, newName)
      await this.loadDevices()
    },
    async syncDevices() {
      const r = await api.syncDevices()
      await this.loadDevices()
      return r
    },
    async autodiscover() {
      const r = await api.autodiscover()
      await this.loadDevices()
      return r
    },
    async loadEvents(params = { limit: 200 }) {
      this.events = await api.events(params)
    },
    // hub linking mode + extended 0x09 to the device (no set button); safe-mode guarded
    async remoteLink(name, group = 1) {
      return api.remoteLink(name, group)
    },
    async loadSceneNames() {
      try { this.sceneNames = await api.sceneNames() } catch { /* keep previous */ }
    },
    async setSceneName(key, name) {
      await api.setSceneName(key, name)
      await this.loadSceneNames()
    },
    async sceneOn(group) { return api.sceneOn(group) },
    async sceneOff(group) { return api.sceneOff(group) },
    async loadScenes() {
      this.scenes = await api.listScenes()
    },
    async saveScene(scene) {
      await api.saveScene(scene)
      await this.loadScenes()
    },
    async deleteScene(name) {
      await api.deleteScene(name)
      await this.loadScenes()
    },
    async applyScene(name) {
      return api.applyScene(name)
    },
    connectWebSocket() {
      if (this.ws) return
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${location.host}/ws`)
      ws.onopen = () => {
        this.wsConnected = true
        // resync after a (re)connect so state isn't stale following a backend restart
        this.refreshStatus().catch(() => {})
      }
      ws.onclose = () => {
        this.wsConnected = false
        this.ws = null
        // auto-reconnect so a backend restart doesn't silently kill live updates
        // (progress bar, event log). Retries every 2s until the backend is back.
        if (!this._wsReconnect) {
          this._wsReconnect = setTimeout(() => {
            this._wsReconnect = null
            this.connectWebSocket()
          }, 2000)
        }
      }
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'log' && msg.entry) {
          this.events.unshift(msg.entry)
          if (this.events.length > 500) this.events.pop()
        } else if (msg.type === 'progress') {
          this.progress = msg
          if (msg.done) setTimeout(() => { if (this.progress?.done) this.progress = null }, 1200)
        } else if (msg.type === 'diagnose') {
          const a = this.diagActivity
          if (!a) return
          a.phase = msg.phase
          let line = null
          if (msg.phase === 'stream' && msg.offset) {
            a.count = msg.count; a.lastOffset = msg.offset
            line = { text: `streamed ${msg.offset}${msg.stop ? '  ← STOP record' : ''}` }
          } else if (msg.phase === 'walk') {
            line = msg.source === 'start'
              ? { text: `bulk stream done (${msg.streamed} records) — walking the chain for gaps…`, head: true }
              : { text: `${msg.offset}: ${msg.source}`, miss: msg.source === 'MISS' }
          } else if (msg.phase === 'done') {
            line = { text: 'diagnostic complete', head: true }
          }
          if (line) { a.log.push(line); if (a.log.length > 300) a.log.shift() }
        }
      }
      this.ws = ws
    },
    sendWs(payload) {
      if (this.ws && this.wsConnected) this.ws.send(JSON.stringify(payload))
    },
  },
})
