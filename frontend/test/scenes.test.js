import { describe, it, expect } from 'vitest'
import {
  deriveScenes, hubMirror, freeHubGroup, planDeleteScene, planFixMember, planMirror, planSceneEdit, sceneKey,
} from '../src/lib/scenes.js'

const rec = (addr, group, ctrl, data, extra = {}) =>
  ({ addr, group, data: data || (ctrl ? [0, 0, group] : [255, 28, 1]), is_controller: ctrl, is_valid: true, ...extra })

const devices = [
  { name: 'HUB', address: '4C.07.49', model: '2413U' },
  { name: 'kp', address: '11.11.11', model: '2487S' },
  { name: 'lamp', address: '22.22.22', model: '2477D' },
  { name: 'fan', address: '33.33.33', model: '2477D' },
  { name: 'mb', address: '44.44.44', model: '2477D' },
  { name: 'ghost', address: '55.55.55', model: '2477D' }, // not loaded
]
const aldbByName = {
  HUB: { loaded: true, records: [
    rec('22.22.22', 0, true), rec('33.33.33', 0, true), // hub management g0
    rec('22.22.22', 7, true), rec('33.33.33', 7, true), // hub scene g7 = mirror of kp A
    rec('22.22.22', 1, false), // lamp reports to the hub (status)
  ] },
  kp: { loaded: true, records: [
    rec('22.22.22', 3, true), rec('33.33.33', 3, true), // kp A -> lamp, fan
    rec('22.22.22', 4, true), // kp B -> lamp, but lamp lacks the responder: broken
  ] },
  lamp: { loaded: true, records: [
    rec('11.11.11', 3, false, [128, 26, 1]), rec('4C.07.49', 0, false), rec('4C.07.49', 7, false),
    rec('4C.07.49', 1, true), // lamp g1 -> HUB
    rec('11.11.11', 5, false), // responds to kp C, kp has no controller record: unconfirmed
  ] },
  fan: { loaded: true, records: [rec('11.11.11', 3, false), rec('4C.07.49', 0, false), rec('4C.07.49', 7, false)] },
  mb: { loaded: true, records: [rec('33.33.33', 6, true)] }, // mb g6 -> fan: dead (fan lacks responder)
}
const ctx = { devices, aldbByName, sceneNames: { '11.11.11|3': 'Evening' } }
const scenes = deriveScenes(ctx)
const S = (controller, group) => scenes.find((s) => s.controller === controller && s.group === group)

describe('deriveScenes', () => {
  it('builds one scene per controller + group, named when known', () => {
    expect(S('kp', 3)).toMatchObject({ key: '11.11.11|3', name: 'Evening', title: 'Evening', trigger: 'kp · A', button: 'A' })
    expect(S('kp', 4)).toMatchObject({ name: null, title: 'kp · B' })
    expect(S('HUB', 7)).toMatchObject({ trigger: 'Hub group 7', runnable: true, controllerIsHub: true })
    expect(S('mb', 6).trigger).toBe('mb · g6')
  })
  it('gives each member a state, level and button', () => {
    const a = S('kp', 3)
    expect(a.members.map((m) => [m.name, m.state])).toEqual([['fan', 'ok'], ['lamp', 'ok']])
    expect(a.members.find((m) => m.name === 'lamp')).toMatchObject({ levelPct: 50, ramp: '2 s' })
    expect(S('kp', 4).members[0].state).toBe('broken')
    expect(S('kp', 5).members[0].state).toBe('unconfirmed')
  })
  it('computes health', () => {
    expect(S('kp', 3).health).toBe('working')
    expect(S('kp', 4).health).toBe('dead')
    expect(S('mb', 6).health).toBe('dead')
    expect(S('kp', 5).health).toBe('partial')
  })
  it('classifies hub management and status links', () => {
    expect(S('HUB', 0).kind).toBe('hub-mgmt')
    expect(S('lamp', 1).kind).toBe('status')
    expect(S('kp', 3).kind).toBe('scene')
    expect(S('HUB', 0).runnable).toBe(false)
  })
  it('marks unknown members and pending/removing records', () => {
    const c = { ...ctx, aldbByName: { ...aldbByName, kp: { loaded: true, records: [rec('55.55.55', 3, true), rec('22.22.22', 3, true, null, { status: 'added' })], removed: [rec('33.33.33', 3, true)] } } }
    const a = deriveScenes(c).find((s) => s.controller === 'kp' && s.group === 3)
    const by = Object.fromEntries(a.members.map((m) => [m.name, m]))
    expect(by.ghost.state).toBe('unknown')
    expect(by.lamp.pending).toBe(true)
    // kp's controller record for fan is being removed: after Sync fan only holds the responder
    expect(by.fan.state).toBe('unconfirmed')
    expect(by.fan.pending).toBe(true)
    expect(by.ghost.pending).toBe(false)
    expect(a.pending).toBe(2)
  })
  it('a scene whose every record is being removed is "deleting"', () => {
    const c = { ...ctx, aldbByName: { ...aldbByName, mb: { loaded: true, records: [], removed: [rec('33.33.33', 6, true)] } } }
    expect(deriveScenes(c).find((s) => s.controller === 'mb').health).toBe('deleting')
  })
})

