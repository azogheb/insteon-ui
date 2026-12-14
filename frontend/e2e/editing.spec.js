// Record-level editing acceptance tests — v0.3.0 phase 4
// (docs/device_insights_design.md, E1–E7). Runs in the `sim-backend` project:
// the REAL backend in simulated-hub mode with a throwaway copy of the fixture.
import { test, expect } from '@playwright/test'

test.describe.configure({ mode: 'serial' }) // one shared backend

let pageErrors
test.beforeEach(async ({ page, request, baseURL }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
  // every test starts from the fixture: discard all offline edits
  expect((await request.post(`${baseURL}/api/aldb/revert`)).ok()).toBe(true)
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))

const tableRows = (page) => page.locator('[data-testid="links-table"] tbody tr:has(td [data-testid="both"])')
function row(page, { dir, other, group }) {
  return tableRows(page)
    .filter({ has: page.locator(`[data-direction="${dir}"]`) })
    .filter({ has: page.getByRole('link', { name: other, exact: true }) })
    .filter({ has: page.locator(`[data-group="${group}"]`) })
}
async function openDetails(page, name) {
  await page.goto(`/devices/${encodeURIComponent(name)}`)
  await expect(page.getByTestId('device-title')).toHaveText(name)
  await expect(tableRows(page).first()).toBeVisible()
}
const dlg = (page) => page.getByTestId('record-dialog')
async function pickOther(page, label) {
  await dlg(page).getByTestId('other-select').click()
  await page.getByRole('option', { name: label }).click()
}
async function setGroup(page, g) {
  await dlg(page).getByTestId('group-input').fill(String(g))
}

