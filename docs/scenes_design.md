# Scenes — design (see scenes_todo.md for progress)

## Milestone
**v0.4.0 — scenes from the network.** Built on `v0.3.0`, on branch
`feat/v0.4.0-scenes`. The repo is local-only, so the milestone lives here and in
`scenes_todo.md`. Versions are bumped and `v0.4.0` is tagged after the user reviews
the work.

## Goal
Make the Scenes page reflect and manage the scenes that **actually exist in the
devices' link databases**, using the same offline / Sync / Revert workflow as the
rest of the app. Fix the keypad-button bug on the device cards along the way.

## Facts this rests on
- **In Insteon a scene *is* a controller + group.** The controller broadcasts
  "group g on/off". Every device holding a *responder* record (controller address,
  group g) reacts at the level/ramp stored in that record. The controller holds one
  *controller* record per member, which it uses for the reliable "cleanup" follow-ups.
  Therefore:
  - **A member works** when it holds the responder record. If the controller's
    controller record is also missing, it still reacts to the broadcast, but the
    controller can't confirm it ("responds, unconfirmed").
  - **A member doesn't work** when only the controller lists it (the "controller
    only" state).
- **Group numbers are per controller.** Responders key on (controller address, group),
  so keypad B (group 4) and hub group 4 are unrelated. The old Scenes page and its
  hint ("a unique channel across your network") assumed a single global namespace.
  That's not how responders match.
