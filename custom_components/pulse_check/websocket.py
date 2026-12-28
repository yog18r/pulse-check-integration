"""The websocket API the card talks to.

Home Assistant's frontend keeps one websocket open to the server; cards
can send commands over it and subscribe to events. Two commands live
here:

- `pulse_check/subscribe`: sends the full computed snapshot at once and
  again after every recompute. The card renders exactly this, nothing
  more; it never analyses anything itself.
- `pulse_check/history`: battery history points for one entity over a
  window of days, for the card's sparklines, read from the recorder on
  the server so the browser never queries the recorder.

The snapshot is the same data the sensors are built from, serialised in
the card's `DeviceHealth` shape. Keeping it off the sensor's attributes
means the state machine and the recorder are not carrying a large,
frequently changing payload.

Each command answers within the user's own entity permissions, as Home
Assistant's states and history do: a user who may not read every entity
gets only the devices whose entities they may all read, with the counts
and the to-do lists worked out from those, and history only for a battery
they may read. Everyone else (every user Home Assistant's own user groups
make) shares one payload per recompute.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import probatio
from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components.websocket_api import async_register_command
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import async_response, websocket_command
from homeassistant.components.websocket_api.messages import event_message
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from .const import DATA_COORDINATOR, DATA_VERSION, SIGNAL_SNAPSHOT
from .core import action_list, summarise
from .core.models import to_iso

if TYPE_CHECKING:
    from collections.abc import Callable

    from .coordinator import PulseCheckCoordinator, PulseCheckData
    from .core.drain import DrainPoint
    from .core.models import DeviceHealth

ERR_NOT_LOADED = "not_loaded"
ERR_UNKNOWN_ENTITY = "unknown_entity"
MAX_HISTORY_DAYS = 365
# Sparklines asked for in one request, at most.
MAX_HISTORY_REQUESTS = 500


@callback
def _coordinator(hass: HomeAssistant) -> PulseCheckCoordinator | None:
    """The running coordinator, looked up fresh every time.

    Saving options reloads the config entry, which replaces the coordinator.
    Subscriptions must not hold on to the old one, so nothing here keeps a
    reference between calls.
    """
    return hass.data.get(DATA_COORDINATOR)


def _worth_showing(device: DeviceHealth) -> bool:
    """Whether the card needs the device.

    Every device is, but a working service or entity with no device is not:
    a home can have hundreds (automations, helpers, Sun) and the card shows
    them only while they are unavailable, snoozed or carry a battery.
    """
    return (
        device.source == "device"
        or device.is_offline
        or device.is_not_provided
        or device.battery is not None
        or device.snoozed_until is not None
    )


def _readable(connection: ActiveConnection) -> Callable[[str], bool] | None:
    """What the user may read: None for every entity, else a check per entity."""
    permissions = connection.user.permissions
    if permissions.access_all_entities(POLICY_READ):
        return None
    return lambda entity_id: permissions.check_entity(entity_id, POLICY_READ)


def snapshot_payload(
    coordinator: PulseCheckCoordinator, readable: Callable[[str], bool] | None = None
) -> dict[str, Any]:
    """Everything the card needs, JSON-ready.

    For a user who may read every entity it is built once per recompute and
    shared by every subscriber (each open dashboard). For one who may not,
    it is built for them alone, from the devices they may read.
    """
    data: PulseCheckData = coordinator.data
    if readable is not None:
        return _build_payload(coordinator, data, readable)
    cached = coordinator.payload_cache
    if cached is not None and cached[0] is data:
        return cached[1]
    payload = _build_payload(coordinator, data)
    coordinator.payload_cache = (data, payload)
    return payload


def _build_payload(
    coordinator: PulseCheckCoordinator,
    data: PulseCheckData,
    readable: Callable[[str], bool] | None = None,
) -> dict[str, Any]:
    store = coordinator.store
    until = store.maintenance_until if store.in_maintenance(dt_util.utcnow()) else None
    devices = data.devices
    summary = data.summary
    actions = data.actions
    settings = store.device_settings
    outages = [outage.to_dict() for outage in data.outages]
    if readable is not None:
        devices = [d for d in devices if d.entity_ids and all(map(readable, d.entity_ids))]
        summary = summarise(devices, data.config)
        actions = action_list(devices, data.config)
        shown = {d.device_id for d in devices}
        settings = {key: value for key, value in settings.items() if key in shown}
        # An outage names only the devices this user may see, and goes with none.
        outages = [
            {**outage, "deviceIds": ids}
            for outage in outages
            if (ids := [device_id for device_id in outage["deviceIds"] if device_id in shown])
        ]
    return {
        "devices": [device.to_dict() for device in devices if _worth_showing(device)],
        "summary": summary.to_dict(),
        "actions": actions.to_dict(),
        "config": data.config.to_dict(),
        # The raw per-device settings, including notify_policy, which the
        # core does not use but the card's editor shows.
        "device_settings": settings,
        "computed_at": to_iso(data.computed_at),
        # Integrations that are down, and which of the offline devices each explains.
        "outages": outages,
        # When maintenance mode ends, while it holds notifications back.
        "maintenance_until": to_iso(until) if until is not None else None,
        # The installed version. A page keeps the card it loaded until it is
        # refreshed; the card compares this with its own and says so.
        "version": coordinator.hass.data.get(DATA_VERSION),
    }


@websocket_command({probatio.Required("type"): "pulse_check/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]) -> None:
    """Send the snapshot now and after every recompute until unsubscribed."""
    coordinator = _coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Pulse Check is not set up")
        return

    @callback
    def send() -> None:
        current = _coordinator(hass)
        if current is None or current.data is None:
            return  # mid-reload: the next recompute will send
        connection.send_message(
            event_message(msg["id"], snapshot_payload(current, _readable(connection)))
        )

    # The signal is sent after every recompute and after every (re)load, so
    # a subscription outlives an options save.
    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_SNAPSHOT, send)
    connection.send_result(msg["id"])
    send()


@websocket_command(
    {
        probatio.Required("type"): "pulse_check/history",
        probatio.Required("entity_id"): str,
        probatio.Optional("days", default=14): probatio.All(
            int, probatio.Range(min=1, max=MAX_HISTORY_DAYS)
        ),
    }
)
@async_response
async def ws_history(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Battery history points for one of the watched battery entities."""
    coordinator = _coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Pulse Check is not set up")
        return
    entity_id: str = msg["entity_id"]
    readable = _readable(connection)
    battery = next(
        (
            device.battery
            for device in coordinator.data.devices
            if device.battery is not None and device.battery.entity_id == entity_id
        ),
        None,
    )
    # One the user may not read is answered as one that is not watched, so
    # the answer says nothing about it.
    if battery is None or (readable is not None and not readable(entity_id)):
        connection.send_error(
            msg["id"], ERR_UNKNOWN_ENTITY, f"{entity_id} is not a watched battery"
        )
        return
    history = await coordinator.history.async_points(
        entity_id, msg["days"], attribute=battery.source == "attribute"
    )
    connection.send_result(msg["id"], _history_result(coordinator, entity_id, msg["days"], history))


