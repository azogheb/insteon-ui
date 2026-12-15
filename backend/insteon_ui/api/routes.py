"""REST endpoints, thin wrappers over the InsteonManager."""

from __future__ import annotations

import re
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request

from ..services.manager import InsteonManager
from ..services.scenes import Scene
from . import schemas

router = APIRouter(prefix="/api")


def _mgr(request: Request) -> InsteonManager:
    return request.app.state.manager


@router.get("/system/status", response_model=schemas.StatusOut)
async def status(request: Request) -> schemas.StatusOut:
    mgr = _mgr(request)
    return schemas.StatusOut(connected=mgr.connected, hub_kind=mgr.config.hub.kind,
                             devices=len(mgr.devices), read_only=mgr.read_only)


@router.put("/system/safe-mode", response_model=schemas.ActionResult)
async def set_safe_mode(request: Request, body: schemas.SafeMode) -> schemas.ActionResult:
    _mgr(request).read_only = body.enabled
    return schemas.ActionResult(ok=True, detail={"read_only": body.enabled})


@router.post("/system/linking/start", response_model=schemas.ActionResult)
async def linking_start(request: Request, body: schemas.LinkingStart) -> schemas.ActionResult:
    detail = await _mgr(request).start_linking(body.group, body.mode)
    return schemas.ActionResult(ok=detail.get("ok", False), detail=detail)


@router.post("/devices/{name}/remote-link", response_model=schemas.ActionResult)
async def remote_link(request: Request, name: str,
                      body: schemas.RemoteLinkRequest) -> schemas.ActionResult:
    """Hub linking mode + extended 0x09 to the device (no set button). Safe-mode guarded."""
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    detail = await mgr.remote_link(name, body.group)
    return schemas.ActionResult(ok=bool(detail.get("linked")), detail=detail)


@router.post("/system/linking/cancel", response_model=schemas.ActionResult)
async def linking_cancel(request: Request) -> schemas.ActionResult:
    detail = await _mgr(request).cancel_linking()
    return schemas.ActionResult(ok=detail.get("ok", False), detail=detail)


@router.post("/system/connect", response_model=schemas.ActionResult)
async def connect(request: Request) -> schemas.ActionResult:
    mgr = _mgr(request)
    if not mgr.connected:
        await mgr.connect()
    return schemas.ActionResult(ok=True)


@router.post("/system/disconnect", response_model=schemas.ActionResult)
async def disconnect(request: Request) -> schemas.ActionResult:
    await _mgr(request).disconnect()
    return schemas.ActionResult(ok=True)


@router.get("/devices", response_model=list[schemas.DeviceOut])
async def list_devices(request: Request) -> list[schemas.DeviceOut]:
    return [schemas.DeviceOut(name=d.name, address=d.address, model=d.model,
                              product=d.product, description=d.description)
            for d in _mgr(request).config.devices]


@router.post("/devices", response_model=schemas.ActionResult)
async def add_device(request: Request, body: schemas.DeviceIn) -> schemas.ActionResult:
    _mgr(request).upsert_device(body.name, body.address, body.model)
    return schemas.ActionResult(ok=True)


@router.patch("/devices/{name}/rename", response_model=schemas.ActionResult)
async def rename_device(request: Request, name: str,
                        body: schemas.RenameRequest) -> schemas.ActionResult:
    _mgr(request).rename_device(name, body.name)
    return schemas.ActionResult(ok=True)


@router.delete("/devices/{name}", response_model=schemas.ActionResult)
async def delete_device(request: Request, name: str) -> schemas.ActionResult:
    _mgr(request).remove_device(name)
    return schemas.ActionResult(ok=True)


@router.post("/devices/sync", response_model=schemas.ActionResult)
async def sync_devices(request: Request) -> schemas.ActionResult:
    detail = await _mgr(request).sync_devices()
    return schemas.ActionResult(ok=True, detail=detail)


@router.post("/system/reconnect", response_model=schemas.ActionResult)
async def reconnect(request: Request) -> schemas.ActionResult:
    await _mgr(request).reconnect()
    return schemas.ActionResult(ok=True)


