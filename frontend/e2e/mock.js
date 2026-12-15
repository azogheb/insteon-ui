// In-browser API mock for acceptance tests. Answers every /api request from the
// real-house fixture (snapshot of devices + ALDB working copies) and swallows the
// /ws socket. Nothing may reach the real backend: vite preview would otherwise
// proxy /api to localhost:8000, which talks to the real hub.
import fs from 'node:fs'

export const house = JSON.parse(fs.readFileSync(new URL('./fixtures/house.json', import.meta.url), 'utf8'))

export const validRecords = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)

const nameByAddr = Object.fromEntries(house.devices.map((d) => [d.address.toUpperCase(), d.name]))
export const linkedName = (r) => nameByAddr[r.addr.toUpperCase()] || r.addr

// `overrides.aldb[name]` replaces a device's working copy (e.g. to add pending
// changes); `overrides.sceneNames` sets the network scene names; requests are
// recorded on `page.apiCalls` so tests can assert what was sent;
// `overrides.ledBrightness[name]` is the level a device reports (unset: no answer);
// `overrides.diff` is the pending-changes list (the Write dialog);
// `overrides.config` is GET /config (the Settings page).
export async function mockApi(page, overrides = {}) {
  const aldb = { ...house.aldb, ...(overrides.aldb || {}) }
  page.apiCalls = page.apiCalls || []
  await page.routeWebSocket(/\/ws$/, () => { /* accept and stay silent */ })
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const path = decodeURIComponent(new URL(req.url()).pathname.replace(/^\/api/, ''))
    let body = null
    try { body = req.postDataJSON() } catch { /* not JSON */ }
    page.apiCalls.push({ method: req.method(), path, body })
    if (req.method() === 'POST' && (path === '/scenes/on' || path === '/scenes/off' || /^\/devices\/[^/]+\/(on|off)$/.test(path))) {
      return route.fulfill({ json: { ok: true } })
    }
    if (req.method() === 'POST' && path.endsWith('/led-brightness')) {
      return route.fulfill({ json: { ok: true, detail: { ok: true, level: body?.level } } })
    }
    if (req.method() === 'POST' && path.endsWith('/keybeep')) {
      return route.fulfill({ json: { ok: true, detail: { ok: true, on: body?.on } } })
    }
    if (req.method() !== 'GET') {
      return route.fulfill({ status: 403, json: { detail: 'acceptance tests are read-only' } })
    }
    if (path === '/system/status') {
      return route.fulfill({ json: { connected: true, hub_kind: 'sim', devices: house.devices.length, read_only: true } })
    }
    if (path === '/devices') return route.fulfill({ json: house.devices })
    if (path === '/config' && overrides.config) return route.fulfill({ json: overrides.config })
    if (path === '/aldb/diff') return route.fulfill({ json: overrides.diff || [] })
    if (path === '/scenes') return route.fulfill({ json: [] })
    if (path === '/scene-names') return route.fulfill({ json: overrides.sceneNames || {} })
    const m = path.match(/^\/aldb\/device\/(.+)$/)
    if (m) {
      return route.fulfill({ json: aldb[m[1]] || { device: m[1], loaded: false, records: [] } })
    }
    if (path.endsWith('/keybeep')) return route.fulfill({ json: { on: null } })
    const led = path.match(/^\/devices\/(.+)\/led-brightness$/)
    if (led) return route.fulfill({ json: { supported: true, level: overrides.ledBrightness?.[led[1]] ?? null } })
    return route.fulfill({ json: {} })
  })
}
