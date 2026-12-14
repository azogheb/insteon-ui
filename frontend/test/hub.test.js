import { describe, it, expect } from 'vitest'
import { hubCheck, planHubFix, planHubFixAll, sendGroups, findHub } from '../src/lib/hub.js'

const rec = (addr, group, ctrl, data = [0, 0, 0]) => ({ addr, group, data, is_controller: ctrl, is_valid: true })
const HUB = '4C.07.49'
const devices = [
  { name: 'HUB', address: HUB, model: '2413U' },
  { name: 'good', address: '11.11.11', model: '2477D' },
  { name: 'deaf', address: '22.22.22', model: '2477D' },
  { name: 'kp', address: '33.33.33', model: '2487S' },
  { name: 'bare', address: '44.44.44', model: '2477S' },
  { name: 'ghost', address: '55.55.55', model: '2477D' }, // not loaded
]
const aldbByName = {
  HUB: { loaded: true, records: [
    rec('11.11.11', 1, false), rec('11.11.11', 0, true), // good: heard + controlled
    rec('22.22.22', 0, true), // deaf: controlled by hub (device lacks responder), hub lacks responder for g1
    rec('33.33.33', 1, false), rec('33.33.33', 3, false), // kp: Load + A heard; B is unconfirmed below
    rec('33.33.33', 4, false),
  ] },
  good: { loaded: true, records: [rec(HUB, 1, true, [0, 0, 1]), rec(HUB, 0, false, [0, 28, 0])] },
  deaf: { loaded: true, records: [rec(HUB, 1, true, [0, 0, 1])] },
  kp: { loaded: true, records: [rec(HUB, 1, true), rec(HUB, 3, true), rec(HUB, 0, false)] },
  bare: { loaded: true, records: [] },
}
const ctx = { devices, aldbByName }
const row = (n) => hubCheck(ctx).find((r) => r.name === n)

describe('hubCheck', () => {
  it('lists every non-hub device', () => {
    expect(hubCheck(ctx).map((r) => r.name)).toEqual(['good', 'deaf', 'kp', 'bare', 'ghost'])
    expect(findHub(devices).name).toBe('HUB')
  })
  it('knows which groups each device sends', () => {
    expect(sendGroups('2477D')).toEqual([1])
    expect(sendGroups('2487S')).toEqual([1, 3, 4, 5, 6])
  })
  it('computes hearing per group and control on group 0', () => {
    expect(row('good')).toMatchObject({ hearing: [{ group: 1, label: 'g1', state: 'ok' }], control: 'ok', issues: 0 })
    expect(row('deaf')).toMatchObject({ hearing: [{ state: 'deaf' }], control: 'no-device-record', issues: 2 })
    expect(row('kp').hearing.map((h) => [h.label, h.state])).toEqual([
      ['Load', 'ok'], ['A', 'ok'], ['B', 'unconfirmed'], ['C', 'missing'], ['D', 'missing']])
    expect(row('kp').control).toBe('no-hub-record')
    expect(row('bare')).toMatchObject({ hearing: [{ state: 'missing' }], control: 'missing', issues: 2 })
  })
  it('does not judge devices whose last read was incomplete (refused by the device)', () => {
    const c = { devices, aldbByName: { ...aldbByName, bare: { loaded: true, complete: false, records: [] } } }
    const r = hubCheck(c).find((x) => x.name === 'bare')
    expect(r).toMatchObject({ loaded: false, incomplete: true, issues: 0, control: 'unknown' })
    expect(planHubFix('bare', c)).toEqual([])
    expect(planHubFixAll(c).some((o) => o.device === 'bare' || o.address === '44.44.44')).toBe(false)
  })
  it('does not judge devices whose link database is not loaded', () => {
    expect(row('ghost')).toMatchObject({ loaded: false, control: 'unknown', issues: 0, hearing: [{ state: 'unknown' }] })
  })
})

describe('fix planners', () => {
  it('adds only the missing records, with the network defaults', () => {
    expect(planHubFix('good', ctx)).toEqual([])
    expect(planHubFix('deaf', ctx)).toEqual([
      { op: 'upsert', device: 'HUB', address: '22.22.22', group: 1, is_controller: false, data: [0, 0, 0] },
      { op: 'upsert', device: 'deaf', address: HUB, group: 0, is_controller: false, data: [0, 28, 0] },
    ])
    expect(planHubFix('bare', ctx)).toEqual([
      { op: 'upsert', device: 'HUB', address: '44.44.44', group: 1, is_controller: false, data: [0, 0, 0] },
      { op: 'upsert', device: 'bare', address: HUB, group: 1, is_controller: true, data: [0, 0, 1] },
      { op: 'upsert', device: 'HUB', address: '44.44.44', group: 0, is_controller: true, data: [0, 0, 0] },
      { op: 'upsert', device: 'bare', address: HUB, group: 0, is_controller: false, data: [0, 28, 0] },
    ])
  })
  it('handles every keypad button', () => {
    const ops = planHubFix('kp', ctx)
    expect(ops).toEqual([
      { op: 'upsert', device: 'kp', address: HUB, group: 4, is_controller: true, data: [0, 0, 4] }, // B unconfirmed
      { op: 'upsert', device: 'HUB', address: '33.33.33', group: 5, is_controller: false, data: [0, 0, 0] }, // C missing
      { op: 'upsert', device: 'kp', address: HUB, group: 5, is_controller: true, data: [0, 0, 5] },
      { op: 'upsert', device: 'HUB', address: '33.33.33', group: 6, is_controller: false, data: [0, 0, 0] }, // D missing
      { op: 'upsert', device: 'kp', address: HUB, group: 6, is_controller: true, data: [0, 0, 6] },
      { op: 'upsert', device: 'HUB', address: '33.33.33', group: 0, is_controller: true, data: [0, 0, 0] }, // control
    ])
  })
  it('fix-all covers every device with issues, minus skipped and unloaded ones', () => {
    const all = planHubFixAll(ctx)
    expect(new Set(all.map((o) => o.device === 'HUB' ? o.address : o.device)))
      .toEqual(new Set(['22.22.22', 'deaf', '33.33.33', 'kp', '44.44.44', 'bare']))
    const skipped = planHubFixAll(ctx, ['kp'])
    expect(skipped.some((o) => o.device === 'kp' || o.address === '33.33.33')).toBe(false)
    expect(skipped.length).toBe(all.length - planHubFix('kp', ctx).length)
  })
  it('a fully fixed working copy has no issues left', () => {
    const fixed = JSON.parse(JSON.stringify(aldbByName))
    for (const o of planHubFixAll(ctx)) fixed[o.device].records.push(rec(o.address, o.group, o.is_controller, o.data))
    expect(hubCheck({ devices, aldbByName: fixed }).filter((r) => r.loaded).every((r) => r.issues === 0)).toBe(true)
  })
})
