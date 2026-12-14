# Interactive ALDB slot editor — design (see aldb_editor_todo.md)

## Goal
Turn the diagnostic dialog into an interactive raw-ALDB editor so the user can
rearrange records by drag-and-drop and write the result back safely (used for
compaction — packing active records up and moving the STOP record up).

## User-facing behaviour (from the spec)
1. Clicking **Diagnose** no longer always reads. If we already have full local data
   (a cached, sane raw ALDB), open the dialog immediately from cache. **Run again**
   (existing button) performs an actual read.
2. Each row has a **drag handle**; the user **swaps** two records by dragging one row
   onto another (offsets are fixed slots; the record *content* moves between them).
3. A row whose content differs from the device's current content is **highlighted**
   (coloured text) = pending change.
4. A **Write** button applies the changes to the device **safely**.

## Safety model for the write (the whole point)
The record whose loss breaks everything is the **hub/modem link** — lose it and the
device becomes unreachable, so you can't even finish or retry. Rules:
- **Write hub-record destinations FIRST**, confirming each ACK, before any offset that
  currently holds a hub record is overwritten. Because ALDB duplicates are harmless,
  the hub link is present in ≥1 slot at every instant.
- **Write the STOP record LAST** (it truncates the DB — everything below it goes dead),
  so no kept record is cut off before it has been relocated above the stop.
- Order: (1) offsets whose NEW content is a hub link → (2) other changed offsets →
  (3) the offset whose NEW content is the STOP record.
- Poke = `make_set_record_msg`; verify ACK per record; run under `_fast_poll`.
- **Backup first**; **refuse** to write if the current cached read isn't sane (never
  edit from a partial read); honour safe mode (`read_only`).

## Data model
Row = one physical slot: `{offset, type (control byte), in_use, controller,
high_water, group, addr, data[3]}`. A **swap** exchanges everything except `offset`.
`in_use/controller/high_water` are derived from `type`; we carry the raw `type` so a
swap round-trips exactly. Hub row = `addr == modem_address`.

## Backend
- Add `type` (raw control byte) to diagnostic/row dicts.
- `manager.aldb_rows(name)` → rows built from `raw_dbs[name]` (cache, NO read) +
  `{complete, stop_offset, count}`. `GET /devices/{name}/aldb/rows`.
- `manager.write_aldb_slots(name, slots)` — `slots` = changed offsets only, each
  `{offset, addr, group, type, data}`. Applies with the safe ordering above; backup;
  sane-read gate; `_guard_writable`; `_fast_poll`; verify each ACK; returns
  `{written, expected, failed[]}`. Updates `raw_dbs` for successful pokes.
  `POST /devices/{name}/aldb/slots`.
- Schema `AldbSlotWrite { slots: [AldbSlot] }`, `AldbSlot { offset, addr, group,
  type, data }`.

## Frontend (LinkGraphPage diagnostic dialog)
- `diagnose()` → try `store.aldbRows(name)` first; if it returns rows, show them
  (source badge "cache"); else fall back to the read (`store.diagnose`). "Run again"
  always reads.
- Editable table: drag handle per row (native HTML5 draggable); `onRowDrop(i,j)`
  swaps `editRows[i]`/`editRows[j]` content; keep `origRows` for the diff.
- `changed(row)` = content ≠ original at that offset → coloured row (teal add-ish /
  amber move). Pending count in the header.
- **Write** button (disabled unless editsEnabled + changes): posts changed slots,
  warns on partial, then re-reads to confirm.

## Files
- backend: `services/aldb_service.py` (row `type`), `services/manager.py`
  (`aldb_rows`, `write_aldb_slots`), `api/routes.py`, `api/schemas.py`.
- frontend: `api.js`, `stores/insteon.js`, `pages/LinkGraphPage.vue`.

## Verify
1. Diagnose opens instantly from cache when data is present; Run again reads.
2. Drag-swap two rows → both highlight; header shows 2 pending.
3. Write with a hub row moved: hub destination poked first, stop last (assert order
   in a sim test); device keeps a hub link throughout.
4. Refuses to write from a non-sane read / in safe mode.
5. pytest + build green.
