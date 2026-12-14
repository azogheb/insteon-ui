import { describe, it, expect } from 'vitest'
import {
  activeRecords, buildDeviceNodes, buildLinkEdges, withNames,
} from '../src/lib/graph.js'

const aldb = {
  records: [
    { addr: 'AA.BB.CC', type: 0xe2, group: 1, data: [0, 0, 1], is_controller: true, is_valid: true },
    { addr: 'DD.EE.FF', type: 0xa2, group: 2, data: [255, 28, 4], is_controller: false, is_valid: true },
    { addr: '00.00.00', type: 0x00, group: 0, data: [0, 0, 0], is_controller: false, is_valid: false },
  ],
}
const devices = [
  { name: 'sel', address: '11.22.33', model: '2487S' },
  { name: 'lamp', address: 'AA.BB.CC', model: '2477D' },
  { name: 'fan', address: 'DD.EE.FF', model: '2477D' },
]
const addrToName = { 'AA.BB.CC': 'lamp', 'DD.EE.FF': 'fan' }
const modelByAddr = { 'AA.BB.CC': '2477D', 'DD.EE.FF': '2477D' }

describe('wiring graph', () => {
  it('keeps only valid records and resolves names', () => {
    const recs = withNames(activeRecords(aldb), addrToName)
    expect(recs).toHaveLength(2)
    expect(recs[0].name).toBe('lamp')
  })

  it('builds device nodes with the selected one centered', () => {
    const nodes = buildDeviceNodes('sel', devices)
    expect(nodes).toHaveLength(3)
    expect(nodes[0]).toMatchObject({ id: 'sel', type: 'device' })
    expect(nodes[0].data).toMatchObject({ isCenter: true, isKeypad: true })
    expect(buildDeviceNodes('missing', devices)).toHaveLength(0)
  })

  it('wires controller records out-of-selected into responder inputs', () => {
    const edges = buildLinkEdges('sel', '2487S', activeRecords(aldb), addrToName, modelByAddr)
    // keypad controller on group 1 -> its Load output handle, into the lamp's generic input
    expect(edges[0]).toMatchObject({
      source: 'sel', sourceHandle: 'out-1', target: 'lamp', targetHandle: 'in',
    })
    expect(edges[0].label).toContain('CTRL')
  })

  it('wires responder records from the controller output into the keypad button input', () => {
    const edges = buildLinkEdges('sel', '2487S', activeRecords(aldb), addrToName, modelByAddr)
    // fan controls the keypad; keypad responds on button 4 (data3)
    expect(edges[1]).toMatchObject({
      source: 'fan', sourceHandle: 'out', target: 'sel', targetHandle: 'in-4',
    })
    expect(edges[1].data.desc).toBe('turns on to 100% over 0.5 s (Button B)')
  })
})
