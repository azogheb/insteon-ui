# Dependency updates (design)

## v0.4.1: security and in-range updates (2026-12-15)

**Goal:** clear every known advisory that ships in the Docker image, and bring
all dependencies up to date **within their existing version ranges** (no major
upgrades), then release v0.4.1, the first release published by
`release.yml`.

**Audit before** (npm audit, pip-audit on the locked runtime set):

| Package | Advisory | Shipped in the image? |
|---|---|---|
| certifi 2026.7.22 | PYSEC-2026-4320 | yes (httpx) |
| axios 1.19 / follow-redirects | high | the browser bundle ships, but the flaws are in the Node fetch/redirect paths |
| vue / @vue/server-renderer 3.5.40 | high (SSR XSS) | yes; SSR is unused |
| quasar 2.23 | low (openURL) | yes; unused |
| nanoid, source-map-js | high | no (build-time) |
| vitest / @vitest/mocker 4.1.10 | moderate | no (tests) |
| vite 5 / esbuild | high / moderate, **dev server only** | no; needs vite 8 (major) |

**Approach:** `uv lock --upgrade` (the pyproject specifiers are `>=`, so this is
everything latest that resolves) and `npm update` within the `^` ranges.
`@playwright/test` stays pinned exactly; moving it changes the browser build, so
it goes with the major upgrades. The full suite is the gate: lint, pytest (100 %
gate), Vitest, Playwright and a Docker build.

**npm 10 resolver bug:** `npm update` and `npm install vitest@…` crash in npm
10.9 with `Cannot read properties of null (reading 'edgesOut')` in arborist's
`#loadPeerSet`, triggered by vitest's peer dependency on vite. The dev
dependencies were updated with `npx npm@11 install`. But npm 11 writes a lockfile
that npm 10's `npm ci` (used by CI and the Dockerfile) rejects as missing the
optional `esbuild` platform packages. `npm install --package-lock-only` with npm
10 then completes the lockfile, after which `npm ci` works on both.

**Result:** `npm audit --omit=dev` shows 0; pip-audit shows none. Only
vite/esbuild remain (dev server, major upgrade). certifi is now 2026.11.20.
FastAPI 0.168 adds `opentelemetry-api` (API only, no exporter: nothing is sent).

**Rejected for v0.4.1:** the majors (vite 8 + vitest 5 + @vitejs/plugin-vue 6 +
@quasar/vite-plugin 2, pinia 4, vue-router 5, @quasar/extras 2, Playwright
1.66). Each needs migration work and its own tests, so they get their own
milestone. The vite/esbuild advisories they would clear only affect
`npm run dev`, not the image.

**Release note (process):** tags must be pushed **one at a time**. GitHub
creates no tag events when more than 3 tags are pushed at once, which is why
pushing v0.1.0–v0.4.0 together published nothing.

**Verification**
1. `npm audit --omit=dev`: no advisory left that applies to shipped code
   (only the vite/esbuild dev-server items remain).
2. `pip-audit` on the locked runtime requirements: clean.
3. All suites green locally, then on GitHub CI.
4. The `v0.4.1` tag publishes `ghcr.io/bartei/insteon-ui:0.4.1` for amd64 and
   arm64, plus a GitHub Release.