@router.post("/system/detect-modem", response_model=schemas.ActionResult)
async def detect_modem(request: Request) -> schemas.ActionResult:
    addr = await _mgr(request).detect_modem_address()
    return schemas.ActionResult(ok=addr is not None, detail={"address": addr})


def _get_device_or_404(mgr: InsteonManager, name: str):
    try:
        return mgr.get_device(name)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"unknown device: {name}") from None


@router.get("/devices/{name}/aldb", response_model=schemas.AldbOut)
async def read_aldb(request: Request, name: str) -> schemas.AldbOut:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    db = await mgr.read_aldb(name)
    return schemas.AldbOut.from_db(name, db)


@router.get("/devices/{name}/status")
async def device_status(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    level = await mgr.device_level(name)
    return {"level": level, "on": bool(level) if level is not None else None}


@router.post("/devices/{name}/on", response_model=schemas.ActionResult)
async def device_on(request: Request, name: str, body: schemas.OnRequest) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    ok = await mgr.device_on(name, body.level)
    return schemas.ActionResult(ok=ok)


@router.post("/devices/{name}/off", response_model=schemas.ActionResult)
async def device_off(request: Request, name: str) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    ok = await mgr.device_off(name)
    return schemas.ActionResult(ok=ok)


@router.post("/devices/{name}/beep", response_model=schemas.ActionResult)
async def device_beep(request: Request, name: str) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return schemas.ActionResult(ok=True, detail=await mgr.beep(name))


@router.get("/devices/{name}/keybeep")
async def get_key_beep(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return await mgr.get_key_beep(name)


@router.post("/devices/{name}/keybeep", response_model=schemas.ActionResult)
async def set_key_beep(request: Request, name: str,
                       body: schemas.KeyBeepUpdate) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return schemas.ActionResult(ok=True, detail=await mgr.set_key_beep(name, body.on))


@router.get("/devices/{name}/led-brightness")
async def get_led_brightness(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return await mgr.get_led_brightness(name)


@router.post("/devices/{name}/led-brightness", response_model=schemas.ActionResult)
async def set_led_brightness(request: Request, name: str,
                             body: schemas.LedBrightnessUpdate) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    detail = await mgr.set_led_brightness(name, body.level)
    return schemas.ActionResult(ok=bool(detail.get("ok")), detail=detail)


@router.post("/links", response_model=schemas.ActionResult)
async def create_link(request: Request, body: schemas.LinkRequest) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, body.controller)
    _get_device_or_404(mgr, body.responder)
    detail = await mgr.link(body.controller, body.responder, body.group,
                            body.controller_data, body.responder_data)
    return schemas.ActionResult(ok=True, detail=detail)


@router.patch("/links/level", response_model=schemas.ActionResult)
async def set_link_level(request: Request, body: schemas.LevelUpdate) -> schemas.ActionResult:
    n = await _mgr(request).set_link_level(body.responder, body.controller_address,
                                           body.group, body.level, body.ramp, body.button)
    return schemas.ActionResult(ok=True, detail={"records_written": n})


@router.delete("/links/record", response_model=schemas.ActionResult)
async def remove_link_record(request: Request, body: schemas.RecordRemove) -> schemas.ActionResult:
    n = await _mgr(request).remove_link_record(
        body.device, body.address, body.group, body.is_controller)
    return schemas.ActionResult(ok=True, detail={"records_removed": n})


@router.delete("/links/device", response_model=schemas.ActionResult)
async def remove_device_links(
    request: Request, body: schemas.DeviceLinksRemove
) -> schemas.ActionResult:
    n = await _mgr(request).remove_device_links(body.device, body.address)
    return schemas.ActionResult(ok=True, detail={"records_removed": n})


@router.delete("/links", response_model=schemas.ActionResult)
async def remove_link(request: Request, body: schemas.UnlinkRequest) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, body.controller)
    _get_device_or_404(mgr, body.responder)
    detail = await mgr.unlink(body.controller, body.responder, body.group)
    return schemas.ActionResult(ok=True, detail=detail)


@router.post("/scenes/on", response_model=schemas.ActionResult)
async def scene_on(request: Request, body: schemas.SceneRequest) -> schemas.ActionResult:
    return schemas.ActionResult(ok=await _mgr(request).scene_on(body.group))


@router.post("/scenes/off", response_model=schemas.ActionResult)
async def scene_off(request: Request, body: schemas.SceneRequest) -> schemas.ActionResult:
    return schemas.ActionResult(ok=await _mgr(request).scene_off(body.group))


@router.get("/discover")
async def discover(request: Request) -> list[dict]:
    return await _mgr(request).discover()


@router.post("/devices/autodiscover", response_model=schemas.ActionResult)
async def autodiscover(request: Request) -> schemas.ActionResult:
    detail = await _mgr(request).autodiscover()
    return schemas.ActionResult(ok=True, detail=detail)


@router.get("/events")
async def events(request: Request, direction: str | None = None, name: str | None = None,
                 address: str | None = None, limit: int = 200) -> list[dict]:
    entries = _mgr(request).eventlog.query(direction=direction, name=name,
                                           address=address, limit=limit)
    return [e.as_dict() for e in entries]


@router.get("/config")
async def get_config(request: Request) -> dict:
    return _mgr(request).config_dict()


@router.put("/config/hub", response_model=schemas.ActionResult)
async def update_hub(request: Request, body: schemas.HubUpdate) -> schemas.ActionResult:
    hub = await _mgr(request).update_hub(**body.model_dump(exclude_none=True))
    return schemas.ActionResult(ok=True, detail=hub)


@router.get("/scene-names")
async def list_scene_names(request: Request) -> dict[str, str]:
    """User names for network scenes, keyed "<controller address>|<group>"."""
    return _mgr(request).scene_names


@router.put("/scene-names/{key}", response_model=schemas.ActionResult)
async def set_scene_name(
    request: Request, key: str, body: schemas.SceneNameIn
) -> schemas.ActionResult:
    if not re.match(schemas.SCENE_KEY_PATTERN, key) or int(key.split("|")[1]) > 255:
        raise HTTPException(status_code=422, detail="key must be '<AA.BB.CC>|<group 0-255>'")
    addr, group = key.split("|")
    _mgr(request).set_scene_name(f"{addr.upper()}|{int(group)}", body.name)
    return schemas.ActionResult(ok=True)


@router.get("/scenes", response_model=list[Scene])
async def list_scenes(request: Request) -> list[Scene]:
    return _mgr(request).list_scenes()


@router.post("/scenes", response_model=schemas.ActionResult)
async def save_scene(request: Request, scene: Scene) -> schemas.ActionResult:
    _mgr(request).save_scene(scene)
    return schemas.ActionResult(ok=True)


@router.delete("/scenes/{name}", response_model=schemas.ActionResult)
async def delete_scene(request: Request, name: str) -> schemas.ActionResult:
    _mgr(request).delete_scene(name)
    return schemas.ActionResult(ok=True)


@router.post("/scenes/{name}/apply", response_model=schemas.ActionResult)
async def apply_scene(request: Request, name: str) -> schemas.ActionResult:
    try:
        detail = await _mgr(request).apply_scene(name)
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e)) from None
    return schemas.ActionResult(ok=True, detail=detail)


