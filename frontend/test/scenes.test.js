import { describe, it, expect } from 'vitest'
import {
  deriveScenes, hubMirror, freeHubGroup, planDeleteScene, planFixMember, planMirror, planSceneEdit, sceneKey,
  mirrorFollows, planFollow,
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

describe('button LEDs (phase 7)', () => {
  const ledCtx = { ...ctx, aldbByName: { ...aldbByName,
    // kp responds to HUB group 7 with button B's LED, off when the scene turns on
    kp: { loaded: true, records: [...aldbByName.kp.records, rec('4C.07.49', 7, false, [0, 27, 4])] },
    HUB: { loaded: true, records: [...aldbByName.HUB.records, rec('11.11.11', 7, true)] } } }
  const hub7 = deriveScenes(ledCtx).find((s) => s.controller === 'HUB' && s.group === 7)
  it('marks keypad members responding with A–D as LED members', () => {
    expect(hub7.members.find((m) => m.name === 'kp')).toMatchObject({ led: true, ledButton: 'B', ledOn: false, button: 'B' })
    expect(hub7.members.find((m) => m.name === 'lamp')).toMatchObject({ led: false, ledButton: null })
  })
  it('a keypad responding with Load is not an LED member', () => {
    const c = { ...ledCtx, aldbByName: { ...ledCtx.aldbByName, kp: { loaded: true, records: [rec('4C.07.49', 7, false, [255, 28, 1])] } } }
    expect(deriveScenes(c).find((s) => s.controller === 'HUB' && s.group === 7).members.find((m) => m.name === 'kp').led).toBe(false)
  })
  it('mirror detection ignores the original controller following its copy', () => {
    // HUB g7 = lamp + fan (+ kp following) still mirrors kp A (lamp + fan)
    const kpA = deriveScenes(ledCtx).find((s) => s.controller === 'kp' && s.group === 3)
    const all = deriveScenes(ledCtx)
    expect(hubMirror(kpA, all).key).toBe('4C.07.49|7')
    expect(mirrorFollows(kpA, hubMirror(kpA, all))).toBe(true)
    expect(mirrorFollows(S('kp', 3), hubMirror(S('kp', 3), scenes))).toBe(false)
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
      { op: 'delete', device: 'fan', address: '11.11.11', group: 3, is_controller: false, button: 1 },
      { op: 'delete', device: 'kp', address: '22.22.22', group: 3, is_controller: true },
      { op: 'delete', device: 'lamp', address: '11.11.11', group: 3, is_controller: false, button: 1 },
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
      // phase 7: kp itself follows the copy, with its own button A (group 3) lighting
      { op: 'upsert', device: 'HUB', address: '11.11.11', group: 9, is_controller: true, data: [0, 0, 9] },
      { op: 'upsert', device: 'kp', address: '4C.07.49', group: 9, is_controller: false, data: [255, 28, 3] },
    ])
  })
  it('a non-keypad controller follows with its load', () => {
    const lampScene = deriveScenes({ ...ctx, aldbByName: { ...aldbByName,
      lamp: { loaded: true, records: [...aldbByName.lamp.records, rec('33.33.33', 2, true)] },
      fan: { loaded: true, records: [...aldbByName.fan.records, rec('22.22.22', 2, false)] } } })
      .find((s) => s.controller === 'lamp' && s.group === 2)
    expect(planFollow(lampScene, devices[0], 9)[1]).toEqual(
      { op: 'upsert', device: 'lamp', address: '4C.07.49', group: 9, is_controller: false, data: [255, 28, 1] })
  })
  it('follow keeps a controller record the hub already has (regression: phantom "modify")', () => {
    const lampScene = deriveScenes({ ...ctx, aldbByName: { ...aldbByName,
      lamp: { loaded: true, records: [...aldbByName.lamp.records, rec('33.33.33', 2, true)] },
      fan: { loaded: true, records: [...aldbByName.fan.records, rec('22.22.22', 2, false)] } } })
      .find((s) => s.controller === 'lamp' && s.group === 2)
    // the hub copy already controls lamp (e.g. linked with the set button, data = device type bytes)
    const mirror = { members: [{ addr: '22.22.22', ctrl: { data: [1, 66, 69] } }] }
    expect(planFollow(lampScene, devices[0], 9, mirror)).toEqual([
      { op: 'upsert', device: 'lamp', address: '4C.07.49', group: 9, is_controller: false, data: [255, 28, 1] }])
    // without one, the controller record is added
    expect(planFollow(lampScene, devices[0], 9, { members: [] })).toHaveLength(2)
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
      { op: 'delete', device: 'fan', address: '11.11.11', group: 3, is_controller: false, button: 1 }, // fan removed
      { op: 'delete', device: 'kp', address: '33.33.33', group: 3, is_controller: true },
      { op: 'upsert', device: 'kp', address: '44.44.44', group: 3, is_controller: true, data: [0, 0, 3] }, // mb added
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 3, is_controller: false, data: [255, 26, 1] }, // re-level
      { op: 'upsert', device: 'mb', address: '11.11.11', group: 3, is_controller: false, data: [255, 28, 1] },
    ])
    expect(planSceneEdit(S('kp', 3), { controller: kp, group: 3, members: [m('lamp', '22.22.22', [128, 26, 1]), m('fan', '33.33.33')] })).toEqual([])
  })
  it('edit: moving to another button moves every record, keeping data', () => {
    const ops = planSceneEdit(S('kp', 3), { controller: kp, group: 6, members: [m('lamp', '22.22.22', [128, 26, 1]), m('fan', '33.33.33')] })
    expect(ops).toEqual([
      { op: 'upsert', device: 'kp', address: '22.22.22', group: 6, is_controller: true, data: [0, 0, 3], original: { address: '22.22.22', group: 3, is_controller: true } },
      { op: 'upsert', device: 'kp', address: '33.33.33', group: 6, is_controller: true, data: [0, 0, 3], original: { address: '33.33.33', group: 3, is_controller: true } },
      { op: 'upsert', device: 'lamp', address: '11.11.11', group: 6, is_controller: false, data: [128, 26, 1], original: { address: '11.11.11', group: 3, is_controller: false, button: 1 } },
      { op: 'upsert', device: 'fan', address: '11.11.11', group: 6, is_controller: false, data: [255, 28, 1], original: { address: '11.11.11', group: 3, is_controller: false, button: 1 } },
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

describe('keypads with several buttons in one scene (phase 7)', () => {
  // kp2: a second keypad responding to HUB g7 with its Load AND button B's LED
  const dev2 = [...devices, { name: 'kp2', address: '66.66.66', model: '2487S' }]
  const c = { devices: dev2, sceneNames: {}, aldbByName: { ...aldbByName,
    HUB: { loaded: true, records: [...aldbByName.HUB.records, rec('66.66.66', 7, true)] },
    kp2: { loaded: true, records: [rec('4C.07.49', 7, false, [255, 28, 1]), rec('4C.07.49', 7, false, [0, 27, 4])] } } }
  const hub7 = deriveScenes(c).find((s) => s.controller === 'HUB' && s.group === 7)
  const kp2 = hub7.members.filter((m) => m.name === 'kp2')
  it('lists each button as its own member, sharing the controller record', () => {
    expect(kp2.map((m) => [m.id, m.led, m.state])).toEqual([['66.66.66|1', false, 'ok'], ['66.66.66|4', true, 'ok']])
  })
  it('deleting the scene deletes each button record and the controller record once', () => {
    const ops = planDeleteScene(hub7).filter((o) => o.device === 'kp2' || o.address === '66.66.66')
    expect(ops).toEqual([
      { op: 'delete', device: 'HUB', address: '66.66.66', group: 7, is_controller: true },
      { op: 'delete', device: 'kp2', address: '4C.07.49', group: 7, is_controller: false, button: 1 },
      { op: 'delete', device: 'kp2', address: '4C.07.49', group: 7, is_controller: false, button: 4 },
    ])
  })
  const hubC = { name: 'HUB', address: '4C.07.49' }
  const keep = hub7.members.filter((m) => m.name !== 'kp2' && m.state !== 'removing')
    .map((m) => ({ name: m.name, address: m.addr, data: [...m.data] }))
  it('dropping only the LED deletes only that button record', () => {
    const ops = planSceneEdit(hub7, { controller: hubC, group: 7, members: [...keep, { name: 'kp2', address: '66.66.66', data: [255, 28, 1] }] })
    expect(ops).toEqual([{ op: 'delete', device: 'kp2', address: '4C.07.49', group: 7, is_controller: false, button: 4 }])
  })
  it('switching a row from Load to LED C replaces that button record', () => {
    const ops = planSceneEdit(hub7, { controller: hubC, group: 7, members: [...keep,
      { name: 'kp2', address: '66.66.66', data: [255, 28, 5] }, { name: 'kp2', address: '66.66.66', data: [0, 27, 4] }] })
    expect(ops).toEqual([
      { op: 'delete', device: 'kp2', address: '4C.07.49', group: 7, is_controller: false, button: 1 },
      { op: 'upsert', device: 'kp2', address: '4C.07.49', group: 7, is_controller: false, data: [255, 28, 5] },
    ])
  })
  it('the mirror adds one controller record per device', () => {
    const kpScene = { ...hub7, runnable: false, controllerIsHub: false, controllerKnown: false, members: hub7.members }
    const ops = planMirror(kpScene, hubC, 9)
    expect(ops.filter((o) => o.device === 'HUB' && o.address === '66.66.66')).toHaveLength(1)
    expect(ops.filter((o) => o.device === 'kp2').map((o) => o.data[2])).toEqual([1, 4])
  })
})

describe('editing without changes plans nothing (regression: silent repairs)', () => {
  // the real-house fixture has broken / unconfirmed members (incl. the hub) in 14
  // scenes; opening the editor and saving used to "complete" all of them with
  // default data — e.g. hub responder records with [255, 28, 1]
  it('every scene of the real-house fixture: unchanged edit -> 0 ops', async () => {
    const fs = await import('node:fs')
    const house = JSON.parse(fs.readFileSync(new URL('../e2e/fixtures/house.json', import.meta.url), 'utf8'))
    const all = deriveScenes({ devices: house.devices, aldbByName: house.aldb, sceneNames: {} })
    const user = all.filter((s) => s.kind === 'scene')
    expect(user.some((s) => s.members.some((m) => m.state === 'broken' || m.state === 'unconfirmed'))).toBe(true)
    for (const s of user) {
      const members = s.members.filter((m) => m.known && m.state !== 'removing')
        .map((m) => ({ name: m.name, address: m.addr, data: m.data ? [...m.data] : [255, 28, 1], keep: true }))
      expect(planSceneEdit(s, { controller: { name: s.controller, address: s.controllerAddr }, group: s.group, members }), s.key)
        .toEqual([])
    }
  })
  it('a kept broken member stays (not deleted), an edited one is completed, a move carries kept records', async () => {
    const fs = await import('node:fs')
    const house = JSON.parse(fs.readFileSync(new URL('../e2e/fixtures/house.json', import.meta.url), 'utf8'))
    const all = deriveScenes({ devices: house.devices, aldbByName: house.aldb, sceneNames: {} })
    const s = all.find((x) => x.title === 'Kitchen Keypad · D') // China Cabinet broken (controller record only)
    const cc = s.members.find((m) => m.name === 'China Cabinet')
    const row = (keep, data = [255, 28, 1]) => ({ name: cc.name, address: cc.addr, data, keep })
    const hubRows = s.members.filter((m) => m.known && m.hub).map((m) => ({ name: m.name, address: m.addr, data: [...m.data], keep: true }))
    const edit = (rows, group = s.group) => planSceneEdit(s, { controller: { name: s.controller, address: s.controllerAddr }, group, members: [...rows, ...hubRows] })
    expect(edit([row(true)])).toEqual([])                          // kept: nothing, not deleted
    expect(edit([row(false, [128, 28, 1])])).toEqual([             // edited: its responder is added
      { op: 'upsert', device: 'China Cabinet', address: s.controllerAddr, group: s.group, is_controller: false, data: [128, 28, 1] }])
    const moved = edit([row(true)], 9)                             // move: the controller record follows
    expect(moved.some((o) => o.device === s.controller && o.address === cc.addr && o.group === 9 && o.is_controller)).toBe(true)
    expect(moved.some((o) => o.device === 'China Cabinet')).toBe(false) // still nothing invented for it
  })
})
