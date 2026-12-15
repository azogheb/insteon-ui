// Device settings acceptance tests (mocked API) — docs/device_settings_design.md.
// The percent mapping is recomputed here rather than imported from src/lib.
import { test, expect } from '@playwright/test'
import { mockApi } from './mock.js'

const pct = (v) => Math.round((v * 100) / 127)

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))

const open = async (page, name) => {
  await page.goto(`/devices/${encodeURIComponent(name)}`)
  await expect(page.getByTestId('device-title')).toHaveText(name)
}
// click the very ends of the slider track (a click = press + release -> one @change)
async function clickSlider(page, where) {
  const box = await page.getByTestId('led-slider').boundingBox()
  const x = where === 'min' ? box.x + 1 : box.x + box.width - 1
  await page.mouse.click(x, box.y + box.height / 2)
}
const ledPosts = (page) => page.apiCalls.filter((c) => c.method === 'POST' && c.path.endsWith('/led-brightness'))

test('DS1 the backlight brightness is read from the device and shown in percent', async ({ page }) => {
  await mockApi(page, { ledBrightness: { 'Kitchen Keypad': 0x40 } })
  await open(page, 'Kitchen Keypad')
  const card = page.getByTestId('device-settings')
  await expect(card).toContainText('Button backlight brightness')
  await expect(card.getByTestId('led-value')).toHaveText(`${pct(0x40)}%`)
  expect(page.apiCalls.some((c) => c.method === 'GET' && c.path === '/devices/Kitchen Keypad/led-brightness')).toBe(true)
})

test('DS2 releasing the slider sends one level within the device range 0–127', async ({ page }) => {
  await mockApi(page, { ledBrightness: { 'Master Bedroom': 0x40 } })
  await open(page, 'Master Bedroom')
  await expect(page.getByTestId('device-settings')).toContainText('Status LED brightness')
  await expect(page.getByTestId('led-value')).toHaveText(`${pct(0x40)}%`)
  await clickSlider(page, 'min')
  await expect.poll(() => ledPosts(page).map((c) => c.body)).toEqual([{ level: 0 }])
  await expect(page.getByTestId('led-value')).toHaveText('0%')
  await clickSlider(page, 'max')
  await expect.poll(() => ledPosts(page).map((c) => c.body)).toEqual([{ level: 0 }, { level: 127 }])
  await expect(page.getByTestId('led-value')).toHaveText('100%')
})

test('DS3 a device that does not answer shows "unknown" but can still be set', async ({ page }) => {
  await mockApi(page)
  await open(page, 'Garage')
  await expect(page.getByTestId('led-value')).toHaveText('unknown')
  await clickSlider(page, 'max')
  await expect.poll(() => ledPosts(page).map((c) => c.body)).toEqual([{ level: 127 }])
  await expect(page.getByTestId('led-value')).toHaveText('100%')
})

test('DS4 key beep toggles from the same card', async ({ page }) => {
  await mockApi(page)
  await open(page, 'Hall Keypad')
  await page.getByTestId('keybeep-toggle').click()
  await expect.poll(() => page.apiCalls.filter((c) => c.method === 'POST' && c.path.endsWith('/keybeep')).map((c) => c.body))
    .toEqual([{ on: true }])
  await expect(page.getByTestId('keybeep-toggle')).toContainText('(on)')
})

test('DS5 the hub has no settings card and is never asked', async ({ page }) => {
  await mockApi(page)
  await open(page, 'HUB')
  await expect(page.getByTestId('device-settings')).toHaveCount(0)
  expect(page.apiCalls.some((c) => c.path.endsWith('/led-brightness'))).toBe(false)
})
