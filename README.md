# insteon-ui

Self-hosted web app to configure and manage Insteon devices via a networked hub —
a transparent, reliable ALDB / scene / linking manager. Python (FastAPI + pydantic)
backend porting the proven logic from the public-domain `insteon-terminal`, plus a
Quasar (Vue 3) frontend with a drag-and-drop link graph.

See [`docs/architecture_design.md`](docs/architecture_design.md) for the full design and
[`docs/architecture_todo.md`](docs/architecture_todo.md) for phased progress.

## Gate goal
100% test coverage of the **ported** code (`backend/insteon_ui/protocol/` and
`backend/insteon_ui/devices/`), enforced in CI. The ported code is pure and
deterministic; a simulated hub drives behavior tests without hardware.

## Backend — develop & test

```bash
cd backend
uv sync                 # create venv + install deps
uv run pytest           # runs tests with the 100% coverage gate on protocol/ + devices/
uv run ruff check .     # lint
```

## Frontend — develop & build

```bash
cd frontend
npm install
npm run dev      # dev server on :9000, proxies /api + /ws to backend :8000
npm run build    # production build to dist/
npm test         # Vitest unit tests
```

## Run it

**Demo (no hardware)** — an in-memory simulated Insteon network:

```bash
cd frontend && npm install && npm run build && cd ../backend
INSTEON_UI_CONFIG=config.sim.yaml INSTEON_UI_STATIC=../frontend/dist \
  uv run python -m insteon_ui.server
# open http://localhost:8000
```

**Against a real hub** — copy `backend/config.example.yaml` to `backend/config.yaml`,
fill in your hub IP + the login/password on the back of the hub + your devices, then:

```bash
cd backend
INSTEON_UI_STATIC=../frontend/dist uv run python -m insteon_ui.server
```

If the hub is unreachable at startup the UI still loads — reconnect from the **Settings**
page. Find your PLM/hub address in the **Event log** (the GetIMInfo reply) if you don't know it.

**Docker** — put your `config.yaml` in `./config/` and:

```bash
docker compose up --build   # serves on :8000
```

## Status
Phases 0–8 complete:
- **Backend** — protocol core, ALDB + device core, phase-1 devices + modem (all ported,
  100% coverage), async transport + SimulatedHub, service layer, FastAPI REST + WebSocket.
  **159 tests, 100% coverage** on the gated packages (`protocol/`, `devices/`).
- **Frontend** — Quasar SPA: devices table, Vue Flow **link graph**, scenes, live event
  log, settings. Builds clean; Vitest unit tests green.

- **Packaging** — runnable server entrypoint (YAML config; sim demo mode), SPA served by the
  backend, backup/restore, multi-stage Dockerfile + docker-compose.

Remaining: additional device types (thermostat, sensors, fanlinc, iolinc, …). See
`docs/architecture_todo.md`.
