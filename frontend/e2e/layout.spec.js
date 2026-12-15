// Layout + wording regressions found while making the README screenshots
// (docs/publishing_design.md): phone top bar overflow, a hub scene member shown
// as a bare address, and a stale "Edits" hint in the write dialog.
import { test, expect } from '@playwright/test'
import { mockApi, house } from './mock.js'

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))
const addr = (n) => house.devices.find((d) => d.name === n).address.toUpperCase()

for (const [w, h] of [[390, 844], [1280, 900]]) {
  test(`L1 the top bar fits at ${w}px and keeps the Read-only switch reachable`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await mockApi(page)
    await page.goto('/scenes')
    await expect(page.getByTestId('scene-card').first()).toBeVisible()
    const bar = await page.locator('.q-header .q-toolbar').evaluate((t) => {
      const box = t.getBoundingClientRect()
      const out = [...t.querySelectorAll('*')].filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width && r.height && (r.right > box.right + 1 || r.left < box.left - 1)
      }).map((el) => el.className)
      return { overflow: t.scrollWidth > t.clientWidth + 1, out }
    })
    expect(bar).toEqual({ overflow: false, out: [] })
    const toggle = page.getByTestId('readonly-chip').locator('.q-toggle')
    await expect(toggle).toBeInViewport({ ratio: 1 })
    if (w < 600) {
      await expect(page.getByTestId('status-dot')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Write' })).toBeVisible() // icon-only, still named
    } else {
      await expect(page.locator('.q-header')).toContainText('hub: sim')
      await expect(page.getByTestId('status-dot')).toBeHidden()
    }
  })
}

test('L2 a hub member of a scene shows as "HUB" in the scene editor, not its address', async ({ page }) => {
  await mockApi(page)
  await page.goto('/scenes')
  await page.locator(`[data-testid="scene-card"][data-key="${addr('Kitchen Keypad')}|3"]`).getByTestId('scene-edit').click()
  const rows = page.getByTestId('scene-dialog').getByTestId('scene-member')
  await expect(rows.first()).toBeVisible()
  const texts = await rows.allInnerTexts()
  expect(texts.some((t) => t.includes('HUB')), texts.join(' | ')).toBe(true)
  expect(texts.some((t) => t.includes(addr('HUB'))), texts.join(' | ')).toBe(false)
})

test('L3 the write dialog names the Read-only switch', async ({ page }) => {
  await mockApi(page, { diff: [{ device: 'HUB', action: 'add', controller: true, group: 4, address: addr('Dining Table'),
    target: 'Dining Table', level: 0, ramp: 0, button: 4, old_level: null }] })
  await page.goto('/devices')
  await page.getByRole('button', { name: 'Write' }).click()
  await expect(page.getByText('Read-only is on — switch it off in the top bar')).toBeVisible()
  await expect(page.getByText('enable "Edits"')).toHaveCount(0)
})

test('L4 opening a scene in the editor plans no changes (no silent repairs)', async ({ page }) => {
  await mockApi(page)
  await page.goto('/scenes')
  for (const key of [`${addr('Kitchen Keypad')}|3`, `${addr('Kitchen Keypad')}|6`, `${addr('HUB')}|1`]) {
    await page.locator(`[data-testid="scene-card"][data-key="${key}"]`).getByTestId('scene-edit').click()
    await expect(page.getByTestId('scene-dialog')).toBeVisible()
    await expect(page.getByTestId('scene-preview'), key).toHaveCount(0)
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByTestId('scene-dialog')).toHaveCount(0)
  }
})

test('L5 Settings never shows the hub password and never sends it back unchanged', async ({ page }) => {
  // the API reports only whether a password is set (SECURITY.md)
  await mockApi(page, { config: { hub: { kind: 'hub2014', host: '192.168.1.50', port: 25105, poll_ms: 1000,
    user: 'hubuser', password_set: true }, modem_address: addr('HUB') } })
  await page.goto('/settings')
  const pw = page.getByTestId('hub-password') // Quasar puts the test id on the native input
  await expect(pw).toHaveValue('')
  await expect(pw).toHaveAttribute('placeholder', /stored/)
  await page.getByRole('button', { name: /save/i }).first().click()
  await expect.poll(() => page.apiCalls.filter((c) => c.method === 'PUT' && c.path === '/config/hub').length).toBe(1)
  const sent = page.apiCalls.find((c) => c.path === '/config/hub').body
  expect(sent).not.toHaveProperty('password')
  expect(sent).not.toHaveProperty('password_set')
  expect(sent).toMatchObject({ host: '192.168.1.50', user: 'hubuser' })
})

test('L6 saved graph layouts cannot pollute Object.prototype (CodeQL js/prototype-polluting-assignment)', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('insteon-graph-layout-v2',
        '{"__proto__":{"polluted":{"x":1,"y":2}},"constructor":{"a":{"x":0,"y":0}},"Kitchen Keypad":{"HUB":{"x":10,"y":20}}}')
    } catch { /* storage blocked */ }
  })
  await mockApi(page)
  await page.goto(`/links?device=${encodeURIComponent('Kitchen Keypad')}`)
  await page.locator('g.link-edge').first().waitFor()
  expect(await page.evaluate(() => ({}).polluted)).toBeUndefined()
  expect(await page.evaluate(() => Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted'))).toBe(false)
})
