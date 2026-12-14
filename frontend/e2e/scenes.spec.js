// Scenes acceptance tests (mocked API) — v0.4.0 (docs/scenes_design.md, S1–S4).
// Expectations are derived here from the fixture independently of src/lib/scenes.js.
import { test, expect } from '@playwright/test'
import { mockApi, house } from './mock.js'

const HUB = new Set(['2413U', '2448A7', 'modem'])
const byAddr = Object.fromEntries(house.devices.map((d) => [d.address.toUpperCase(), d]))
const byName = Object.fromEntries(house.devices.map((d) => [d.name, d]))
const recs = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)

// independent scene derivation: key -> { controller, group, members: addr -> {ctrl, resp} }
function scenesFromFixture() {
  const out = new Map()
  const get = (caddr, g) => {
    const k = `${caddr.toUpperCase()}|${g}`
    if (!out.has(k)) out.set(k, { key: k, caddr: caddr.toUpperCase(), group: g, members: new Map() })
    return out.get(k)
  }
  const mem = (s, a) => {
    const A = a.toUpperCase()
    if (!s.members.has(A)) s.members.set(A, { ctrl: false, resp: false })
    return s.members.get(A)
  }
  for (const d of house.devices) {
    if (!house.aldb[d.name]?.loaded) continue
    for (const r of recs(d.name)) {
      if (r.is_controller) mem(get(d.address, r.group), r.addr).ctrl = true
      else mem(get(r.addr, r.group), d.address).resp = true
    }
  }
  for (const s of out.values()) {
    const cdev = byAddr[s.caddr]
    const members = [...s.members.entries()]
    const isHubCtrl = HUB.has(cdev?.model)
    s.kind = isHubCtrl && s.group === 0 ? 'hub-mgmt' : members.every(([a]) => HUB.has(byAddr[a]?.model)) ? 'status' : 'scene'
    const loaded = (a) => !!byAddr[a] && house.aldb[byAddr[a].name]?.loaded
    const state = ([a, m]) => (m.ctrl && m.resp ? 'ok' : m.resp ? 'unconfirmed' : loaded(a) ? 'broken' : 'unknown')
    s.states = Object.fromEntries(members.map((x) => [byAddr[x[0]]?.name || x[0], state(x)]))
    // phase 6: health ignores the hub's own membership (judged on the Hub check page)
    const nonHub = Object.entries(s.states).filter(([n]) => !HUB.has(byName[n]?.model)).map(([, v]) => v)
    const st = nonHub.length ? nonHub : Object.values(s.states)
    s.health = !st.some((x) => x === 'ok' || x === 'unconfirmed') && st.includes('broken') ? 'dead'
      : st.every((x) => x === 'ok') ? 'working' : 'partial'
  }
  return [...out.values()]
}
const ALL = scenesFromFixture()
const USER = ALL.filter((s) => s.kind === 'scene')
const KK = byName['Kitchen Keypad'].address.toUpperCase()
const MB = byName['Master Bedroom'].address.toUpperCase()

let pageErrors
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(String(e)))
})
test.afterEach(() => expect(pageErrors, 'no uncaught errors in the page').toEqual([]))
const cards = (page) => page.getByTestId('scene-card')
const card = (page, key) => page.locator(`[data-testid="scene-card"][data-key="${key}"]`)

test('S1 scenes are discovered from the link databases; system links hidden by default', async ({ page }) => {
  await mockApi(page)
  await page.goto('/scenes')
  await expect(cards(page)).toHaveCount(USER.length)
  expect((await cards(page).evaluateAll((cs) => cs.map((c) => c.dataset.key))).sort()).toEqual(USER.map((s) => s.key).sort())
  await page.getByTestId('scene-system-toggle').click()
  await expect(cards(page)).toHaveCount(ALL.length)
  await expect(page.locator('[data-testid="scene-card"][data-kind="hub-mgmt"]')).toHaveCount(ALL.filter((s) => s.kind === 'hub-mgmt').length)
})

test('S2 members, states and health match the fixture', async ({ page }) => {
  await mockApi(page)
  await page.goto('/scenes')
  await expect(cards(page)).toHaveCount(USER.length)
  for (const s of USER) {
    await expect(card(page, s.key), s.key).toHaveAttribute('data-health', s.health)
    for (const [name, st] of Object.entries(s.states)) {
      // a keypad may be listed once per responding button: every row has the device's state
      const states = await card(page, s.key).locator(`[data-testid="scene-member-row"][data-member="${name}"]`)
        .evaluateAll((rs) => rs.map((r) => r.dataset.state))
      expect(states.length, `${s.key} ${name}`).toBeGreaterThan(0)
      expect(new Set(states), `${s.key} ${name}`).toEqual(new Set([st]))
    }
  }
  // the facts called out in the design
  await expect(card(page, `${MB}|4`)).toHaveAttribute('data-health', 'dead')
  expect(USER.some((s) => s.health === 'partial'), 'fixture has a partly working scene').toBe(true)
  // Kitchen Keypad A shows member levels
  const a = card(page, `${KK}|3`)
  await expect(a).toContainText('Kitchen Keypad · A')
  await expect(a.getByTestId('scene-member-row').first()).toContainText('%')
})

test('S3 scene names show on the card, in the graph and in the link table', async ({ page }) => {
  await mockApi(page, { sceneNames: { [`${KK}|3`]: 'Cooking' } })
  await page.goto('/scenes')
  await expect(card(page, `${KK}|3`).getByTestId('scene-title')).toContainText('Cooking')
  await expect(card(page, `${KK}|3`)).toContainText('Kitchen Keypad · A')

  await page.goto(`/links?device=${encodeURIComponent('Kitchen Keypad')}`)
  await expect(page.locator('g.link-edge .vue-flow__edge-text').filter({ hasText: '"Cooking"' }).first()).toBeVisible()

  await page.goto(`/devices/${encodeURIComponent('Kitchen Keypad')}`)
  await expect(page.locator('[data-testid="links-table"] tbody tr').filter({ hasText: 'Cooking' }).first()).toBeVisible()
})

