// Device insights acceptance tests — v0.3.0 (docs/device_insights_design.md, D1–D7).
// Expectations are computed here from the fixture with an independent
// implementation of the both-ends rule (not by importing src/lib/links.js).
import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { mockApi, house } from './mock.js'
import { hubIssues } from './expect.js'

const HUB = new Set(['2413U', '2448A7', 'modem'])
const byName = Object.fromEntries(house.devices.map((d) => [d.name, d]))
const byAddr = Object.fromEntries(house.devices.map((d) => [d.address.toUpperCase(), d]))
const recs = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)

// independent both-ends check: 'ok' | 'missing' | 'unknown'
function both(name, r) {
  const other = byAddr[r.addr.toUpperCase()]
  if (!other || !house.aldb[other.name]?.loaded) return 'unknown'
  const me = byName[name].address.toUpperCase()
  return recs(other.name).some((x) => x.addr.toUpperCase() === me && x.group === r.group
    && x.is_controller === !r.is_controller) ? 'ok' : 'missing'
}
function expected(name) {
  const rs = recs(name)
  const ctrlOthers = new Set(rs.filter((r) => r.is_controller).map((r) => r.addr.toUpperCase()))
  const respOthers = new Set(rs.filter((r) => !r.is_controller).map((r) => r.addr.toUpperCase()))
  const counts = { ok: 0, missing: 0, unknown: 0 }
  rs.forEach((r) => { counts[both(name, r)] += 1 })
  // device-to-device one-sided (hub links are judged by the hub check)
  const oneSided = rs.filter((r) => both(name, r) === 'missing' && !HUB.has(byAddr[r.addr.toUpperCase()]?.model)).length
  const hubRows = rs.filter((r) => HUB.has(byAddr[r.addr.toUpperCase()]?.model)).length
  const noHubLink = !HUB.has(byName[name].model) && hubRows === 0
  return {
    rows: rs.length, ctrl: rs.filter((r) => r.is_controller).length, counts, hubRows,
    controls: ctrlOthers.size, controlledBy: respOthers.size, oneSided, hubIssues: hubIssues(name),
    attention: oneSided > 0 || (house.aldb[name]?.pending || 0) > 0 || noHubLink || hubIssues(name) > 0,
  }
}

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  await mockApi(page)
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))

const tableRows = (page) => page.locator('[data-testid="links-table"] tbody tr:has(td [data-testid="both"])')
async function openDetails(page, name) {
  await page.goto(`/devices/${encodeURIComponent(name)}`)
  await expect(page.getByTestId('device-title')).toHaveText(name)
  await expect(tableRows(page)).toHaveCount(expected(name).rows)
}

test('D1 the table has one row per link record, with direction and partner', async ({ page }) => {
  const name = 'Master Bedroom'
  const e = expected(name)
  await openDetails(page, name)
  await expect(page.locator('[data-testid="links-table"] [data-direction="ctrl"]')).toHaveCount(e.ctrl)
  await expect(page.locator('[data-testid="links-table"] [data-direction="resp"]')).toHaveCount(e.rows - e.ctrl)
  for (const r of recs(name)) {
    const other = byAddr[r.addr.toUpperCase()]?.name || r.addr
    await expect(tableRows(page).filter({ hasText: other }).first()).toBeVisible()
  }
})

test('D2 both-ends check matches the fixture; one-sided filter isolates them', async ({ page }) => {
  for (const name of ['Master Bedroom', 'Kitchen Keypad', 'HUB']) {
    const e = expected(name)
    await openDetails(page, name)
    for (const [k, n] of Object.entries(e.counts)) {
      await expect(page.locator(`[data-testid="both"][data-both="${k}"]`), `${name} ${k}`).toHaveCount(n)
    }
    await expect(page.getByTestId('tile-oneSided')).toContainText(String(e.oneSided))
    if (e.oneSided) {
      await page.getByTestId('tile-oneSided').click()
      await expect(tableRows(page)).toHaveCount(e.oneSided)
      await expect(page.locator('[data-testid="both"][data-both="ok"]')).toHaveCount(0)
    }
  }
  expect(expected('Master Bedroom').oneSided, 'fixture has device-to-device one-sided links').toBeGreaterThan(0)
})

test('D3 controller rows show the on-level stored on the partner', async ({ page }) => {
  // find a reciprocated controller record in the fixture
  let pick = null
  for (const d of house.devices) {
    for (const r of recs(d.name)) {
      const other = byAddr[r.addr.toUpperCase()]
      if (!r.is_controller || !other || HUB.has(other.model) || both(d.name, r) !== 'ok') continue
      const partner = recs(other.name).find((x) => x.addr.toUpperCase() === d.address.toUpperCase()
        && x.group === r.group && !x.is_controller)
      pick = { name: d.name, other: other.name, pct: Math.round((partner.data[0] / 255) * 100) }
      break
    }
    if (pick) break
  }
  expect(pick, 'a reciprocated controller link in the fixture').not.toBeNull()
  await openDetails(page, pick.name)
  const row = tableRows(page).filter({ has: page.locator('[data-direction="ctrl"]') }).filter({ hasText: pick.other }).first()
  await expect(row).toContainText(`${pick.pct}%`)
  await expect(row).toContainText(`on ${pick.other}`)
})

