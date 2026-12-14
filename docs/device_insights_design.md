# Device insights — design (see device_insights_todo.md for progress)

## Milestone
**v0.3.0 — device insights.** Built on `v0.2.0`, on branch
`feat/v0.3.0-device-insights`. The repo has no remote, so the milestone lives here and in
`device_insights_todo.md`. Versions are bumped and `v0.3.0` is tagged only after the
user has reviewed the work.

## Goal
The user asked for:
1. **A table view of the links of each device.**
2. **Better device cards**, with a view reachable from each card that gives "more
   insights on the links configured for each device".

The graph (v0.2.0) shows *topology*. The table answers the questions the graph can't
answer at a glance: what exactly is configured, at which level and ramp, and **whether
each link actually works**.

## The key insight: one-sided links
An Insteon link only works if **both** devices hold a record for it:
- the controller holds a *controller* record (address of B, group g);
- the responder holds a *responder* record (address of A, group g).

A record whose partner is missing is a "half link". Examples:
- a stale entry left behind after a device was reset or replaced;
- a button that silently controls nothing.

Cross-checking the live working copies on 2026-12-13 found **31 of 78 records
one-sided**. For example, Master Bedroom has controller records for Kitchen Sink, Dining
Table and China Cabinet, but none of those devices holds the matching responder record.
Surfacing this is the most valuable thing the table can do.

**Matching rule.** A record on A (other address B, group g, controller c) is
*reciprocated* when B's working copy has a record with address A, the same group g, and
the opposite role (!c).
- If B is not a configured device, or its working copy hasn't been loaded, the status
  is **unknown**, not "missing". We never call something broken without having seen
  both ends.
- The check runs on the **working copy**, so pending (unsynced) edits count. An edit
  made from the graph adds both ends, so it shows as reciprocated before it is synced.
- **Removed records are `n/a`.** A record that will be deleted on the next sync isn't
  checked for its other end, and doesn't count as one-sided: whether its partner exists
  doesn't matter for a link that's going away. The first unit run caught a removed
  ghost being reported as one-sided.
- **Hub caveat.** The modem's own link database follows the same controller/responder
  rule, so hub links are checked the same way. The table states the rule in a tooltip
  rather than special-casing the hub.

## Decisions

### Where the table lives: a device details page
- New route **`/devices/:name`** (name `device`), reachable from:
  - a **Details** button on every card;
  - the device name on each table row (jump to the partner's page);
  - a **Details** button in the link graph's properties pane for the selected device.
  It also links back to the graph (`Open in graph`).
- **Rejected:**
  - *A dialog on the cards page.* A table with filters and a partner column needs width.
    A route can be bookmarked, and the back button works.
  - *A table tab inside the graph page.* That page already has three panes, and the
    cards are where the user asked for the entry point.

### Page content
1. **Header:** icon (product-specific, shared with the graph), name, address, product,
   description. Badges: pending changes, incomplete read, no hub link, number of
   one-sided links.
2. **Summary tiles:** total links · controls (distinct devices) · controlled by
   (distinct devices) · one-sided · pending. Clicking a tile filters the table.
3. **Links table** (`q-table`, sortable), one row per record, including removed ghosts.
   Columns:
   - **Direction:** "controls" or "controlled by", with the graph's colours.
   - **Other device:** name, linking to its own details page; the raw address when
     it's not a configured device.
   - **This device's button:** keypad button name for this end. For a controller
     record that's the button for the group; for a responder record, the button in
     data3. Blank for non-keypads.
   - **Group / scene:** `g<n>`, plus the scene name when the hub is the controller and
     a scene uses that group.
   - **On-level and Ramp:** what the responder does. For a responder record, from its
     own data. For a controller record, from the **partner's** responder record (the
     level lives on the responder), shown in grey with "on <device>". Blank when there
     is no partner.
   - **Both ends:** ✓ reciprocated / ⚠ one-sided / ? unknown, with a tooltip explaining
     which record is missing and on which device.
   - **Status:** synced / new / edited / removed (from the v0.2.0 `status` field).
