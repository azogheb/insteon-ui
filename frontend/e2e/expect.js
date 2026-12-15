// Independent expectations derived from the fixture for acceptance tests (NOT
// using src/lib/*), shared by several spec files.
import { house } from './mock.js'

const HUB = new Set(['2413U', '2448A7', 'modem'])
const byName = Object.fromEntries(house.devices.map((d) => [d.name, d]))
const recs = (name) => (house.aldb[name]?.records || []).filter((r) => r.is_valid)

// independent hub check: hearing groups (1; keypads 1,3-6) + group-0 control
const hubDev = house.devices.find((d) => HUB.has(d.model))
const hasRec = (name, addr, g, ctrl) => recs(name).some((x) => x.addr.toUpperCase() === addr.toUpperCase() && x.group === g && x.is_controller === ctrl)
export function hubIssues(name) {
  const d = byName[name]
  if (HUB.has(d.model) || !house.aldb[name]?.loaded || !house.aldb[hubDev.name]?.loaded) return 0
  const groups = d.model === '2487S' ? [1, 3, 4, 5, 6] : [1]
  let n = groups.filter((g) => !(hasRec(name, hubDev.address, g, true) && hasRec(hubDev.name, d.address, g, false))).length
  if (!(hasRec(hubDev.name, d.address, 0, true) && hasRec(name, hubDev.address, 0, false))) n += 1
  return n
}