test('D4 navigation: card → details → partner → graph → details', async ({ page }) => {
  await page.goto('/devices')
  await page.locator('[data-testid="device-card"][data-device="Kitchen Keypad"] [data-testid="card-details"]').click()
  await expect(page).toHaveURL(/\/devices\/Kitchen%20Keypad$/)
  await expect(page.getByTestId('device-title')).toHaveText('Kitchen Keypad')

  await page.getByTestId('partner-link').filter({ hasText: 'Hall Keypad' }).first().click()
  await expect(page.getByTestId('device-title')).toHaveText('Hall Keypad')

  await page.getByTestId('open-graph').click()
  await expect(page).toHaveURL(/\/links\?device=Hall(\+|%20)Keypad/)
  await page.locator('g.link-edge').first().waitFor()
  await page.locator('.vue-flow__node[data-id="Hall Keypad"] .dnode__title').click()
  await page.getByTestId('node-details').click()
  await expect(page.getByTestId('device-title')).toHaveText('Hall Keypad')
})

test('D5 search, direction, hub and partner filters', async ({ page }) => {
  const name = 'Kitchen Keypad'
  const e = expected(name)
  await openDetails(page, name)
  await page.getByRole('button', { name: 'Controls', exact: true }).click()
  await expect(tableRows(page)).toHaveCount(e.ctrl)
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await page.getByText('Hide hub links').click()
  await expect(tableRows(page)).toHaveCount(e.rows - e.hubRows)
  await page.getByText('Hide hub links').click()

  await page.getByTestId('link-search').fill('Hall Keypad')
  const hall = recs(name).filter((r) => byAddr[r.addr.toUpperCase()]?.name === 'Hall Keypad').length
  await expect(tableRows(page)).toHaveCount(hall)
  await page.getByTestId('link-search').fill('')

  await page.getByTestId('partner-chip').filter({ hasText: 'HUB' }).click()
  await expect(tableRows(page)).toHaveCount(e.hubRows)
})

test('D6 cards show link insights; search and needs-attention filter them', async ({ page }) => {
  await page.goto('/devices')
  const cards = page.getByTestId('device-card')
  await expect(cards).toHaveCount(house.devices.length)
  for (const d of house.devices) {
    const e = expected(d.name)
    const ins = page.locator(`[data-testid="device-card"][data-device="${d.name}"] [data-testid="card-insights"]`)
    await expect(ins).toHaveAttribute('data-controls', String(e.controls))
    await expect(ins).toHaveAttribute('data-controlled-by', String(e.controlledBy))
    await expect(ins).toHaveAttribute('data-one-sided', String(e.oneSided))
    await expect(ins).toHaveAttribute('data-hub-issues', String(e.hubIssues))
  }
  const attention = house.devices.filter((d) => expected(d.name).attention).map((d) => d.name).sort()
  await page.getByTestId('attention-toggle').click()
  await expect(cards).toHaveCount(attention.length)
  expect((await cards.evaluateAll((cs) => cs.map((c) => c.dataset.device))).sort()).toEqual(attention)
  await page.getByTestId('attention-toggle').click()

  await page.getByTestId('device-search').fill('keypad')
  await expect(cards).toHaveCount(house.devices.filter((d) => /keypad/i.test(d.name)).length)

  // one-sided chip opens the details page pre-filtered
  await page.getByTestId('device-search').fill('Master')
  await page.locator('[data-testid="device-card"][data-device="Master Bedroom"] [data-testid="chip-one-sided"]').click()
  await expect(page.getByTestId('device-title')).toHaveText('Master Bedroom')
  await expect(tableRows(page)).toHaveCount(expected('Master Bedroom').oneSided)
})

test('D7 CSV export contains the visible rows', async ({ page }) => {
  const name = 'Master Bedroom'
  await openDetails(page, name)
  await page.getByTestId('tile-oneSided').click()
  const visible = expected(name).oneSided
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()])
  expect(download.suggestedFilename()).toBe('master-bedroom-links.csv')
  const text = fs.readFileSync(await download.path(), 'utf8').trim().split('\n')
  expect(text[0]).toMatch(/^Direction,Other device,/)
  expect(text.length - 1).toBe(visible)
  expect(text.slice(1).every((l) => l.includes('one-sided'))).toBe(true)
})