4. **Filters:** text search (device, group, scene); direction toggle; "one-sided only";
   "pending only" (set from the pending tile); "hide hub links".
5. **Partners strip:** one chip per linked device with its link count and a warning
   colour when any of its links are one-sided. Clicking a chip filters the table to
   that device.
6. **Export CSV** of the visible rows, generated client-side.

*(Superseded by phase 4 below: the table now edits records.)* The table is **read-only**. Editing stays in the graph, which has the edit UX, the safe
mode and the record picker. Duplicating edit logic in a second place would double the
surface to keep correct. Each row has an **Open in graph** action.

### Device cards
- **Insights strip** on every card: `controls N`, `controlled by N` (distinct devices),
  a warning chip for one-sided links, a pending-changes chip, a "no hub link" chip, and
  an "incomplete read" chip.
- **Actions:** `Details` (new, primary), `Graph` (the existing "Links" button, renamed),
  delete.
- **Product icon** (the same `deviceIcon` as the graph) instead of the model-only icon.
- **Page toolbar:** a search box (name, address, product) and an **"Needs attention"**
  toggle. That toggle shows only devices with one-sided links, pending changes, an
  incomplete read, or no hub link.
- The cards page loads every device's offline working copy on mount
  (`store.loadAllAldb()`, one `GET` each, no hardware traffic), as the graph already does.
  **Load order matters.** On a fresh load of `/devices`, the page mounts before
  `App.vue` has fetched the device list, so `loadAllAldb()` would iterate an empty
  list and every card would show zeros. The page awaits `loadDevices()` first, as the
  graph and details pages do. Acceptance test D6 caught this.

### Shared logic: `src/lib/links.js`
Pure, framework-free and unit-tested, used by both pages:
- `linkRows(name, ctx)` returns the table rows for a device, with partner lookup,
  reciprocity, button/scene, level/ramp and status. `ctx` holds devices, working
  copies and scenes.
- `deviceSummary(name, ctx)` returns the counts for cards, tiles and attention flags.
- `filterRows(rows, filters)` applies search, direction, one-sided only and hide hub.
- `rowsToCsv(rows)` builds the CSV export.

No backend change is needed: v0.2.0 already exposes `status` and `removed` per device.

## Phase 4 — record-level editing on the details page
The user asked for controls to **add, modify and delete link entries from the details
page**, managing links "at a lower level" than the graph. This supersedes the
"table is read-only" decision above.

### What "lower level" means here
The graph edits *links*: it always writes a controller/responder pair with fixed
defaults, and only lets you change a responder's level and ramp. The details page edits
**individual records**:
- either role (controller or responder);
- any address, including devices that aren't configured;
- any group from 0 to 255;
- **all three data bytes**, as raw values with friendly helpers alongside.
Keeping or fixing the other end is an explicit, visible option, never implicit.

### Still offline-first, still safe
- Every edit changes the **working copy** only, exactly like the graph. It appears in
  the table as new / edited / removed, and is applied to hardware by **Sync this
  device** (added to the details page). Sync stays behind the existing safe mode
  (Edits toggle). **Revert this device** discards the edits.