@router.post("/aldb/read", response_model=schemas.ActionResult)
async def aldb_read_all(request: Request) -> schemas.ActionResult:
    return schemas.ActionResult(ok=True, detail=await _mgr(request).read_all())


@router.post("/aldb/read/device/{name}", response_model=schemas.ActionResult)
async def aldb_read_device(request: Request, name: str) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return schemas.ActionResult(ok=True, detail=await mgr.read_device(name))


@router.get("/devices/{name}/aldb/rows")
async def aldb_rows(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return mgr.aldb_rows(name)


@router.post("/devices/{name}/aldb/slots", response_model=schemas.ActionResult)
async def aldb_write_slots(request: Request, name: str,
                          body: schemas.AldbSlotWrite) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    detail = await mgr.write_aldb_slots(name, [s.model_dump() for s in body.slots])
    return schemas.ActionResult(ok=not detail["failed"], detail=detail)


@router.post("/aldb/diagnose/{name}")
async def aldb_diagnose(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return await mgr.diagnose_device(name)


@router.post("/aldb/write", response_model=schemas.ActionResult)
async def aldb_write_all(request: Request) -> schemas.ActionResult:
    return schemas.ActionResult(ok=True, detail=await _mgr(request).write_all())


@router.post("/aldb/write/device/{name}", response_model=schemas.ActionResult)
async def aldb_write_device(request: Request, name: str) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return schemas.ActionResult(ok=True, detail=await mgr.write_device(name))


@router.post("/aldb/revert", response_model=schemas.ActionResult)
async def aldb_revert_all(request: Request) -> schemas.ActionResult:
    """Discard all un-written local edits, restoring the working copy to the
    last-read device state."""
    return schemas.ActionResult(ok=True, detail=_mgr(request).revert_all())


@router.post("/aldb/revert/device/{name}", response_model=schemas.ActionResult)
async def aldb_revert_device(request: Request, name: str) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return schemas.ActionResult(ok=True, detail=mgr.revert_device(name))


@router.get("/aldb/diff")
async def aldb_diff(request: Request) -> list[dict]:
    return _mgr(request).diff()


@router.get("/aldb/device/{name}")
async def aldb_device(request: Request, name: str) -> dict:
    mgr = _mgr(request)
    _get_device_or_404(mgr, name)
    return mgr.working_records(name)


@router.post("/aldb/link", response_model=schemas.ActionResult)
async def aldb_link(request: Request, body: schemas.LinkRequest) -> schemas.ActionResult:
    mgr = _mgr(request)
    _get_device_or_404(mgr, body.controller)
    _get_device_or_404(mgr, body.responder)
    mgr.edit_link(body.controller, body.responder, body.group,
                  body.controller_data, body.responder_data)
    return schemas.ActionResult(ok=True)


@router.put("/aldb/record", response_model=schemas.ActionResult)
async def aldb_upsert_record(request: Request, body: schemas.RecordUpsert) -> schemas.ActionResult:
    """Record-level offline edit: add, change or move one record on one device."""
    mgr = _mgr(request)
    _get_device_or_404(mgr, body.device)
    original = None
    if body.original is not None:
        o = body.original
        original = (o.address, o.group, o.is_controller, o.button)
    try:
        mgr.edit_upsert_record(body.device, body.address, body.group, body.is_controller,
                               body.data, original)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e)) from None
    return schemas.ActionResult(ok=True)


