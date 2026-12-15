"""Pydantic request/response DTOs for the REST API."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, Field, field_validator

from ..devices.linkdb import DB, LinkRecord


class DeviceOut(BaseModel):
    name: str
    address: str
    model: str
    product: str | None = None
    description: str | None = None


class DeviceIn(BaseModel):
    name: str = ""
    address: str
    model: str


class RenameRequest(BaseModel):
    name: str


class RecordOut(BaseModel):
    offset: int
    addr: str
    type: int
    group: int
    data: list[int]
    is_controller: bool
    is_valid: bool

    @classmethod
    def from_record(cls, rec: LinkRecord) -> RecordOut:
        return cls(offset=rec.offset, addr=str(rec.addr), type=rec.type,
                   group=rec.group, data=list(rec.data),
                   is_controller=rec.is_controller(), is_valid=rec.is_valid())


class AldbOut(BaseModel):
    device: str
    sane: bool
    records: list[RecordOut]

    @classmethod
    def from_db(cls, device: str, db: DB) -> AldbOut:
        return cls(device=device, sane=db.is_sane(),
                   records=[RecordOut.from_record(r) for r in db.get_records_as_array()])


class OnRequest(BaseModel):
    level: int = 0xFF


class KeyBeepUpdate(BaseModel):
    on: bool


class LedBrightnessUpdate(BaseModel):
    #: device scale 0-0x7F (see Light.LED_MIN)
    level: int = Field(ge=0x00, le=0x7F)


class LinkingStart(BaseModel):
    group: int = 1
    mode: str = "controller"  # controller | responder | auto


class AldbSlot(BaseModel):
    offset: int | str
    addr: str
    group: int
    type: int
    data: list[int]


class AldbSlotWrite(BaseModel):
    slots: list[AldbSlot]


class LinkRequest(BaseModel):
    controller: str
    responder: str
    group: int
    controller_data: list[int] | None = None
    responder_data: list[int] | None = None


class UnlinkRequest(BaseModel):
    controller: str
    responder: str
    group: int


class RecordRemove(BaseModel):
    device: str
    address: str
    group: int
    is_controller: bool
    #: responders: only this button's record (data3); None = every button
    button: int | None = Field(default=None, ge=0, le=255)


ADDRESS_PATTERN = r"^[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}$"


class RecordKey(BaseModel):
    address: str = Field(pattern=ADDRESS_PATTERN)
    group: int = Field(ge=0, le=255)
    is_controller: bool
    #: responders: which button's record (data3); None = the first match
    button: int | None = Field(default=None, ge=0, le=255)


class RecordUpsert(BaseModel):
    """One logical ALDB record on ``device`` (offline working copy).

    ``original`` is the record's current key when editing, so address, group or
    role can change; without it an existing key is updated in place.
    """

    device: str
    address: str = Field(pattern=ADDRESS_PATTERN)
    group: int = Field(ge=0, le=255)
    is_controller: bool
    data: list[Annotated[int, Field(ge=0, le=255)]] = Field(min_length=3, max_length=3)
    original: RecordKey | None = None

    @field_validator("address")
    @classmethod
    def _not_zero(cls, v: str) -> str:
        if v.upper() == "00.00.00":
            raise ValueError("00.00.00 is not a device address")
        return v.upper()


class DeviceLinksRemove(BaseModel):
    device: str
    address: str


class LevelUpdate(BaseModel):
    responder: str
    controller_address: str
    group: int
    level: int
    ramp: int = 28
    button: int = 1


class SceneRequest(BaseModel):
    group: int


class StatusOut(BaseModel):
    connected: bool
    hub_kind: str
    devices: int
    read_only: bool


class SafeMode(BaseModel):
    enabled: bool


class HubUpdate(BaseModel):
    kind: str | None = None
    host: str | None = None
    port: int | None = None
    poll_ms: int | None = None
    user: str | None = None
    password: str | None = None


class ActionResult(BaseModel):
    ok: bool
    detail: dict = Field(default_factory=dict)


SCENE_KEY_PATTERN = r"^[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}\.[0-9A-Fa-f]{2}\|[0-9]{1,3}$"


class SceneNameIn(BaseModel):
    name: str = Field(default="", max_length=80)


class RemoteLinkRequest(BaseModel):
    group: int = Field(default=1, ge=0, le=255)