- The raw ALDB slot editor (the graph's Diagnose dialog) remains the place for
  offset-level surgery. It writes straight to hardware, so it isn't duplicated here.

### Backend: `PUT /api/aldb/record`
The existing API can't express a single record with arbitrary data or a key change:
`/aldb/link` adds a pair with defaults, and `/aldb/level` changes responder data only.
New endpoint, body `RecordUpsert`:
- `device`, `address`, `group` (0–255), `is_controller`, `data` (exactly three bytes,
  0–255).
- `original` (optional `{address, group, is_controller}`): the record's current key
  when editing, so that address, group or role can change.

Rules (`manager.edit_upsert_record`):
- An unknown device returns **404**.
- A malformed address, `00.00.00`, or out-of-range values return **422** (pydantic and
  `InsteonAddress` validation).
- Moving a record onto a key that **another** record already has returns **409**
  instead of silently merging the two.
- With no `original`, an existing key is updated in place (upsert). That is how
  restoring a removed ghost works: re-adding its baseline data makes its status clean
  again.

The working copy stores *logical* links keyed by (address, group, role). A key change is
therefore remove + add, and the existing diff-driven Sync writes it as a delete plus an
add.

### Partner (other-end) handling: client-side, explicit
Partner operations are separate calls made by the page, each one offline and
revertable:
- **Add:** "Also add the matching record on <other>" (on by default when the other
  device is configured). The partner gets default data: responder `[255, 28, 1]`,
  controller `[0, 0, group]`, the same defaults the graph uses.
- **Edit:** when the key changes and a partner exists, "Also move the matching record
  on <other>" (on by default). The partner keeps its data and moves to the new key.
- **Delete:** "Also delete the matching record on <other>" (on by default when a
  partner exists).
- **Fix other end** (one-sided rows only): opens the same dialog to *add* the missing
  record on the other device, prefilled with the right address, group and role.
- **Restore** (removed rows): re-adds the record with its baseline data.

**Why client-side.** Keeping each operation a plain record call keeps the API small,
and every step shows up in the diff and can be reverted. The pair isn't atomic: if the
second call fails, the first edit stays in the working copy, the error is shown, and
Revert undoes it. This was judged acceptable because nothing reaches hardware until
Sync.

### Record dialog (`RecordDialog.vue`)
- **Device** (fixed, shown in the title) and **Role** (Controller / Responder, with a
  one-line explanation).
- **Other device:** a pick-list of configured devices, or a raw address typed in
  (validated `XX.XX.XX`).
- **Group** 0–255, with the keypad-button and scene name shown when known.
- **Data bytes** (`data1 data2 data3`) as raw 0–255 inputs, always visible, plus
  friendly helpers bound to the same values:
  - for a responder: on-level % (data1), ramp (data2) and button (data3: Load/A–D on
    keypads);
  - for a controller: data3 as button or group. data1/data2 are device-specific, so
    they stay raw only.
- The partner option checkbox, worded for add, edit or fix.
- Validation blocks Save on a bad address or out-of-range bytes. Server errors such as
  409 are shown inline.

### Duplicate records (found while testing phase 4)
- **The data.** Kitchen Sink's real link database holds **two responder records for
  the hub on group 0**, with different data (`[0,28,0]` and `[0,27,0]`).
- **The bug (v0.2.0 backend).** `worktree.annotate` indexed the baseline by key, so the
  second record overwrote the first. The first then compared against the wrong data
  and showed as **"edited"** even though the pending count was 0. The graph showed it
  as unsynced too.
- **The fix.** `annotate` matches on key *and* data and consumes baseline entries.
  `diff` (what Sync writes) already handled this correctly, since its count was right.
- **Duplicates are surfaced.** `linkRows` flags `duplicate` when the same (address,
  group, role) appears more than once, and the table shows a **duplicate** badge with
  advice to delete the extra one. `deviceSummary.duplicates` counts them. They don't
  raise "needs attention": they waste a slot but don't break anything.
- **Limitation.** The working copy is keyed by (address, group, role). A record-level
  edit or delete on a duplicated key therefore affects the first matching record or
  all matching records respectively. Exact per-slot surgery remains in the graph's
  Diagnose (raw ALDB) dialog.

### Acceptance (phase 4) — against the real backend
These tests run against **the real FastAPI backend in simulated-hub mode** in a separate
Playwright project. The backend uses a temp config and data dir generated from
`e2e/fixtures/house.json` (working copy = baseline = fixture), on port 8765. A second
`vite preview` on port 4174 proxies to it. The vite proxy target is read from
`INSTEON_API`, defaulting to `:8000`.
- It **never touches the live container or the hub**.
- The suite runs **serially**, because it shares one backend.
- Each test starts with `POST /api/aldb/revert`, so tests don't leak state into each
  other.

The acceptance tests are:
- **E1 Add with partner:** adding a responder record on Kitchen Sink controlled by
  Kitchen Keypad group 5 shows a `new` row on both devices, and both ends are ✓.
- **E2 Modify data:** changing a responder's on-level via the helper updates data1. The
  row reads `edited` and shows the new %.
- **E3 Move key:** changing a record's group shows the old key as `removed` and the new
  one as `new`. The partner moves too.
- **E4 Delete + restore:** deleting with "also delete matching" leaves `removed` ghosts
  on both devices. Restore clears the ghost on this device.
- **E5 Fix other end:** a one-sided row's Fix action adds the missing record on the
  other device, and the row turns ✓.
- **E6 Conflict and validation:** moving onto an existing key shows the 409 message
  inline, and a bad address blocks Save.
- **E7 Revert:** Revert this device clears all its pending rows.
- **E8 Duplicates:** Kitchen Sink's two hub group-0 responder records show two
  **duplicate** badges and no `edited` rows. This is a regression test for the
  `annotate` bug, and only the real backend can show it.
- Backend unit tests cover the endpoint rules (add, update, move, 409, 422 and 404) and
  `annotate` with duplicate keys.

## Files touched
- `frontend/src/lib/links.js` (new), `frontend/test/links.test.js` (new)
- `frontend/src/pages/DeviceDetailPage.vue` (new), `frontend/src/router/index.js`
- `frontend/src/pages/DevicesPage.vue` (insights strip, toolbar, actions, icons)
- `frontend/src/pages/LinkGraphPage.vue` (Details button in the properties pane)
- `frontend/e2e/devices.spec.js` (new acceptance tests);
  `frontend/e2e/mock.js` (`/devices/:name/status` stub if needed)

## Acceptance testing
Same harness as v0.2.0: Playwright on the built SPA, API mocked from
`e2e/fixtures/house.json`. Expectations are computed in the test from the fixture with
an *independent* implementation of the matching rule, not by importing `links.js`.
- **D1 Table rows:** Master Bedroom's table has one row per working-copy record (plus
  removed ghosts). Direction, other device and group match the fixture.