test('E1 add a record with its partner on the other device', async ({ page }) => {
  await openDetails(page, 'Kitchen Sink')
  await page.getByTestId('add-record').click()
  await dlg(page).getByRole('button', { name: 'Responder' }).click()
  await pickOther(page, /^Kitchen Keypad \(/)
  await setGroup(page, 9)
  await expect(dlg(page).getByTestId('partner-checkbox')).toContainText('Also add the matching controller record on Kitchen Keypad')
  await dlg(page).getByTestId('record-save').click()
  await expect(dlg(page)).toBeHidden()

  const mine = row(page, { dir: 'resp', other: 'Kitchen Keypad', group: 9 })
  await expect(mine).toHaveCount(1)
  await expect(mine).toContainText('new')
  await expect(mine.getByTestId('both')).toHaveAttribute('data-both', 'ok')

  await page.getByTestId('partner-link').filter({ hasText: 'Kitchen Keypad' }).first().click()
  const theirs = row(page, { dir: 'ctrl', other: 'Kitchen Sink', group: 9 })
  await expect(theirs).toContainText('new')
  await expect(theirs.getByTestId('both')).toHaveAttribute('data-both', 'ok')
})

test('E2 modify a responder record\'s data bytes', async ({ page }) => {
  await openDetails(page, 'Hall Keypad')
  const r = row(page, { dir: 'resp', other: 'Kitchen Keypad', group: 1 })
  await expect(r).toHaveCount(1)
  const bothBefore = await r.getByTestId('both').getAttribute('data-both')
  await r.getByTestId('row-edit').click()
  await dlg(page).getByTestId('data1').fill('128')
  await expect(dlg(page)).toContainText('50%') // helper follows the raw byte
  await dlg(page).getByTestId('record-save').click()
  await expect(r).toContainText('edited')
  await expect(r).toContainText('50%')
  await expect(r.getByTestId('both')).toHaveAttribute('data-both', bothBefore)
  await expect(page.getByTestId('tile-pending')).toContainText('1')
})

test('E3 change a record\'s group, moving its partner too', async ({ page }) => {
  await openDetails(page, 'Hall Keypad')
  await row(page, { dir: 'ctrl', other: 'Kitchen Keypad', group: 1 }).getByTestId('row-edit').click()
  await setGroup(page, 9)
  await expect(dlg(page).getByTestId('partner-checkbox')).toContainText('Also move the matching record on Kitchen Keypad')
  await dlg(page).getByTestId('record-save').click()

  await expect(row(page, { dir: 'ctrl', other: 'Kitchen Keypad', group: 1 })).toContainText('removed')
  const moved = row(page, { dir: 'ctrl', other: 'Kitchen Keypad', group: 9 })
  await expect(moved).toContainText('new')
  await expect(moved.getByTestId('both')).toHaveAttribute('data-both', 'ok')

  await page.getByTestId('partner-link').filter({ hasText: 'Kitchen Keypad' }).first().click()
  await expect(row(page, { dir: 'resp', other: 'Hall Keypad', group: 1 })).toContainText('removed')
  await expect(row(page, { dir: 'resp', other: 'Hall Keypad', group: 9 })).toContainText('new')
})

test('E4 delete with partner, then restore this end', async ({ page }) => {
  await openDetails(page, 'Hall Keypad')
  const r = row(page, { dir: 'ctrl', other: 'Kitchen Keypad', group: 1 })
  await r.getByTestId('row-delete').click()
  const confirm = page.getByRole('dialog')
  await expect(confirm).toContainText('Also delete the matching record on Kitchen Keypad')
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(r).toContainText('removed')
  await expect(r.getByTestId('both')).toHaveAttribute('data-both', 'n/a')

  await r.getByTestId('row-restore').click()
  await expect(r).not.toContainText('removed')
  await expect(r).toContainText('synced')

  await page.getByTestId('partner-link').filter({ hasText: 'Kitchen Keypad' }).first().click()
  await expect(row(page, { dir: 'resp', other: 'Hall Keypad', group: 1 })).toContainText('removed')
})

test('E5 fix the other end of a one-sided link', async ({ page }) => {
  await openDetails(page, 'Master Bedroom')
  const r = row(page, { dir: 'ctrl', other: 'Kitchen Sink', group: 4 })
  await expect(r.getByTestId('both')).toHaveAttribute('data-both', 'missing')
  await r.getByTestId('row-fix').click()
  await expect(dlg(page)).toContainText('Add the missing record on Kitchen Sink')
  await expect(dlg(page).getByTestId('partner-checkbox')).toHaveCount(0)
  await dlg(page).getByTestId('record-save').click()
  await expect(r.getByTestId('both')).toHaveAttribute('data-both', 'ok')
  await expect(r).toContainText('100%') // partner's default on-level now shown
})

test('E6 conflicts are shown inline; invalid input blocks saving', async ({ page }) => {
  await openDetails(page, 'Master Bedroom')
  // move "controls Kitchen Sink g4" onto the existing "controls Dining Table g5"
  await row(page, { dir: 'ctrl', other: 'Kitchen Sink', group: 4 }).getByTestId('row-edit').click()
  await pickOther(page, /^Dining Table \(/)
  await setGroup(page, 5)
  await dlg(page).getByTestId('record-save').click()
  await expect(dlg(page).getByTestId('record-error')).toContainText('already has a controller record')
  await expect(dlg(page)).toBeVisible()

  await pickOther(page, 'Other address…')
  await dlg(page).getByTestId('other-address').fill('XY.12')
  await expect(dlg(page).getByTestId('record-save')).toBeDisabled()
  await dlg(page).getByTestId('other-address').fill('AA.BB.CC')
  await dlg(page).getByTestId('data2').fill('300')
  await expect(dlg(page).getByTestId('record-save')).toBeDisabled()
  await dlg(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByTestId('tile-pending')).toContainText('0')
})

test('E7 revert this device discards its unsynced edits', async ({ page }) => {
  await openDetails(page, 'Hall Keypad')
  const r = row(page, { dir: 'ctrl', other: 'Kitchen Keypad', group: 1 })
  await r.getByTestId('row-delete').click()
  const confirm = page.getByRole('dialog')
  await confirm.getByRole('checkbox').click() // keep the partner: only this end
  await confirm.getByRole('button', { name: 'Delete' }).click()
  await expect(r).toContainText('removed')
  await expect(page.getByTestId('sync-device')).toBeEnabled() // sim: not read-only

  await page.getByTestId('revert-device').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Revert' }).click()
  await expect(r).toContainText('synced')
  await expect(page.getByTestId('tile-pending')).toContainText('0')
  await expect(page.getByTestId('revert-device')).toHaveCount(0)
})

test('E8 duplicate records are flagged, not shown as unsynced edits', async ({ page }) => {
  // Kitchen Sink really holds two responder records for the hub on group 0
  await openDetails(page, 'Kitchen Sink')
  await expect(page.getByTestId('dup-badge')).toHaveCount(2)
  await expect(tableRows(page).filter({ hasText: 'edited' })).toHaveCount(0)
  await expect(page.getByTestId('tile-pending')).toContainText('0')
})