- **Live data on 2026-12-13:** 26 controller+group combinations exist. They include:
  - keypad scenes, e.g. Kitchen Keypad A (g3) → Kitchen Counter + Kitchen Sink, and
    Hall Keypad A (g3) → Bedrooms Hall;
  - hub management links (HUB g0, which 8 devices answer);
  - status reports (most devices' g1 → HUB, so the hub hears local presses);
  - **dead scenes**: Master Bedroom g4/g5/g6 list Kitchen Sink / Dining Table / China
    Cabinet, but none of them holds the responder record. Master Bedroom is a 2477D
    dimmer, which doesn't send groups 4–6, so these are probably leftovers from a
    keypad that used to have this address.
- **The app can only start a scene the hub controls.** `scene_on(group)` makes the
  modem broadcast *its own* group. There is no standard command to "press" a keypad
  button remotely.
- **Bug (device cards since v0.1.0).** A keypad card's A–D On/Off buttons call
  `scene_on(button)`, i.e. *hub group 3–6*. That has nothing to do with the keypad's
  button 3–6, so those buttons trigger an unrelated hub scene, or nothing.
- **The legacy scene list** (`data/scenes.yaml`, `/api/scenes`, "Wire up") is
  app-defined, empty on the live system, and "Wire up" writes straight to hardware,
  bypassing offline edits.

## Decisions

### Derive scenes from the working copies
New pure module `src/lib/scenes.js` (unit-tested). `deriveScenes(ctx)` builds one scene
per (controller, group) that appears in any working copy, whether as a controller
record on the controller or as a responder record on a member.
- **Members** are the union of both sides. Each member has a **state**:
  - `ok`: both records exist;
  - `unconfirmed`: responder only;
  - `broken`: controller only;
  - `unknown`: the member isn't configured or not loaded.
  Plus its level %, ramp, button (data3 on keypads), and pending status.
- **Health:**
  - `working`: every member is ok;
  - `partial`: some members are not ok;
  - `dead`: no member holds a responder record.
- **Kind:**
  - `hub-mgmt`: HUB group 0;
  - `status`: the only responder is the hub, i.e. a device reporting to the hub;
  - `scene`: everything else.
  System kinds are hidden by default behind a **Show system links** switch.
- **Trigger label:**
  - a keypad controller shows its button name (Load, A–D);
  - the hub shows "Hub group g";
  - anything else shows "<device> · g".
- **Removed (pending-delete) records** don't count as members. A scene whose members
  all have pending deletes shows as "being deleted".

### Names
- Stored server-side, keyed by **controller address + group** (`"3C.46.A3|4"`), so a
  device rename doesn't lose the name.
- New endpoints: `GET /api/scene-names` returns the map, and
  `PUT /api/scene-names/{key}` with `{name}` sets it (an empty name deletes it).
  They're persisted in `data/scene_names.yaml`. Keys are validated as
  `XX.XX.XX|0-255`.
- Names replace the old hub-group-only `scenesByGroup` lookup everywhere: graph labels,
  link table, record dialog hint. Those helpers now take `sceneNames` keyed by
  controller address and group, so keypad scenes get names too.
- The legacy `/api/scenes` endpoints and `scenes.yaml` are left in place (no breaking
  change) but no longer used by the UI. "Wire up" is removed from the UI because it
  bypassed offline edits.

### Editing: planned record operations on the working copy
- Pure planners in `scenes.js` return a list of operations: `{op: 'upsert' | 'delete',
  device, address, group, is_controller, data, original?}`. The page runs them in order
  with the v0.3.0 record endpoints (`PUT` / `DELETE /api/aldb/record`). Everything stays
  offline, shows as unsynced, and can be reverted.
- **`planSceneEdit(original, edited)`**, used by the scene editor:
  - **add member:** a controller record on the controller (`[0, 0, g]`, the app-wide
    default) plus a responder record on the member (`[level, ramp, button]`);
  - **remove member:** delete both records;
  - **change level / ramp / button:** upsert the member's responder record;
  - **move to another group** (another keypad button, or another hub group): move every
    record of the scene. Controller records move on the controller and responder
    records on each member, each as an `original`-key upsert.
- **`planDeleteScene(scene)`** deletes every record of the scene on all sides. This is
  the clean-up for dead scenes such as Master Bedroom's.
- **`planFixMember(scene, member)`** adds whichever record is missing.
- **`planMirror(scene, hubGroup)`** handles **"Make runnable from the app"** for a
  scene the hub doesn't control: it creates a hub scene on a free hub group with the
  same members and levels. The keypad scene itself is untouched.
- **`freeHubGroup(scenes)`** returns the lowest hub group ≥ 1 that the hub doesn't
  use as a controller.
- **New scene** dialog:
  - controller: a keypad button, or "the hub" with a free group pre-filled;
  - members with level / ramp / button;
  - a name.
  It is planned exactly like an edit from an empty scene.
- **Sync.** The page shows the number of unsynced changes and a **Sync all** button
  (the existing write-all, behind the existing safe mode), plus **Revert all**.
  Scene edits usually touch several devices, so per-device Sync isn't enough here.

### Running scenes
- **Hub scenes:** On / Off call `scene_on` / `scene_off` with the hub group.
- **Other scenes:** if a **hub mirror** exists (a hub scene with exactly the same set
  of working members), On / Off run the mirror, and the card says so. Otherwise
  On / Off are disabled, with a "Make runnable from the app" action.
- **Pending warning.** If the scene has unsynced changes, Run is still allowed, but a
  note says the devices still have the old configuration.

### Device cards: keypad button fix
- **A–D:** Each row shows the button's scene (name, member count, health) linked to
  the Scenes page. On / Off run the scene's hub mirror when one exists. Otherwise they
  are disabled, with a tooltip explaining that the app can only start scenes the hub
  controls.
- **Load** keeps switching the keypad's own load (device on/off), which was already
  correct.

## Phase 6 — hub link sanity check (user review of phases 1–5, 2026-12-13)
The user agreed that the **hub should not drag down scene health or the device-to-device
"one-sided" count**, and asked for hub link sanity checking. They also asked for **"an
automated button that adds the hub to everything"**, since the hub needs to know about
every device.

### What "the hub knows a device" means
Two independent relationships. Each needs a record on **both** ends.
1. **The hub hears the device** (status reporting). For every group the device sends:
   - the device holds a **controller** record (hub address, group g);
   - the hub holds a **responder** record (device address, group g).

   A dimmer or switch sends group 1. A 6-button keypad sends groups 1 (Load) and 3–6
   (A–D). Without this, the hub misses local button presses.
2. **The hub controls the device** on group 0, which is what the hub's own linking
   creates:
   - the hub holds a **controller** record (device, 0);
   - the device holds a **responder** record (hub, 0).

   Direct on/off commands from the app don't depend on links. Group 0 matters for the
   hub's group broadcasts and for keeping the hub's link database consistent.

The hub does **not** need to be a member of every keypad-to-device scene. Hearing the
keypad's button groups is enough. So "add the hub to everything" means: complete both
relationships for every device, and nothing more.

### States (per device)
- **Hearing, per group g:**
  - `ok`: both records;
  - `deaf`: only the device's controller record; **the hub can't hear it**;
  - `unconfirmed`: only the hub's responder record; the hub hears broadcasts, but the
    device doesn't list it;
  - `missing`: neither.
- **Control (group 0):** `ok` / `no-device-record` / `no-hub-record` / `missing`.
- **`unknown`** when the device's or the hub's working copy isn't loaded. Devices with
  no loaded link database are skipped, never "fixed" blind.

### Default data for added records (copied from the live network, 2026-12-13)
| Record | Data | Evidence |
|---|---|---|
| Hub responder for a device's group g | `[0, 0, 0]` | 7 of 9 hub responder records |
| Device controller → hub, group g | `[0, 0, g]` | the most common device status record is `[0, 0, 1]` |
| Hub controller for a device, group 0 | `[0, 0, 0]` | Informational on a PLM (the hub stores the device's category, subcategory and firmware there); we don't have them client-side, and zeros are harmless |
| Device responder for hub group 0 | `[0, 28, 0]` | 8 of 12 device records for hub group 0 |

### Changes
- **`src/lib/hub.js`** (pure, unit-tested):
  - `hubCheck(ctx)` returns the per-device hearing and control states plus an issue
    count;
  - `planHubFix(name, ctx)` returns the record operations that complete both
    relationships for one device;
  - `planHubFixAll(ctx, skip)` does the same for all devices.
- **Hub Check page** (`/hub`, in the navigation): a table with one row per device. It
  shows "Hub hears" chips (Load, A–D or g1, each ✓ / ✗ with a tooltip), "Hub controls"
  status, issues, and a per-device **Fix**. The **Link everything to the hub** button
  opens a confirmation dialog listing the devices with issues, all checked, so you can
  untick ones you can't reach right now, such as China Cabinet. It then runs the
  operations offline. The usual unsynced banner offers Sync all / Revert all.
  Unreachable devices simply fail at Sync and can be retried later.
- **Scenes:**
  - scene health ignores hub members;
  - a hub member that can't hear (`broken`) adds a **hub can't hear** chip to the card;
  - its row and wrench stay.
- **Device summary:**
  - `oneSided` counts **device-to-device** links only;
  - new `hubIssues` counts deaf or missing hearing groups plus control problems;
  - **"Needs attention" includes hub issues** (the user wants hub sanity surfaced).
  The card shows a **hub: N issue(s)** chip that links to `/hub`. The
  details page's One-sided tile also excludes hub links (it sets "one-sided only" +
  "hide hub links"). The table itself still marks one-sided hub rows. The header shows
  the hub chip.

### China Cabinet: why it can't be re-linked remotely (found 2026-12-13)
- **Status works.** A status request (`0x19`) to China Cabinet gets a normal reply,
  so it is in range.
- **Link-database access doesn't.** A link-database read (`0x2F`) gets a **direct NAK
  with reason `0xFF`**: flags `A5`, cmd2 `FF`, "sender not in my link database". That is
  i2CS behaviour. Once the hub is missing from the device's own link database, the
  device refuses every link-database read and write from the hub.
- **Consequences:**
  - The user's writes to it failed.
  - Its earlier "0 records, complete" copy was wrong.
  - It can only be re-linked by putting it in linking mode with its **set button**,
    once. Remote "enter linking mode" (`0x09`) is also refused by i2CS devices that
    aren't linked.
- **Re-read with the user's authorization.** The live data was backed up first
  (`backups/insteon-ui-data-before-chinacabinet-reread-*.tar.gz`). The device's copy now
  reads `complete: false`, 0 records.
- **Bug (since v0.1.0): `read_status` was in memory only.** After a container restart
  every device defaulted to "complete". A refused read therefore came back looking like
  a complete, empty link database. That is how China Cabinet's misleading copy appeared
  in the first place. It is now persisted in `data/aldb_read_status.yaml` with the
  working copy, and verified across a live restart (backend test
  `test_read_status.py`).
- **Remote linking (`0x09` "enter linking mode") worked, against expectation.** Run on
  2026-12-13 at the user's request, with safe mode turned off only for that call and
  restored immediately:
  1. The hub entered linking mode (`0x64`, controller, group 1; ACK).
  2. Extended `0x09` was sent to China Cabinet, which **ACKed** (flags `2F`). The
     prediction that it would refuse like the `0x2F` read was wrong.
  3. It broadcast as if its set button had been pressed. The hub reported **ALL-Linking
     Completed** (`0x53`, category 01, subcategory 0E, firmware 43).
  4. China Cabinet's link database then read normally: responder for HUB g1, and
     responder for Kitchen Keypad g6 (button D), which confirms the user's report that
     button D still worked. The hub's re-read shows the new controller record
     `[1, 14, 67]`. This is the device's category/subcategory/firmware, as expected for
     PLM controller records.

  So `0x09` was accepted even though the device NAKs link-database reads from an
  unknown sender. Implemented as `POST /api/devices/{name}/remote-link`
  (`manager.remote_link`, safe-mode guarded, always leaves the hub out of linking mode),
  and as a **Link remotely** button on Hub check rows whose read was refused. The button
  re-reads the device and the hub on success, or explains the NAK reason otherwise.
  Covered by backend tests and acceptance test **H5**.
- **Rule.** `hubCheck` treats an **incomplete read as unknown**: it isn't judged and
  isn't included in fixes, since those writes would only be refused at Sync. The page
  explains "read refused / incomplete" and how to recover.

### Acceptance (phase 6)
- **H1 Hub check states:** each device's hearing and control states on `/hub` match
  an independent computation from the fixture.
- **H2 Separation:**
  - scene health ignores hub members: Kitchen Keypad A is "working" if its device
    members are;
  - card one-sided counts exclude hub links;
  - the hub-issue chip count matches H1.
- **H3 Link everything (sim backend):** the button with all devices checked yields
  the expected operation count. Afterwards every loaded device reads ok on `/hub`
  (working copy), and Revert all restores the issues.
- **H4 Fix one device + skip (sim backend):**
  - per-device Fix completes exactly that device;
  - unticking a device in the fix-all dialog leaves it untouched.
- D2, D6 and D7 are updated to the device-to-device one-sided rule.

## Phase 7 — button LEDs in scenes (user request, 2026-12-14)
The user wants to control **keypad button illumination from scenes**. The app couldn't
do that meaningfully.

### The fact this rests on
A keypad member of a scene holds a responder record whose **data3 selects which of its
buttons reacts**:
- **data3 = 1 (Load):** the keypad switches its own load. The level/ramp in data1/data2
  apply, and the Load LED follows.
- **data3 = 3–6 (A–D):** only that **button's LED** reacts. Nothing is switched.
  data1 > 0 lights the LED when the scene turns on; data1 = 0 turns it off. Ramp is
  irrelevant.

The live network already uses this: Hall Keypad responds to HUB group 1 with
`[0, 27, 4]`, which turns its **B** LED off when hub group 1 turns on.

### Gaps before this phase
- Scene cards showed such a member as "0% · 2 s · B", as if it were a light level.
- The scene editor treated the button as a side setting, kept the level/ramp controls,
  and had no notion of "light this button".
- **"Make runnable" left the triggering button dark.** The hub copy didn't include the
  keypad that owns the scene, so when the app ran it, the keypad's own button LED (or
  load) didn't follow.

