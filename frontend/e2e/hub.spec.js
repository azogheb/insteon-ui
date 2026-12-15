// Hub check acceptance tests (mocked) — v0.4.0 phase 6 (docs/scenes_design.md, H1–H2).
import { test, expect } from '@playwright/test'
import { mockApi, house } from './mock.js'
import { hubIssues } from './expect.js'

const HUBM = new Set(['2413U', '2448A7', 'modem'])
const hub = house.devices.find((d) => HUBM.has(d.model))
const recs = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)
const has = (name, addr, g, ctrl) => recs(name).some((x) => x.addr.toUpperCase() === addr.toUpperCase() && x.group === g && x.is_controller === ctrl)
// independent per-group hearing state
function hearState(d, g) {
  const dev = has(d.name, hub.address, g, true)
  const h = has(hub.name, d.address, g, false)
  return dev && h ? 'ok' : dev ? 'deaf' : h ? 'unconfirmed' : 'missing'
}
function controlState(d) {
  const h = has(hub.name, d.address, 0, true)
  const dev = has(d.name, hub.address, 0, false)
  return h && dev ? 'ok' : h ? 'no-device-record' : dev ? 'no-hub-record' : 'missing'
}
const devices = house.devices.filter((d) => !HUBM.has(d.model))

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  await mockApi(page)
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))

test('H1 hub check states match the fixture', async ({ page }) => {
  await page.goto('/hub')
  await expect(page.getByTestId('hub-row')).toHaveCount(devices.length)
  for (const d of devices) {
    const row = page.locator(`[data-testid="hub-row"][data-device="${d.name}"]`)
    await expect(row, d.name).toHaveAttribute('data-control', controlState(d))
    await expect(row, d.name).toHaveAttribute('data-issues', String(hubIssues(d.name)))
    const groups = d.model === '2487S' ? [1, 3, 4, 5, 6] : [1]
    for (const g of groups) {
      await expect(row.locator(`[data-testid="hear-chip"][data-group="${g}"]`), `${d.name} g${g}`).toHaveAttribute('data-state', hearState(d, g))
    }
  }
  const withIssues = devices.filter((d) => hubIssues(d.name) > 0).length
  await expect(page.getByTestId('hub-issue-count')).toHaveText(String(withIssues))
  expect(withIssues, 'the fixture has hub issues to show').toBeGreaterThan(0)
})

test('H2 hub membership does not affect scene health; deaf hubs are flagged', async ({ page }) => {
  await page.goto('/scenes')
  await expect(page.getByTestId('scene-card').first()).toBeVisible()
  // every card's health is computed from its non-hub members only
  const cards = await page.getByTestId('scene-card').all()
  for (const c of cards) {
    const states = await c.locator('[data-testid="scene-member-row"]').evaluateAll((rs, hubName) =>
      rs.filter((r) => r.dataset.member !== hubName).map((r) => r.dataset.state), hub.name)
    if (!states.length) continue
    const live = states.filter((s) => s !== 'removing')
    const expectHealth = !live.length ? 'deleting'
      : !live.some((s) => s === 'ok' || s === 'unconfirmed') && live.includes('broken') ? 'dead'
        : live.every((s) => s === 'ok') ? 'working' : 'partial'
    await expect(c).toHaveAttribute('data-health', expectHealth)
  }
  // a scene whose controller lists the hub while the hub lacks the responder shows the chip
  const deafHubMember = page.locator(`[data-testid="scene-member-row"][data-member="${hub.name}"][data-state="broken"]`)
  const n = await deafHubMember.count()
  await expect(page.getByTestId('scene-hub-deaf')).toHaveCount(n)
})

test('H5 a device whose read was refused offers Link remotely', async ({ page }) => {
  const cc = house.devices.find((d) => d.name === 'China Cabinet')
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await mockApi(page, { aldb: { [cc.name]: { ...house.aldb[cc.name], loaded: true, complete: false, records: [] } } })
  await page.route('**/api/system/status', (r) => r.fulfill({ json: { connected: true, hub_kind: 'sim', devices: 13, read_only: false } }))
  await page.route('**/api/devices/*/remote-link', (r) => r.fulfill({ json: { ok: false, detail: { reply: 'nak', nak_code: 'FF', linked: false, hub_linking: true } } }))
  await page.goto('/hub')
  const row = page.locator(`[data-testid="hub-row"][data-device="${cc.name}"]`)
  await expect(row.getByTestId('hub-incomplete')).toBeVisible()
  await expect(row).toHaveAttribute('data-issues', '0') // not judged
  await row.getByTestId('hub-remote-link').click()
  await expect(page.getByText('refused (NAK FF: hub not in its link database)')).toBeVisible()
})
