// README screenshots, from the mocked API (e2e/fixtures/house.json) so they are
// reproducible without a hub. Opt-in; regenerate after UI changes with:
//   SCREENSHOTS=1 npx playwright test readme-shots --project=chromium
// Output: ../docs/screenshots/*.png (committed, referenced by README.md).
import { test, expect } from '@playwright/test'
import { mockApi, house } from './mock.js'

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to regenerate the README screenshots')
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

const OUT = '../docs/screenshots'
const addr = (n) => house.devices.find((d) => d.name === n).address.toUpperCase()
const settle = (page) => page.waitForTimeout(600) // animations / layout

test('devices', async ({ page }) => {
  await mockApi(page)
  await page.goto('/devices')
  await expect(page.getByTestId('device-card').first()).toBeVisible()
  await settle(page)
  await page.screenshot({ path: `${OUT}/devices.png` })
})

test('device detail', async ({ page }) => {
  await mockApi(page, { ledBrightness: { 'Kitchen Keypad': 0x40 } })
  await page.goto(`/devices/${encodeURIComponent('Kitchen Keypad')}`)
  await expect(page.getByTestId('led-value')).toHaveText(/%/)
  await settle(page)
  await page.screenshot({ path: `${OUT}/device-detail.png` })
})

test('link graph', async ({ page }) => {
  await mockApi(page)
  await page.goto(`/links?device=${encodeURIComponent('Kitchen Keypad')}`)
  await page.locator('g.link-edge').first().waitFor()
  await settle(page)
  await page.screenshot({ path: `${OUT}/link-graph.png` })
})

test('scenes', async ({ page }) => {
  await mockApi(page, { sceneNames: { [`${addr('Kitchen Keypad')}|3`]: 'Cooking' } })
  await page.goto('/scenes')
  await expect(page.getByTestId('scene-card').first()).toBeVisible()
  await settle(page)
  await page.screenshot({ path: `${OUT}/scenes.png` })
})

test('scene editor', async ({ page }) => {
  await mockApi(page, { sceneNames: { [`${addr('Kitchen Keypad')}|3`]: 'Cooking' } })
  await page.goto('/scenes')
  await page.locator(`[data-testid="scene-card"][data-key="${addr('Kitchen Keypad')}|3"]`).getByTestId('scene-edit').click()
  await expect(page.getByTestId('scene-dialog')).toBeVisible()
  await settle(page)
  await page.screenshot({ path: `${OUT}/scene-editor.png` })
})

test('hub check', async ({ page }) => {
  await mockApi(page)
  await page.goto('/hub')
  await page.waitForLoadState('networkidle')
  await settle(page)
  await page.screenshot({ path: `${OUT}/hub-check.png` })
})

test('write dialog', async ({ page }) => {
  const kk = addr('Kitchen Keypad')
  const hub = addr('HUB')
  await mockApi(page, { diff: [
    { device: 'HUB', action: 'add', controller: true, group: 4, address: addr('Dining Table'), target: 'Dining Table', level: 0, ramp: 0, button: 4, old_level: null },
    { device: 'Dining Table', action: 'add', controller: false, group: 4, address: hub, target: 'HUB', level: 100, ramp: 28, button: 1, old_level: null },
    { device: 'Kitchen Counter', action: 'modify', controller: false, group: 3, address: kk, target: 'Kitchen Keypad', level: 60, ramp: 28, button: 1, old_level: 100 },
    { device: 'Kitchen Keypad', action: 'remove', controller: true, group: 6, address: addr('China Cabinet'), target: 'China Cabinet', level: 0, ramp: 0, button: 6, old_level: null },
  ] })
  await page.goto('/devices')
  await expect(page.getByTestId('device-card').first()).toBeVisible()
  await page.getByRole('button', { name: /Write/ }).first().click()
  await expect(page.getByText(/change\(s\)/).first()).toBeVisible()
  await settle(page)
  await page.screenshot({ path: `${OUT}/write-dialog.png` })
})

test('phone', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true })
  const page = await ctx.newPage()
  await mockApi(page)
  await page.goto('/scenes')
  await expect(page.getByTestId('scene-card').first()).toBeVisible()
  await settle(page)
  await page.screenshot({ path: `${OUT}/phone-scenes.png` })
  await ctx.close()
})
