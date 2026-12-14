import { describe, it, expect } from 'vitest'
import { linkRows, deviceSummary, filterRows, partners, rowsToCsv, partnerOf, defaultData } from '../src/lib/links.js'

const rec = (addr, group, ctrl, data = [255, 28, group], extra = {}) =>
  ({ addr, group, data, is_controller: ctrl, is_valid: true, ...extra })

const devices = [
  { name: 'kp', address: '11.11.11', model: '2487S' },
  { name: 'lamp', address: '22.22.22', model: '2477D' },
  { name: 'fan', address: '33.33.33', model: '2477D' },
  { name: 'kp2', address: '44.44.44', model: '2487S' },
  { name: 'HUB', address: '4C.07.49', model: '2413U' },
  { name: 'ghost', address: '55.55.55', model: '2477D' }, // not loaded
]
const aldbByName = {
  kp: {
    loaded: true, complete: true, pending: 1,
    records: [
      rec('22.22.22', 4, true, [0, 0, 4]), // kp B controls lamp — reciprocated
      rec('33.33.33', 5, true, [0, 0, 5]), // kp C controls fan — fan lacks responder: one-sided
      rec('44.44.44', 3, false, [200, 31, 6]), // kp2 A controls kp D — reciprocated
      rec('4C.07.49', 1, true, [0, 0, 1], { status: 'added' }), // hub link, reciprocated
      rec('55.55.55', 1, true, [0, 0, 1]), // ghost not loaded: unknown
      rec('66.66.66', 1, false), // not a configured device: unknown
    ],
    removed: [rec('22.22.22', 9, true, [0, 0, 9])],
  },
  lamp: { loaded: true, records: [rec('11.11.11', 4, false, [128, 26, 1])] },
  fan: { loaded: true, records: [] },
  kp2: { loaded: true, records: [rec('11.11.11', 3, true, [0, 0, 3])] },
  HUB: { loaded: true, records: [rec('11.11.11', 1, false, [0, 0, 1])] },
}
const ctx = { devices, aldbByName, sceneNames: { '4C.07.49|7': 'movie' } }
const rows = linkRows('kp', ctx)
const byOther = (name, ctrl = true) => rows.find((r) => r.other === name && r.controller === ctrl && r.status !== 'removed')

describe('linkRows', () => {
  it('has one row per record plus removed ghosts, with stable unique ids', () => {
    expect(rows).toHaveLength(7)
    expect(new Set(rows.map((r) => r.id)).size).toBe(7)
    expect(rows.filter((r) => r.status === 'removed')).toHaveLength(1)
    expect(rows.find((r) => r.status === 'removed').both).toBe('n/a')
  })
  it('checks both ends: ok, missing (one-sided) and unknown', () => {
    expect(byOther('lamp').both).toBe('ok')
    expect(byOther('fan').both).toBe('missing')
    expect(byOther('fan').bothText).toMatch(/fan has no responder record for kp on group 5/)
    expect(byOther('kp2', false).both).toBe('ok')
    expect(byOther('ghost').both).toBe('unknown')
    expect(byOther('66.66.66', false)).toMatchObject({ both: 'unknown', otherKnown: false })
  })
  it('shows level/ramp from the responder side', () => {
    // controller row: level lives on the partner (lamp)
    expect(byOther('lamp')).toMatchObject({ levelPct: 50, ramp: '2 s', levelOn: 'lamp' })
    // responder row: its own record
    expect(byOther('kp2', false)).toMatchObject({ levelPct: 78, ramp: 'Instant', levelOn: 'kp' })
    // one-sided controller row: nothing to show
    expect(byOther('fan')).toMatchObject({ levelPct: null, ramp: null })
  })
  it('shows an off-list ramp byte as the nearest named rate', async () => {
    const { rampLabel } = await import('../src/lib/insteon.js')
    expect(rampLabel(28)).toBe('0.5 s')
    expect(rampLabel(27)).toBe('≈ 0.5 s')
  })
  it('names keypad buttons on both ends', () => {
    expect(byOther('lamp').myButton).toBe('B') // controller group 4
    expect(byOther('kp2', false)).toMatchObject({ myButton: 'D', otherButton: 'A' }) // data3 6, kp2 group 3
  })
  it('flags hub links and carries status', () => {
    expect(byOther('HUB')).toMatchObject({ hub: true, status: 'added', both: 'ok' })
    expect(byOther('lamp').hub).toBe(false)
  })
  it('labels hub-controlled groups with scene names', () => {
    const r = linkRows('lamp', { ...ctx, aldbByName: { ...aldbByName, lamp: { loaded: true, records: [rec('4C.07.49', 7, false)] } } })
    expect(r[0].scene).toBe('movie')
    const named = linkRows('kp', { ...ctx, sceneNames: { '11.11.11|4': 'Evening', '44.44.44|3': 'Reading' } })
    expect(named.find((x) => x.other === 'lamp' && x.controller).scene).toBe('Evening') // kp is the controller
    expect(named.find((x) => x.other === 'kp2').scene).toBe('Reading') // kp2 controls kp
    expect(byOther('lamp').scene).toBeNull()
  })
  it('returns nothing for unknown or unloaded devices', () => {
    expect(linkRows('nope', ctx)).toEqual([])
    expect(linkRows('ghost', ctx)).toEqual([])
  })
})

