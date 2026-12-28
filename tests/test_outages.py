"""One message when an integration is down, in place of one per device.

The fixture's Shelly plug and H&T sensor are given to a Shelly config
entry here, and the MQTT garage light too when a test needs three devices
from one entry. Pulse Check's own tests never load the real Shelly
integration: the entry's state is set by hand, and set back to not loaded
before the harness unloads it.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import datetime, timedelta
from typing import Any

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.pulse_check.const import (
    DATA_COORDINATOR,
    DEBOUNCE_SECONDS,
    DEFAULT_REMINDER_DAYS,
)
from custom_components.pulse_check.coordinator import PulseCheckCoordinator
from custom_components.pulse_check.outages import REASON_MAX, short_reason
from custom_components.pulse_check.websocket import snapshot_payload
from tests.helpers import (
    advance,
    confirm_offline,
    past_grace,
    plug_offline,
    sent_messages,
    set_up_notify,
)

SHELLY_ENTITIES = (
    "switch.office_plug",
    "sensor.office_plug_power",
    "sensor.kitchen_ht_temperature",
    "sensor.kitchen_ht_battery",
)


@pytest.fixture
async def shelly(hass: HomeAssistant) -> AsyncIterator[MockConfigEntry]:
    entry = MockConfigEntry(domain="shelly", title="Garage hub", state=ConfigEntryState.LOADED)
    entry.add_to_hass(hass)
    yield entry
    entry.mock_state(hass, ConfigEntryState.NOT_LOADED)


def _give(hass: HomeAssistant, entry: MockConfigEntry, entity_ids: tuple[str, ...]) -> None:
    registry = er.async_get(hass)
    for entity_id in entity_ids:
        registry.async_update_entity(entity_id, config_entry_id=entry.entry_id)


async def _start(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
    extra: tuple[str, ...] = (),
) -> list[Any]:
    entry, _, calls = await set_up_notify(hass, fixture_snapshot, freezer, fixed_now)
    _give(hass, shelly, SHELLY_ENTITIES + extra)
    await past_grace(hass, freezer)
    assert entry.state is ConfigEntryState.LOADED
    return calls


def _both_offline(hass: HomeAssistant) -> None:
    for entity_id in ("switch.office_plug", "sensor.office_plug_power"):
        hass.states.async_set(entity_id, "unavailable")
    hass.states.async_set("sensor.kitchen_ht_temperature", "unavailable")


async def test_a_failed_integration_is_one_message_with_its_reason(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    shelly.mock_state(hass, ConfigEntryState.SETUP_RETRY, "Failed to connect\nTraceback ...")
    _both_offline(hass)
    await confirm_offline(hass, freezer)
    assert sent_messages(calls) == [
        "shelly (Garage hub) cannot connect and keeps trying: Failed to connect\n"
        "2 devices offline:\n- Kitchen H&T\n- Office Plug"
    ]
    # Tagged as one notification, so it can be taken down as one.
    assert calls[0].data["data"]["tag"] == f"pulse_check:outage:{shelly.entry_id}"
    # Each device counts as told, so its reminders run from here.
    coordinator: PulseCheckCoordinator = hass.data[DATA_COORDINATOR]
    (outage,) = coordinator.data.outages
    records = [coordinator.store.notify[device_id]["offline"] for device_id in outage.device_ids]
    assert len(records) == 2
    assert all(record["notified_at"] for record in records)


async def test_without_a_reason_it_says_what_it_can(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    shelly.mock_state(hass, ConfigEntryState.SETUP_ERROR)
    await plug_offline(hass, freezer)
    assert sent_messages(calls) == [
        "shelly (Garage hub) failed to start.\n1 device offline:\n- Office Plug"
    ]


async def test_its_reminders_go_out_as_one_too(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    shelly.mock_state(hass, ConfigEntryState.SETUP_RETRY, "Failed to connect")
    _both_offline(hass)
    await confirm_offline(hass, freezer)
    days = DEFAULT_REMINDER_DAYS
    await advance(hass, freezer, timedelta(days=days, minutes=1))
    # The fixture's low batteries have reminders of their own meanwhile.
    assert [m for m in sent_messages(calls)[1:] if "shelly" in m] == [
        f"Still unresolved after {days} day{'s' if days != 1 else ''}. "
        "shelly (Garage hub) cannot connect and keeps trying: Failed to connect\n"
        "2 devices offline:\n- Kitchen H&T\n- Office Plug"
    ]


async def test_the_notification_goes_when_its_devices_are_back(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    shelly.mock_state(hass, ConfigEntryState.SETUP_RETRY, "Failed to connect")
    _both_offline(hass)
    await confirm_offline(hass, freezer)
    tag = f"pulse_check:outage:{shelly.entry_id}"

    # One device back: the message still stands for the other.
    shelly.mock_state(hass, ConfigEntryState.LOADED)
    hass.states.async_set("switch.office_plug", "on")
    await advance(hass, freezer, timedelta(seconds=DEBOUNCE_SECONDS + 1))
    assert [
        c.data["data"]["tag"] for c in calls[1:] if c.data.get("message") == "clear_notification"
    ] == []

    hass.states.async_set("sensor.kitchen_ht_temperature", "21.5")
    await advance(hass, freezer, timedelta(seconds=DEBOUNCE_SECONDS + 1))
    cleared = [
        c.data["data"]["tag"] for c in calls if c.data.get("message") == "clear_notification"
    ]
    assert cleared == [tag]


async def test_a_running_integration_with_one_device_down_is_left_alone(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    await plug_offline(hass, freezer)
    assert sent_messages(calls) == ["Office Plug: offline"]


async def test_every_device_offline_points_at_the_hub(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(
        hass, fixture_snapshot, freezer, fixed_now, shelly, extra=("light.garage_lights",)
    )
    _both_offline(hass)
    hass.states.async_set("light.garage_lights", "unavailable")
    await confirm_offline(hass, freezer)
    assert sent_messages(calls) == [
        "Every device of shelly (Garage hub) is offline: check its hub, cloud service or "
        "connection.\n3 devices offline:\n- Garage Lights\n- Kitchen H&T\n- Office Plug"
    ]


async def test_two_devices_of_a_running_integration_are_still_told_apart(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    calls = await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    _both_offline(hass)
    await confirm_offline(hass, freezer)
    assert sorted(sent_messages(calls)) == ["Kitchen H&T: offline", "Office Plug: offline"]


async def test_the_card_hears_of_it(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
    shelly: MockConfigEntry,
) -> None:
    await _start(hass, fixture_snapshot, freezer, fixed_now, shelly)
    shelly.mock_state(hass, ConfigEntryState.SETUP_RETRY, "Failed to connect")
    await plug_offline(hass, freezer)
    coordinator: PulseCheckCoordinator = hass.data[DATA_COORDINATOR]
    plug = next(d for d in coordinator.data.devices if d.name == "Office Plug")
    outages = snapshot_payload(coordinator)["outages"]
    assert outages == [
        {
            "entryId": shelly.entry_id,
            "domain": "shelly",
            "integration": "shelly",
            "title": "Garage hub",
            "kind": "retrying",
            "reason": "Failed to connect",
            "deviceIds": [plug.device_id],
        }
    ]
    # Someone who may not see the plug does not hear of it either.
    assert snapshot_payload(coordinator, lambda _: False)["outages"] == []


def test_a_reason_is_its_first_line_and_not_too_long() -> None:
    assert short_reason(None) is None
    assert short_reason("  \n ") is None
    assert short_reason("Timeout\nTraceback (most recent call last):") == "Timeout"
    long = short_reason("x" * 500)
    assert long is not None
    assert len(long) == REASON_MAX
    assert long.endswith("…")