### Decisions
- **`scenes.js`** marks keypad members with data3 in 3–6 as **`led`** members. They
  carry `ledButton` (A–D) and `ledOn` (data1 > 0), and have no level/ramp display.
- **Scene card:** an LED member shows "LED B" (or "LED B off" when data1 = 0) with a
  button icon, not a level.
- **Scene dialog:**
  - Each keypad member gets a **Responds with** choice: *Load* (shows level and ramp) or
    *Button A–D LED* (shows an "LED on / LED off when the scene turns on" toggle instead
    of level and ramp). Raw bytes are still set: LED on = data1 255, off = 0; data2 is
    kept; data3 = the button.
  - An **Add button LED** shortcut adds a keypad member straight in LED mode. Only
    keypads are offered.
  - Pre-existing members keep their exact bytes unless changed.
- **Make runnable / mirror:** when the scene's controller is a keypad, the hub copy
  **also includes that keypad as a responder** with data3 = the scene's button.
  Data1 is 255; for Load the controller's own level isn't known, so 255 at the default
  0.5 s ramp. Running the scene from the app then lights the button that normally
  triggers it, keeping it in step.
  - Mirror detection still compares only the *other* responding members, so mirrors
    created before this change are still recognised.
  - The controller keypad's presence in the hub copy is reported as **"button follows"**
    on the card. When it's missing from an existing mirror, a **"Light its button too"**
    action adds it.
