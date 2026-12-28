"""The repair raised while Zigbee2MQTT's availability feature is off.

Zigbee2MQTT publishes its settings, retained, on `<base topic>/bridge/info`.
MQTT itself is replaced here by a stand-in that records the subscriptions,
so a test can hand the watcher a message as MQTT would.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import datetime
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.pulse_check.const import DOMAIN
from custom_components.pulse_check.zigbee2mqtt_watch import (
    INFO_TOPICS,
    availability_enabled,
    handle_bridge_info,
    issue_id,
)
from tests.helpers import start_integration

COORDINATOR = {"type": "zStack3x0", "ieee_address": "0x00124b0000000000"}


def _info(availability: object = None, *, with_key: bool = True) -> dict[str, Any]:
    config: dict[str, Any] = {"mqtt": {"base_topic": "zigbee2mqtt"}}
    if with_key:
        config["availability"] = availability
    return {"version": "2.14.4", "coordinator": COORDINATOR, "config": config}


@pytest.mark.parametrize(
    ("info", "expected"),
    [
        (_info({"enabled": False, "active": {"timeout": 10}}), False),
        (_info({"enabled": True, "active": {"timeout": 10}}), True),
        # Zigbee2MQTT 1.x: true, or options (meaning on), or left out when off.
        (_info(True), True),
        (_info(False), False),
        (_info({"active": {"timeout": 10}}), True),
        (_info(with_key=False), False),
        # Not something to judge by.
        (_info("sometimes"), None),
        ({"config": {"availability": False}}, None),  # not Zigbee2MQTT's
        ({"coordinator": COORDINATOR}, None),
        ("not a dict", None),
    ],
)
def test_reading_the_setting(info: object, expected: bool | None) -> None:
    assert availability_enabled(info) is expected


async def test_off_raises_a_repair_and_on_clears_it(hass: HomeAssistant) -> None:
    topic = "home/zigbee2mqtt/bridge/info"
    handle_bridge_info(hass, topic, json.dumps(_info({"enabled": False})))
    issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id("home/zigbee2mqtt"))
    assert issue is not None
    assert issue.translation_key == "z2m_availability_off"
    assert issue.translation_placeholders == {"base_topic": "home/zigbee2mqtt"}
    assert issue.severity is ir.IssueSeverity.WARNING
    assert not issue.is_fixable

    handle_bridge_info(hass, topic, json.dumps(_info({"enabled": True})).encode())
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id("home/zigbee2mqtt")) is None


async def test_each_bridge_has_its_own_repair(hass: HomeAssistant) -> None:
    off = json.dumps(_info({"enabled": False}))
    handle_bridge_info(hass, "zigbee2mqtt/bridge/info", off)
    handle_bridge_info(hass, "upstairs/bridge/info", off)
    handle_bridge_info(hass, "upstairs/bridge/info", json.dumps(_info({"enabled": True})))
    registry = ir.async_get(hass)
    assert registry.async_get_issue(DOMAIN, issue_id("zigbee2mqtt")) is not None
    assert registry.async_get_issue(DOMAIN, issue_id("upstairs")) is None


@pytest.mark.parametrize("payload", ["", "{not json", json.dumps({"config": {}})])
async def test_what_cannot_be_read_changes_nothing(hass: HomeAssistant, payload: str) -> None:
    handle_bridge_info(hass, "zigbee2mqtt/bridge/info", json.dumps(_info({"enabled": False})))
    handle_bridge_info(hass, "zigbee2mqtt/bridge/info", payload)
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id("zigbee2mqtt")) is not None


async def test_pulse_check_follows_the_bridges_over_mqtt(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
) -> None:
    mqtt_entry = MockConfigEntry(domain="mqtt", state=ConfigEntryState.LOADED)
    mqtt_entry.add_to_hass(hass)
    hass.config.components.add("mqtt")
    handlers: dict[str, Callable[[Any], None]] = {}
    unsubscribed: list[str] = []

    async def subscribe(_hass: HomeAssistant, topic: str, handler: Any) -> Callable[[], None]:
        handlers[topic] = handler
        return lambda: unsubscribed.append(topic)

    with (
        patch(
            "homeassistant.components.mqtt.async_wait_for_mqtt_client",
            AsyncMock(return_value=True),
        ),
        patch("homeassistant.components.mqtt.async_subscribe", subscribe),
    ):
        entry, _ = await start_integration(hass, fixture_snapshot, freezer, fixed_now)
        await hass.async_block_till_done(wait_background_tasks=True)
    assert set(handlers) == set(INFO_TOPICS)

    class Message:
        topic = "zigbee2mqtt/bridge/info"
        payload = json.dumps(_info({"enabled": False}))

    handlers["+/bridge/info"](Message())
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id("zigbee2mqtt")) is not None

    assert await hass.config_entries.async_unload(entry.entry_id)
    assert sorted(unsubscribed) == sorted(INFO_TOPICS)
    # Otherwise the harness unloads it at teardown, which imports MQTT's client.
    mqtt_entry.mock_state(hass, ConfigEntryState.NOT_LOADED)


async def test_without_mqtt_nothing_is_watched(
    hass: HomeAssistant,
    fixture_snapshot: dict[str, Any],
    freezer: FrozenDateTimeFactory,
    fixed_now: datetime,
) -> None:
    with patch("homeassistant.components.mqtt.async_subscribe") as subscribe:
        await start_integration(hass, fixture_snapshot, freezer, fixed_now)
        await hass.async_block_till_done(wait_background_tasks=True)
    subscribe.assert_not_called()
