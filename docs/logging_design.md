# Protocol trace logging — design

## Goal
Make `log_level: DEBUG` actually show what's happening on the wire. Before this
there were **zero `.debug()` calls** in the codebase, so DEBUG produced nothing
but framework noise — useless for diagnosing hub/ALDB behaviour.

## Approach
loguru as the single sink for the whole app (ours + uvicorn/fastapi/asyncio),
with the trace emitted at the one chokepoint every message flows through.

- **`logging_setup.configure(level)`** (new module): removes loguru's default
  handler, adds a colorized, source-located stderr sink, and installs an
  `_InterceptHandler` so stdlib `logging` (uvicorn/fastapi/asyncio) funnels into
  the same stream. Called once in `server.build_app` from `config.log_level`.
  `uvicorn.run(..., log_config=None)` so uvicorn doesn't reset it.
- **`transport/connection.py`** is the choke point: `send()` (every outbound) and
  `_read_loop()` (every decoded inbound) each emit one line via `_describe(msg)`
  — name, length, `[type ext/std hops]`, ACK/NACK, all named fields, raw hex.
  Raw RX bytes and previously-**swallowed** `DecodeError`s are now logged too.
- **`services/aldb_service.py`** logs the read decisions the raw trace can't show:
  record accepted / dropped-as-misaligned / duplicate-retransmit, dump re-kick on
  silence, and the final `sane=` verdict.

## Decisions
- **loguru, not stdlib** — explicit user requirement; its aligned colorized output
  is legible for a protocol trace where stdlib's flat format is not. New runtime
  dependency (added to `pyproject.toml` + `uv.lock`).
- **`opt(lazy=True)` on the per-message lines** — the trace runs on every message
  even at INFO; lazy defers `_describe`/`hex` cost to DEBUG-enabled only. Loop
  variables are bound via default args (`lambda mm=msg: ...`) to avoid B023.
- **Single choke point, not scattered logs** — one TX + one RX line covers all
  traffic; per-feature logging (ALDB) is added only where decode hides intent.

## Not covered / ceilings
- Not under the 100% coverage gate (gate is `protocol/` + `devices/` only); the
  intercept bridge carries `# pragma: no cover`.
- asyncio's own DEBUG chatter (e.g. "Using selector") now routes through loguru
  too — expected at DEBUG; raise that logger if it bothers.

## Verify
1. `pytest` green (194), 100% gate held; `ruff check` clean.
2. Sim smoke run at DEBUG shows TX/RX decode + ALDB `+record`/`sane=True`
   (confirmed).
3. `docker compose up --build` with `log_level: DEBUG` streams the trace to
   `docker compose logs -f`.