test('S4 keypad card buttons run the hub mirror, never the button number as a hub group', async ({ page }) => {
  // no mirror in the fixture: A–D disabled
  await mockApi(page)
  await page.goto('/devices')
  const kk = page.locator('[data-testid="device-card"][data-device="Kitchen Keypad"]')
  const rowA = kk.locator('[data-testid="kp-button-row"][data-button="A"]')
  await expect(rowA.getByTestId('kp-on')).toBeDisabled()
  await expect(rowA).not.toContainText('no scene')

  // add a hub group 9 with exactly Kitchen Keypad A's responding members -> A runs hub group 9
  const kkA = USER.find((s) => s.key === `${KK}|3`)
  const members = Object.entries(kkA.states).filter(([n, st]) => (st === 'ok' || st === 'unconfirmed') && !HUB.has(byName[n]?.model)).map(([n]) => n)
  const hubAddr = house.devices.find((d) => HUB.has(d.model)).address
  const aldb = {
    HUB: { ...house.aldb.HUB, records: [...house.aldb.HUB.records,
      ...members.map((n) => ({ addr: byName[n].address, group: 9, data: [0, 0, 9], is_controller: true, is_valid: true }))] },
  }
  for (const n of members) {
    aldb[n] = { ...house.aldb[n], records: [...house.aldb[n].records, { addr: hubAddr, group: 9, data: [255, 28, 1], is_controller: false, is_valid: true }] }
  }
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await mockApi(page, { aldb })
  await page.goto('/devices')
  await expect(rowA.getByTestId('kp-on')).toBeEnabled()
  await rowA.getByTestId('kp-on').click()
  await expect.poll(() => page.apiCalls.filter((c) => c.path === '/scenes/on').map((c) => c.body)).toEqual([{ group: 9 }])
  // Load still switches the keypad's own load
  await kk.locator('[data-testid="kp-button-row"][data-button="Load"]').getByRole('button', { name: 'On' }).click()
  await expect.poll(() => page.apiCalls.some((c) => c.path === '/devices/Kitchen Keypad/on')).toBe(true)
  expect(page.apiCalls.filter((c) => c.path === '/scenes/on').map((c) => c.body)).toEqual([{ group: 9 }])
})

// layout regression: nothing inside a scene card may stick out of (or be clipped by)
// the card, at desktop, laptop and phone widths — including chips, member details
// and the action row (the v0.4.0 review screenshot showed all three overflowing)
for (const [w, h] of [[1280, 900], [1500, 1000], [1920, 1080], [400, 900]]) {
  test(`S12 scene cards don't overflow at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await mockApi(page, { sceneNames: { [`${KK}|3`]: 'A very long scene name that should truncate nicely in the card header' } })
    await page.goto('/scenes')
    await page.getByTestId('scene-system-toggle').click() // all cards, incl. system ones
    await expect(cards(page)).toHaveCount(ALL.length)
    const bad = await cards(page).evaluateAll((cs) => {
      const out = []
      for (const c of cs) {
        const box = c.getBoundingClientRect()
        for (const el of c.querySelectorAll('*')) {
          const r = el.getBoundingClientRect()
          if (!r.width || !r.height) continue
          if (getComputedStyle(el).textOverflow === 'ellipsis') continue // truncates by design
          if (el.closest('.ellipsis, .member-name')) continue // inside a truncating box
          if (r.right > box.right + 1 || r.left < box.left - 1) {
            out.push(`${c.dataset.key}: <${el.tagName.toLowerCase()} class="${el.className}"> ${Math.round(r.left)}..${Math.round(r.right)} vs card ${Math.round(box.left)}..${Math.round(box.right)}`)
            break
          }
        }
      }
      return out
    })
    expect(bad).toEqual([])
    // the delete button of every card is fully visible
    for (const c of await cards(page).all()) {
      const cb = await c.boundingBox()
      const db = await c.getByTestId('scene-delete').boundingBox()
      expect(db.x + db.width).toBeLessThanOrEqual(cb.x + cb.width + 1)
    }
  })
}

test('S13 a keypad with several buttons in one scene: Load and LED B, not duplicates', async ({ page }) => {
  await mockApi(page)
  await page.goto('/scenes')
  const hubAddr = house.devices.find((d) => HUB.has(d.model)).address.toUpperCase()
  // fixture: Hall Keypad responds to HUB group 1 with [255, 28, 1] (Load) AND [0, 27, 4] (button B LED, off)
  const rows = card(page, `${hubAddr}|1`).locator('[data-testid="scene-member-row"][data-member="Hall Keypad"]')
  await expect(rows).toHaveCount(2)
  const load = rows.and(page.locator('[data-button="1"]'))
  const led = rows.and(page.locator('[data-button="4"]'))
  await expect(load.getByTestId('member-detail')).toContainText('%')
  await expect(led.getByTestId('member-led')).toHaveText(/LED B off/)
  await expect(led.getByTestId('member-detail')).not.toContainText('%')
  // and the link table no longer calls them duplicates
  await page.goto(`/devices/${encodeURIComponent('Hall Keypad')}`)
  await expect(page.getByTestId('device-title')).toHaveText('Hall Keypad')
  await expect(page.getByTestId('dup-badge')).toHaveCount(0)
})