- **No separate "set LED" command.** Insteon keypads do have a direct LED-bitmask
  command, but an LED set that way is overwritten by the next scene event. Driving LEDs
  through scene membership is what keeps them correct.
- **LED brightness (backlight level)** is a per-device setting rather than a scene
  property, so it stays out of this phase. It's offered as a follow-up.

### Responder identity includes the button (found by S13, 2026-12-14)
- **The data.** Hall Keypad holds **two** responder records for HUB group 1:
  `[0, 27, 4]` (button B's LED) and `[255, 28, 1]` (its Load). On multi-button keypads
  this is normal: one responder record per button that should react to the same
  controller + group. **data3 is part of a responder record's identity.**
- **Since v0.1 the whole stack keyed records by (address, group, role) only:**
  - **Working copy** (`LogicalLink.key`), diff and annotate collapsed the two records.
    v0.3's "duplicate" badge called them duplicates, which is wrong.
  - **Record API** (`DELETE /aldb/record`, `PUT /aldb/record`): a delete removed both,
    and an upsert overwrote the other button.
  - **Device write planners** (`devices/links.py`, ported from insteon-terminal):
    - `plan_add_link` saw "already linked" and wrote nothing, so the change stayed
      pending forever;
    - `plan_modify_onlevel` and `plan_remove_link` hit the first record with that
      address and group, possibly the wrong button.
  - **Frontend:** scene members were keyed by address, so a keypad could appear only
    once per scene, and the B LED vanished behind the Load record.
- **Fix:** a responder record's identity is **(address, group, responder, data3)**. A
  controller record's identity is unchanged: one per (address, group); its data3 is
  informational.
  - `LogicalLink.key()` adds data3 for responders. A data3 change is therefore a move
    (remove + add), which the diff already writes correctly.
  - `plan_add_link` / `plan_remove_link` / `plan_modify_onlevel` match data3 for
    responders. `plan_remove_link` takes an optional `button`.
  - The record API's `RecordRemove` and `RecordKey` (`original`) gain an optional
    **`button`**. If it's absent, a responder delete still removes every button, which
    is the old behaviour for old clients.
  - Frontend: deletes and moves send `button` for responders. A record's duplicate key
    includes data3 for responders. Scene members are one entry per responder record (a
    keypad can be a member with its Load **and** one or more LEDs), with the controller
    record shared per address. The scene editor allows the same keypad on several rows
    with different "Responds with" and rejects two rows with the same keypad + button.
  - True duplicates (same address, group, role **and** data3, e.g. Kitchen Sink's two
    hub group-0 records, both data3 0) are still flagged and handled by annotate's
    key+data matching.

### Acceptance (phase 7)
- **S13 (mocked):** Hall Keypad shows **twice** in HUB group 1: as Load, and as
  "LED B off" (not as a level). LED members show no level or ramp. Hall Keypad's two
  records are not flagged as duplicates in its link table.
- **S14 (sim backend):** in the scene dialog, add a button LED (Hall Keypad · C) to
  Kitchen Keypad A and save. Hall Keypad then holds a responder record for Kitchen
  Keypad group 3 with data `[255, 28, 5]`, and the card shows "LED C".
- **S15 (sim backend):** Make runnable on Kitchen Keypad A creates the hub copy
  including Kitchen Keypad itself, a responder with data3 = 3, and the card shows
  "button follows".
- Unit tests cover `led` derivation, the mirror including the controller keypad, the
  dialog's LED byte mapping (via the planner), and "light its button too".

## Files touched
- `backend/insteon_ui/services/manager.py`, `api/routes.py`, `api/schemas.py`:
  scene-names endpoints. `tests/api/test_scene_names.py` (new).
- `frontend/src/lib/scenes.js` (new), `frontend/test/scenes.test.js` (new)
- `frontend/src/pages/ScenesPage.vue` (rewrite), `frontend/src/components/SceneDialog.vue` (new)
- `frontend/src/pages/DevicesPage.vue` (keypad buttons)
- `frontend/src/lib/graph.js`, `lib/links.js`, `components/RecordDialog.vue`,
  `pages/LinkGraphPage.vue`, `pages/DeviceDetailPage.vue`: `sceneNames` instead of
  `scenesByGroup`
- `frontend/src/api.js`, `stores/insteon.js`: scene names, `sceneOn` / `sceneOff`
- `frontend/e2e/scenes.spec.js` (mocked), `e2e/scenes-edit.spec.js` (sim backend),
  `e2e/mock.js` (scene-names route)

## Acceptance testing
Expectations are computed independently from the fixture inside the tests, as before.
**Mocked UI tests (chromium project):**
- **S1 Discovery:** the Scenes page shows one card per user scene, with system links
  hidden. The count matches an independent derivation from the fixture. "Show system
  links" reveals the rest.
- **S2 Health and members:**
  - Kitchen Keypad A shows its members with level % and state;
  - Master Bedroom g4 shows as **dead**;
  - a scene with a controller-only member shows as **partial**.
- **S3 Names everywhere:** a scene name from `/api/scene-names` appears on its card, as
  the graph's edge label, and in the link table's scene column.
- **S4 Keypad card buttons:** A–D no longer call `scenes/on` with the button number.
  A button without a hub mirror is disabled, and one with a mirror runs the mirror's
  hub group (asserted on the request body).

**Real-backend tests (sim-backend projects, serial, revert before each):**
The record-editing and scene-editing specs share the one sim backend. Playwright runs
the *files* of a project in parallel workers, and a full run showed one spec's revert
wiping another's edits (S6 failed only in the full run). The scene specs therefore live
in a second project, `sim-backend-scenes`, that **depends on** `sim-backend`, so the
two files run one after the other.
- **S5 Rename:** renaming a scene persists across a reload.
- **S6 Add member:** adding a member creates both records (unsynced) and the member
  shows as ok.
- **S7 Remove member / change level:** removing deletes both records, and a level
  change edits the responder record.
- **S8 Move button:** moving Kitchen Keypad C to D moves every record (old ones
  removed, new ones added), and the scene shows under D.
- **S9 Delete dead scene:** deleting Master Bedroom g4 removes its controller records,
  and the scene disappears.
- **S10 Make runnable:** a keypad scene gets a hub mirror on a free hub group with the
  same members. Its On button then becomes enabled.
- **S11 New scene:** creating a hub scene with two members produces the expected
  records, and Revert all removes it.
- Backend tests cover the scene-names endpoints (set, get, delete, validation).

## Deploy
- Test commands:
  - backend: `pytest` and `ruff`;
  - frontend: `npm test` and `npm run test:e2e`, which runs both projects.
  Then `docker compose up -d --build`.
- **Blast radius:** a new backend data file (`data/scene_names.yaml`). Scene edits are
  offline until Sync, and Sync stays behind safe mode. The device-card buttons change
  behaviour: they no longer fire unrelated hub groups.
- **Rollback:** `git checkout v0.3.0 && docker compose up -d --build`.
  `scene_names.yaml` is simply ignored by older versions.

## Verification
1. All suites green: backend, Vitest, Playwright A1–A16, D1–D7, E1–E8, S1–S11.
2. Live: the Scenes page lists the keypad scenes, and Master Bedroom g4–g6 show as dead.
3. Live: naming a scene shows the name in the graph and the link table.
4. Live: keypad card A–D buttons are disabled with an explanation, since the hub has
   no mirrors yet.

## Editing rule: untouched members plan nothing (2026-12-15)

The scene editor used to treat its member list as the complete desired state.
So saving an *unchanged* scene silently "completed" every broken or unconfirmed
member, adding the missing record with default data. On the real-house fixture
that hit 14 scenes, several of them hub records written with scene defaults
`[255, 28, 1]`: the same kind of unrequested hub change investigated on
2026-12-14. Now each row of the original that the user didn't touch is passed as
`keep: true`. It stays in the scene (nothing is deleted), but no record is
planned for it, except to carry its existing records along when the scene moves
to another group. Repairs remain explicit: the card's 🔧 buttons and Hub check.
Tests: Vitest "editing without changes plans nothing", Playwright L4.
