// Hub fix acceptance tests — v0.4.0 phase 6 (docs/scenes_design.md, H3–H4). Runs
// against the REAL backend in simulated-hub mode (throwaway fixture copy). Serial.
import { test, expect } from '@playwright/test'
import { house } from './mock.js'
import { hubIssues } from './expect.js'

test.describe.configure({ mode: 'serial' })

const HUBM = new Set(['2413U', '2448A7', 'modem'])
const hub = house.devices.find((d) => HUBM.has(d.model))
const devices = house.devices.filter((d) => !HUBM.has(d.model))
const recs = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)
const has = (name, addr, g, ctrl) => recs(name).some((x) => x.addr.toUpperCase() === addr.toUpperCase() && x.group === g && x.is_controller === ctrl)
// independent count of records needed to complete hearing + control for a device
function missingRecords(d) {
  let n = 0
  for (const g of d.model === '2487S' ? [1, 3, 4, 5, 6] : [1]) {
    n += has(d.name, hub.address, g, true) ? 0 : 1
    n += has(hub.name, d.address, g, false) ? 0 : 1
  }
  n += has(hub.name, d.address, 0, true) ? 0 : 1
  n += has(d.name, hub.address, 0, false) ? 0 : 1
  return n
}

let pageErrors
test.beforeEach(async ({ page, request, baseURL }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  expect((await request.post(`${baseURL}/api/aldb/revert`)).ok()).toBe(true)
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))
const row = (page, name) => page.locator(`[data-testid="hub-row"][data-device="${name}"]`)

test('H3 link everything to the hub, then revert', async ({ page }) => {
  await page.goto('/hub')
  await expect(page.getByTestId('hub-row')).toHaveCount(devices.length)
  const withIssues = devices.filter((d) => hubIssues(d.name) > 0)
  await expect(page.getByTestId('hub-issue-count')).toHaveText(String(withIssues.length))

  await page.getByTestId('hub-fix-all').click()
  const total = withIssues.reduce((n, d) => n + missingRecords(d), 0)
  await expect(page.getByTestId('hub-fix-all-preview')).toContainText(`${total} record(s) to add across ${withIssues.length} device(s)`)
  await page.getByTestId('hub-fix-all-confirm').click()
  await expect(page.getByTestId('hub-fix-all-dialog')).toBeHidden()

  await expect(page.getByTestId('hub-issue-count')).toHaveText('0')
  for (const d of devices) await expect(row(page, d.name)).toHaveAttribute('data-issues', '0')
  await expect(page.getByTestId('hub-pending')).toContainText(`${total} unsynced`)

  await page.getByTestId('hub-revert').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Revert all' }).click()
  await expect(page.getByTestId('hub-issue-count')).toHaveText(String(withIssues.length))
})

test('H4 fix one device; unticked devices are left alone', async ({ page }) => {
  await page.goto('/hub')
  const garage = house.devices.find((d) => d.name === 'Garage')
  expect(hubIssues('Garage'), 'Garage has hub issues in the fixture').toBeGreaterThan(0)
  await row(page, 'Garage').getByTestId('hub-fix').click()
  await expect(row(page, 'Garage')).toHaveAttribute('data-issues', '0')
  await expect(page.getByTestId('hub-pending')).toContainText(`${missingRecords(garage)} unsynced`)
  // everyone else unchanged
  for (const d of devices.filter((x) => x.name !== 'Garage')) {
    await expect(row(page, d.name)).toHaveAttribute('data-issues', String(hubIssues(d.name)))
  }

  await page.getByTestId('hub-fix-all').click()
  await page.getByTestId('fix-all-Kitchen Keypad').click() // untick
  await page.getByTestId('hub-fix-all-confirm').click()
  await expect(page.getByTestId('hub-fix-all-dialog')).toBeHidden()
  await expect(row(page, 'Kitchen Keypad')).toHaveAttribute('data-issues', String(hubIssues('Kitchen Keypad')))
  for (const d of devices.filter((x) => x.name !== 'Kitchen Keypad')) {
    await expect(row(page, d.name)).toHaveAttribute('data-issues', '0')
  }
})