describe('hub members (phase 6)', () => {
  it('do not affect scene health; a deaf hub is flagged separately', () => {
    const c = { ...ctx, aldbByName: { ...aldbByName,
      kp: { loaded: true, records: [...aldbByName.kp.records, rec('4C.07.49', 3, true)] } } } // kp A lists the hub, hub has no responder
    const a = deriveScenes(c).find((s) => s.controller === 'kp' && s.group === 3)
    expect(a.members.find((m) => m.name === 'HUB').state).toBe('broken')
    expect(a.health).toBe('working')
    expect(a.hubCantHear).toBe(true)
    expect(S('kp', 3).hubCantHear).toBe(false)
  })
})

describe('mirrors and free hub groups', () => {
  it('finds the hub scene with the same responding members', () => {
    expect(hubMirror(S('kp', 3), scenes).key).toBe('4C.07.49|7')
    expect(hubMirror(S('HUB', 7), scenes).key).toBe('4C.07.49|7') // its own mirror
    expect(hubMirror(S('kp', 4), scenes)).toBeNull() // dead: nothing responds
    expect(hubMirror(S('kp', 5), scenes)).toBeNull() // lamp only: no hub scene with exactly that
  })
  it('picks the lowest hub group the hub does not control', () => {
    expect(freeHubGroup(scenes, '4c.07.49')).toBe(1)
    const used = deriveScenes({ ...ctx, aldbByName: { ...aldbByName, HUB: { loaded: true, records: [rec('22.22.22', 1, true), rec('22.22.22', 2, true)] } } })
    expect(freeHubGroup(used, '4C.07.49')).toBe(3)
  })
  it('sceneKey upper-cases', () => {
    expect(sceneKey('aa.bb.cc', 4)).toBe('AA.BB.CC|4')
  })
})