- **D2 Reciprocity:** every row's Both-ends cell matches the independent check. Master
  Bedroom shows its one-sided rows (⚠), and the "one-sided only" filter leaves exactly
  those.
- **D3 Partner level:** a controller row with a reciprocated partner shows the partner's
  on-level, e.g. Kitchen Keypad → Kitchen Sink.
- **D4 Navigation:**
  - a card's Details button opens `/devices/<name>`;
  - a partner name opens that device's page;
  - "Open in graph" opens `/links?device=<name>`;
  - the graph's properties pane links back.
- **D5 Filters:** search, direction and hide-hub filters change the row count as
  expected. A partner chip filters to that device.
- **D6 Cards:**
  - each card's controls / controlled-by counts and one-sided chip match the fixture;
  - "Needs attention" hides devices with no issues;
  - search by name filters the cards.
- **D7 CSV:** Export downloads a CSV whose data-row count equals the visible rows.

## Deploy
- `npm test && npm run test:e2e` in `frontend/`, backend unchanged, then
  `docker compose up -d --build`.
- Blast radius: frontend only, read-only views. No writes to devices or data.
- Rollback: `git checkout v0.2.0 && docker compose up -d --build`.

## Verification
1. Vitest and Playwright (A1–A16 and D1–D7) green.
2. Live: Master Bedroom's details page lists its one-sided controller records with
   clear explanations.
3. Live: cards show link counts. "Needs attention" narrows the page to the devices with
   issues.
4. Navigation round trip works: card → details → partner → graph → details.