@websocket_command(
    {
        probatio.Required("type"): "pulse_check/histories",
        probatio.Required("requests"): probatio.All(
            [
                {
                    probatio.Required("entity_id"): str,
                    probatio.Optional("days", default=14): probatio.All(
                        int, probatio.Range(min=1, max=MAX_HISTORY_DAYS)
                    ),
                }
            ],
            probatio.Length(max=MAX_HISTORY_REQUESTS),
        ),
    }
)
@async_response
async def ws_histories(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """History points for many watched batteries in one request.

    The card asks for every sparkline on screen at once. An entity that is
    not a watched battery gets an `error` in its place instead of failing
    the whole request.
    """
    coordinator = _coordinator(hass)
    if coordinator is None:
        connection.send_error(msg["id"], ERR_NOT_LOADED, "Pulse Check is not set up")
        return
    readable = _readable(connection)
    sources = {
        device.battery.entity_id: device.battery.source
        for device in coordinator.data.devices
        if device.battery is not None and (readable is None or readable(device.battery.entity_id))
    }
    requests: list[dict[str, Any]] = msg["requests"]
    wanted = [
        (r["entity_id"], r["days"], sources[r["entity_id"]] == "attribute")
        for r in requests
        if r["entity_id"] in sources
    ]
    found = await coordinator.history.async_points_many(wanted)
    results = [
        _history_result(
            coordinator, r["entity_id"], r["days"], found.get((r["entity_id"], r["days"]), [])
        )
        if r["entity_id"] in sources
        else {"entity_id": r["entity_id"], "days": r["days"], "error": ERR_UNKNOWN_ENTITY}
        for r in requests
    ]
    connection.send_result(msg["id"], {"results": results})


def _history_result(
    coordinator: PulseCheckCoordinator, entity_id: str, days: int, history: list[DrainPoint]
) -> dict[str, Any]:
    """One battery's sparkline points and current estimate, JSON-ready."""
    insight = coordinator.history.insights.get(entity_id)
    estimate = insight.estimate if insight is not None else None
    return {
        "entity_id": entity_id,
        "days": days,
        "points": [
            {"time": int(point.time.timestamp() * 1000), "level": point.level} for point in history
        ],
        "estimate": (
            {
                "daysLeft": estimate.days_left,
                "basis": estimate.basis,
                "confidence": estimate.confidence,
                "kind": estimate.kind,
                "openEnded": estimate.open_ended,
                "ratePerDay": estimate.rate_per_day,
            }
            if estimate is not None
            else None
        ),
    }


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register the commands. Called once from `async_setup`."""
    async_register_command(hass, ws_subscribe)
    async_register_command(hass, ws_history)
    async_register_command(hass, ws_histories)
