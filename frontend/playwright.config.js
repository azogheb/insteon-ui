// Acceptance tests (docs/graph_layout_design.md A1–A16, docs/device_insights_design.md
// D1–D7, E1–E7). Two projects:
//  - chromium: the production build under `vite preview`; every /api call and the
//    /ws socket are answered in-browser by e2e/mock.js (no backend at all).
//  - sim-backend: record-editing tests against the REAL backend in simulated-hub
//    mode (throwaway config/data from the fixture, port 8765) behind a second
//    preview (4174). Neither ever touches the live app on :8000 or the hub.
import { defineConfig, devices } from '@playwright/test'

const PORT = 4173
const SIM_PORT = 4174
const SIM_API = 8765
const SIM_DIR = 'test-results/sim-backend'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: /(editing|scenes-edit|hub-edit)\.spec\.js/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 } },
    },
    // the sim-backend specs share ONE backend: run them one file after another
    // (files in a project otherwise run in parallel workers and would clobber
    // each other's working copy), each file serial inside
    {
      name: 'sim-backend',
      testMatch: /editing\.spec\.js/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, baseURL: `http://127.0.0.1:${SIM_PORT}` },
    },
    {
      name: 'sim-backend-scenes',
      testMatch: /scenes-edit\.spec\.js/,
      dependencies: ['sim-backend'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, baseURL: `http://127.0.0.1:${SIM_PORT}` },
    },
    {
      name: 'sim-backend-hub',
      testMatch: /hub-edit\.spec\.js/,
      dependencies: ['sim-backend-scenes'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, baseURL: `http://127.0.0.1:${SIM_PORT}` },
    },
  ],
  webServer: [
    {
      command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${PORT} --strictPort`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `node e2e/sim-backend.mjs ${SIM_DIR} && cd ../backend && `
        + `INSTEON_UI_CONFIG=../frontend/${SIM_DIR}/config.yaml INSTEON_UI_HOST=127.0.0.1 INSTEON_UI_PORT=${SIM_API} `
        + '.venv/bin/python -m insteon_ui.server',
      url: `http://127.0.0.1:${SIM_API}/api/system/status`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // waits for the first server's build; serves the same dist, proxied to the sim backend
      command: `INSTEON_API=http://127.0.0.1:${SIM_API} npx vite preview --host 127.0.0.1 --port ${SIM_PORT} --strictPort`,
      url: `http://127.0.0.1:${SIM_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
