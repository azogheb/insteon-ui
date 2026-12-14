// Prepares a throwaway backend for the record-editing acceptance tests
// (docs/device_insights_design.md, phase 4): simulated hub, devices and ALDB
// working copy = baseline = the real-house fixture. Never touches the live app.
//   node e2e/sim-backend.mjs <dir>   → writes <dir>/config.yaml + <dir>/data/*
import fs from 'node:fs'
import path from 'node:path'

const dir = path.resolve(process.argv[2] || 'test-results/sim-backend')
const house = JSON.parse(fs.readFileSync(new URL('./fixtures/house.json', import.meta.url), 'utf8'))
fs.rmSync(dir, { recursive: true, force: true })
fs.mkdirSync(path.join(dir, 'data'), { recursive: true })

const hub = house.devices.find((d) => d.model === '2413U')
const y = (v) => JSON.stringify(v) // JSON is valid YAML
const config = [
  'hub:', '  kind: sim',
  `modem_address: ${y(hub ? hub.address : '11.11.11')}`,
  'devices:',
  ...house.devices.map((d) => `  - {name: ${y(d.name)}, address: ${y(d.address)}, model: ${y(d.model)}, product: ${y(d.product ?? null)}, description: ${y(d.description ?? null)}}`),
  `data_dir: ${y(path.join(dir, 'data'))}`,
  'log_level: WARNING',
].join('\n') + '\n'
fs.writeFileSync(path.join(dir, 'config.yaml'), config)

const links = {}
for (const [name, a] of Object.entries(house.aldb)) {
  if (!a.loaded) continue
  links[name] = (a.records || []).filter((r) => r.is_valid)
    .map((r) => ({ addr: r.addr, group: r.group, controller: r.is_controller, data: r.data }))
}
fs.writeFileSync(path.join(dir, 'data', 'aldb_working.yaml'), y(links) + '\n')
fs.writeFileSync(path.join(dir, 'data', 'aldb_baseline.yaml'), y(links) + '\n')
console.log(`sim backend prepared in ${dir}`)