@router.delete("/aldb/record", response_model=schemas.ActionResult)
async def aldb_remove_record(request: Request, body: schemas.RecordRemove) -> schemas.ActionResult:
    _mgr(request).edit_remove_record(body.device, body.address, body.group, body.is_controller,
                                     body.button)
    return schemas.ActionResult(ok=True)


@router.delete("/aldb/device", response_model=schemas.ActionResult)
async def aldb_remove_device(
    request: Request, body: schemas.DeviceLinksRemove
) -> schemas.ActionResult:
    _mgr(request).edit_remove_device(body.device, body.address)
    return schemas.ActionResult(ok=True)


@router.patch("/aldb/level", response_model=schemas.ActionResult)
async def aldb_level(request: Request, body: schemas.LevelUpdate) -> schemas.ActionResult:
    _mgr(request).edit_level(body.responder, body.controller_address, body.group,
                             body.level, body.ramp, body.button)
    return schemas.ActionResult(ok=True)


@router.get("/backups")
async def list_backups(request: Request) -> list[str]:
    return _mgr(request).list_backups()


@router.post("/backups", response_model=schemas.ActionResult)
async def create_backup(request: Request) -> schemas.ActionResult:
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    name = await _mgr(request).create_backup(stamp)
    return schemas.ActionResult(ok=True, detail={"file": name})


@router.post("/backups/{filename}/restore-modem", response_model=schemas.ActionResult)
async def restore_modem(request: Request, filename: str) -> schemas.ActionResult:
    count = await _mgr(request).restore_modem(filename)
    return schemas.ActionResult(ok=True, detail={"records_written": count})
