// Opt-in visual snapshots for human review (not assertions):
//   SCREENSHOTS=1 npx playwright test screenshots   → test-results/screens/*.png
import { test } from '@playwright/test'
import { mockApi } from './mock.js'

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to capture review screenshots')

for (const name of ['Kitchen Keypad', 'Hall Keypad', 'HUB', 'Bedrooms Hall']) {
  test(`screenshot ${name}`, async ({ page }) => {
    await mockApi(page)
    await page.goto(`/links?device=${encodeURIComponent(name)}`)
    await page.locator('g.link-edge').first().waitFor()
    await page.waitForTimeout(400)
    const file = name.toLowerCase().replace(/\s+/g, '-')
    await page.locator('.graph-wrap').screenshot({ path: `test-results/screens/${file}.png` })
  })
}