describe('duplicates', () => {
  it('flags records holding the same address, group and role twice', () => {
    const dup = { ...ctx, aldbByName: { ...aldbByName, lamp: { loaded: true, records: [
      rec('4C.07.49', 0, false, [0, 28, 0]), rec('4C.07.49', 0, false, [0, 27, 0]), rec('4C.07.49', 1, true)] } } }
    const r = linkRows('lamp', dup)
    expect(r.map((x) => x.duplicate)).toEqual([true, true, false])
    expect(deviceSummary('lamp', dup).duplicates).toBe(2)
    expect(byOther('lamp').duplicate).toBe(false)
  })
})

describe('one-sided vs hub', () => {
  it('one-sided counts device-to-device links only', () => {
    const c = { ...ctx, aldbByName: { ...aldbByName, lamp: { loaded: true, records: [rec('4C.07.49', 1, true)] }, HUB: { loaded: true, records: [] } } }
    expect(linkRows('lamp', c)[0].both).toBe('missing') // the table still shows it
    expect(deviceSummary('lamp', c)).toMatchObject({ oneSided: 0, hubIssues: 2, attention: true })
  })
})

describe('deviceSummary', () => {
  it('counts distinct partners, one-sided links and attention flags', () => {
    expect(deviceSummary('kp', ctx)).toMatchObject({
      loaded: true, links: 6, controls: 4, controlledBy: 2, oneSided: 1, unknown: 2,
      pending: 1, incomplete: false, noHubLink: false, attention: true,
    })
    // hub: heard on Load only (A–D missing) and no group-0 control
    expect(deviceSummary('kp', ctx).hubIssues).toBe(5)
  })
  it('flags devices without a hub link, but never the hub itself', () => {
    expect(deviceSummary('lamp', ctx)).toMatchObject({ noHubLink: true, attention: true })
    expect(deviceSummary('HUB', ctx).noHubLink).toBe(false)
  })
  it('a clean device needs no attention; unloaded is not "clean"', () => {
    // heard on g1 and controlled on g0 by the hub, nothing one-sided
    const clean = { ...ctx, aldbByName: { ...aldbByName,
      lamp: { loaded: true, records: [rec('4C.07.49', 1, true), rec('4C.07.49', 0, false)] },
      HUB: { loaded: true, records: [rec('22.22.22', 1, false), rec('22.22.22', 0, true)] } } }
    expect(deviceSummary('lamp', clean)).toMatchObject({ hubIssues: 0, oneSided: 0 })
    expect(deviceSummary('lamp', clean).attention).toBe(false)
    expect(deviceSummary('ghost', ctx)).toMatchObject({ loaded: false, links: 0, attention: false })
  })
})

describe('filterRows / partners / csv', () => {
  it('filters by direction, one-sided, hub, partner and search', () => {
    expect(filterRows(rows, { direction: 'resp' }).every((r) => !r.controller)).toBe(true)
    expect(filterRows(rows, { oneSidedOnly: true }).map((r) => r.other)).toEqual(['fan'])
    expect(filterRows(rows, { hideHub: true }).some((r) => r.hub)).toBe(false)
    expect(filterRows(rows, { partner: 'lamp' })).toHaveLength(2)
    expect(filterRows(rows, { search: 'g5' }).map((r) => r.other)).toEqual(['fan'])
    expect(filterRows(rows, { search: 'LAMP' })).toHaveLength(2)
    expect(filterRows(rows, {})).toHaveLength(7)
    expect(filterRows(rows, { pendingOnly: true }).map((r) => r.status).sort()).toEqual(['added', 'removed'])
  })
  it('summarises partners, skipping removed ghosts', () => {
    const p = partners(rows)
    expect(p.find((x) => x.name === 'lamp')).toMatchObject({ count: 1, oneSided: 0 })
    expect(p.find((x) => x.name === 'fan')).toMatchObject({ count: 1, oneSided: 1 })
  })
  it('exports CSV with a header and escaped cells', () => {
    const csv = rowsToCsv([{ ...byOther('lamp'), other: 'Lamp, "big"' }])
    const lines = csv.trim().split('\n')
    expect(lines[0]).toMatch(/^Direction,Other device,/)
    expect(lines[1]).toContain('"Lamp, ""big"""')
    expect(lines[1]).toContain('reciprocated')
  })
})

describe('partnerOf / defaultData', () => {
  it('finds the existing partner record with its data', () => {
    const p = partnerOf('kp', { address: '22.22.22', group: 4, is_controller: true }, ctx)
    expect(p).toEqual({ device: 'lamp', address: '11.11.11', group: 4, is_controller: false, exists: true, data: [128, 26, 1] })
  })
  it('proposes the missing partner with default data', () => {
    const p = partnerOf('kp', { address: '33.33.33', group: 5, is_controller: true }, ctx)
    expect(p).toMatchObject({ device: 'fan', is_controller: false, exists: false, data: [255, 28, 1] })
    const q = partnerOf('lamp', { address: '11.11.11', group: 7, is_controller: false }, ctx)
    expect(q).toMatchObject({ device: 'kp', is_controller: true, exists: false, data: [0, 0, 7] })
  })
  it('has no partner for unconfigured addresses', () => {
    expect(partnerOf('kp', { address: '66.66.66', group: 1, is_controller: false }, ctx)).toBeNull()
  })
  it('defaults match the graph', () => {
    expect(defaultData(true, 3)).toEqual([0, 0, 3])
    expect(defaultData(false, 3)).toEqual([255, 28, 1])
  })
})