describe('planners', () => {
  it('delete removes every record on every side', () => {
    expect(planDeleteScene(S('kp', 3))).toEqual([
      { op: 'delete', device: 'kp', address: '33.33.33', group: 3, is_controller: true },
      { op: 'delete', device: 'fan', address: '11.11.11', group: 3, is_controller: false },
      { op: 'delete', device: 'kp', address: '22.22.22', group: 3, is_controller: true },
      { op: 'delete', device: 'lamp', address: '11.11.11', group: 3, is_controller: false },
    ])
    expect(planDeleteScene(S('mb', 6))).toEqual([
      { op: 'delete', device: 'mb', address: '33.33.33', group: 6, is_controller: true },
    ])
  })
  it('fix adds whichever record is missing', () => {
    expect(planFixMember(S('kp', 4), S('kp', 4).members[0])).toEqual([
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 4, is_controller: false, data: [255, 28, 1] }])
    expect(planFixMember(S('kp', 5), S('kp', 5).members[0])).toEqual([
      { op: 'upsert', device: 'kp', address: '22.22.22', group: 5, is_controller: true, data: [0, 0, 5] }])
  })
  it('mirror creates a hub scene with the same members and levels', () => {
    const hub = devices[0]
    expect(planMirror(S('kp', 3), hub, 9)).toEqual([
      { op: 'upsert', device: 'HUB', address: '33.33.33', group: 9, is_controller: true, data: [0, 0, 9] },
      { op: 'upsert', device: 'fan', address: '4C.07.49', group: 9, is_controller: false, data: [255, 28, 1] },
      { op: 'upsert', device: 'HUB', address: '22.22.22', group: 9, is_controller: true, data: [0, 0, 9] },
      { op: 'upsert', device: 'lamp', address: '4C.07.49', group: 9, is_controller: false, data: [128, 26, 1] },
    ])
  })

  const kp = { name: 'kp', address: '11.11.11' }
  const m = (name, address, data = [255, 28, 1]) => ({ name, address, data })
  it('new scene: controller + responder record per member', () => {
    expect(planSceneEdit(null, { controller: kp, group: 6, members: [m('lamp', '22.22.22', [64, 28, 1])] })).toEqual([
      { op: 'upsert', device: 'kp', address: '22.22.22', group: 6, is_controller: true, data: [0, 0, 6] },
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 6, is_controller: false, data: [64, 28, 1] },
    ])
  })
  it('edit: add, remove and re-level members; unchanged members produce nothing', () => {
    const ops = planSceneEdit(S('kp', 3), { controller: kp, group: 3, members: [
      m('lamp', '22.22.22', [255, 26, 1]), // level change
      m('mb', '44.44.44'), // added
    ] })
    expect(ops).toEqual([
      { op: 'delete', device: 'kp', address: '33.33.33', group: 3, is_controller: true }, // fan removed
      { op: 'delete', device: 'fan', address: '11.11.11', group: 3, is_controller: false },
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 3, is_controller: false, data: [255, 26, 1] },
      { op: 'upsert', device: 'kp', address: '44.44.44', group: 3, is_controller: true, data: [0, 0, 3] },
      { op: 'upsert', device: 'mb', address: '11.11.11', group: 3, is_controller: false, data: [255, 28, 1] },
    ])
    expect(planSceneEdit(S('kp', 3), { controller: kp, group: 3, members: [m('lamp', '22.22.22', [128, 26, 1]), m('fan', '33.33.33')] })).toEqual([])
  })
  it('edit: moving to another button moves every record, keeping data', () => {
    const ops = planSceneEdit(S('kp', 3), { controller: kp, group: 6, members: [m('lamp', '22.22.22', [128, 26, 1]), m('fan', '33.33.33')] })
    expect(ops).toEqual([
      { op: 'upsert', device: 'kp', address: '22.22.22', group: 6, is_controller: true, data: [0, 0, 3], original: { address: '22.22.22', group: 3, is_controller: true } },
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 6, is_controller: false, data: [128, 26, 1], original: { address: '11.11.11', group: 3, is_controller: false } },
      { op: 'upsert', device: 'kp', address: '33.33.33', group: 6, is_controller: true, data: [0, 0, 3], original: { address: '33.33.33', group: 3, is_controller: true } },
      { op: 'upsert', device: 'fan', address: '11.11.11', group: 6, is_controller: false, data: [255, 28, 1], original: { address: '11.11.11', group: 3, is_controller: false } },
    ])
  })
  it('edit: a broken member gets its missing responder record', () => {
    const ops = planSceneEdit(S('kp', 4), { controller: kp, group: 4, members: [m('lamp', '22.22.22')] })
    expect(ops).toEqual([{ op: 'upsert', device: 'lamp', address: '11.11.11', group: 4, is_controller: false, data: [255, 28, 1] }])
  })
  it('edit: changing the controller rebuilds the scene', () => {
    const ops = planSceneEdit(S('mb', 6), { controller: kp, group: 6, members: [m('fan', '33.33.33')] })
    expect(ops[0]).toMatchObject({ op: 'delete', device: 'mb' })
    expect(ops.slice(1)).toEqual([
      { op: 'upsert', device: 'kp', address: '33.33.33', group: 6, is_controller: true, data: [0, 0, 6] },
      { op: 'upsert', device: 'fan', address: '11.11.11', group: 6, is_controller: false, data: [255, 28, 1] },
    ])
  })
})
