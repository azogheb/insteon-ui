"""WebSocket endpoint: streams event-bus events; accepts control commands."""

from __future__ import annotations

import contextlib

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..services.manager import InsteonManager

ws_router = APIRouter()


async def _handle_command(mgr: InsteonManager, data: dict) -> dict:
    action = data.get("action")
    try:
        if action == "device_on":
            ok = await mgr.device_on(data["name"], data.get("level", 0xFF))
        elif action == "device_off":
            ok = await mgr.device_off(data["name"])
        elif action == "scene_on":
            ok = await mgr.scene_on(data["group"])
        elif action == "scene_off":
            ok = await mgr.scene_off(data["group"])
        else:
            return {"type": "error", "detail": f"unknown action: {action}"}
        return {"type": "ack", "action": action, "ok": ok}
    except (KeyError, RuntimeError) as e:
        return {"type": "error", "detail": str(e)}


@ws_router.websocket("/ws")
async def ws_endpoint(websocket: WebSocket) -> None:
    mgr: InsteonManager = websocket.app.state.manager
    await websocket.accept()
    queue = mgr.eventbus.subscribe()

    async def pump() -> None:
        while True:
            event = await queue.get()
            await websocket.send_json(event)

    import asyncio
    pump_task = asyncio.create_task(pump())
    try:
        while True:
            data = await websocket.receive_json()
            await websocket.send_json(await _handle_command(mgr, data))
    except WebSocketDisconnect:
        pass
    finally:
        pump_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await pump_task
        mgr.eventbus.unsubscribe(queue)
