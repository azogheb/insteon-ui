// Pure helpers to turn devices + a selected device's ALDB into a wiring graph.
// Each device is a custom 'device' node with input handles on the left and
// output handles on the right (one pair per keypad button). Framework-free so
// it can be unit-tested without mounting components.
import { describeRecord, isKeypad, handleId, KEYPAD_BUTTONS } from './insteon'

export function activeRecords(aldb) {
  return (aldb?.records || []).filter((r) => r.is_valid)
}

export function withNames(records, addrToName) {
  return records.map((r) => ({ ...r, name: addrToName[r.addr.toUpperCase()] || r.addr }))
}

function deviceNode(d, position, isCenter) {
  return {
    id: d.name,
    type: 'device',
    position,
    data: {
      label: d.name,
      address: d.address,
      model: d.model,
      isCenter,
      isKeypad: isKeypad(d.model),
      buttons: KEYPAD_BUTTONS,
    },
  }
}

// Selected device on the left, every other device stacked on the right. A saved
// layout (per selected device) overrides the default position for any node the user
// has dragged, so the arrangement survives redraws (e.g. after removing a link).
export function buildDeviceNodes(selected, devices, saved = {}) {
  const sel = devices.find((d) => d.name === selected)
  if (!sel) return []
  const at = (name, def) => saved[name] || def
  const nodes = [deviceNode(sel, at(sel.name, { x: 40, y: 220 }), true)]
  devices
    .filter((d) => d.name !== selected)
    .forEach((d, i) => nodes.push(deviceNode(d, at(d.name, { x: 560, y: 40 + i * 160 }), false)))
  return nodes
}

// Edges from the selected device's ALDB, wired between the right handles
// (outputs / controllers) and left handles (inputs / responders).
export function buildLinkEdges(selected, selectedModel, records, addrToName, modelByAddr) {
  const selKp = isKeypad(selectedModel)
  return records.map((r, i) => {
    const key = r.addr.toUpperCase()
    const linked = addrToName[key] || r.addr
    const linkedKp = isKeypad(modelByAddr[key])
    const ctrl = r.is_controller
    let source, target, sourceHandle, targetHandle
    if (ctrl) {
      source = selected
      sourceHandle = handleId('out', selKp, r.group)
      target = linked
      targetHandle = handleId('in', linkedKp, r.group)
    } else {
      source = linked
      sourceHandle = handleId('out', linkedKp, r.group)
      target = selected
      targetHandle = handleId('in', selKp, r.data[2])
    }
    return {
      id: `e${i}`,
      source,
      target,
      sourceHandle,
      targetHandle,
      animated: true,
      label: `${ctrl ? 'CTRL' : 'RESP'} g${r.group}`,
      style: { stroke: ctrl ? '#6366f1' : '#14b8a6', strokeWidth: 2 },
      data: {
        group: r.group,
        addr: r.addr,
        controller: ctrl,
        record: r,
        linked,
        desc: describeRecord(r),
        summary: `${selected} ${ctrl ? 'controls' : 'responds to'} ${linked}`,
      },
    }
  })
}
