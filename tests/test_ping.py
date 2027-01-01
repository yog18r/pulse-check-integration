"""Asking a device that is about to be quiet whether it is still there."""

from __future__ import annotations

import asyncio
import threading
from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import (
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from icmplib import SocketPermissionError
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.pulse_check import coordinator as coordinator_module, ping
from custom_components.pulse_check.const import CONF_PING_QUIET, DOMAIN
from custom_components.pulse_check.coordinator import MAX_CONCURRENT_PINGS, PulseCheckCoordinator
from custom_components.pulse_check.ping import async_ping_device, device_address

from .helpers import BATTERY

PING_ADDRESS = "custom_components.pulse_check.ping._ping_address"
ZWAVE_NODE = "custom_components.pulse_check.ping._zwave_node"


def _device(
    hass: HomeAssistant,
    owner: MockConfigEntry,
    key: str,
    *,
    url: str | None = None,
    via: dr.DeviceEntry | None = None,
) -> dr.DeviceEntry:
    """A device of `owner` with a battery sensor, `sensor.<key>_battery`."""
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=owner.entry_id,
        identifiers={(owner.domain, key)},
        name=key.title(),
        configuration_url=url,
        via_device_id=via.id if via is not None else None,
    )
    er.async_get(hass).async_get_or_create(
        "sensor",
        owner.domain,
        f"{key}_battery",
        suggested_object_id=f"{key}_battery",
        device_id=device.id,
        config_entry=owner,
    )
    hass.states.async_set(f"sensor.{key}_battery", "80", BATTERY)
    return device


def _owner(hass: HomeAssistant, domain: str = "shelly", **data: str) -> MockConfigEntry:
    entry = MockConfigEntry(domain=domain, data=data)
    entry.add_to_hass(hass)
    return entry


# -- where the address comes from ---------------------------------------------


@pytest.mark.parametrize(
    ("url", "address"),
    [
        ("http://192.168.1.50", "192.168.1.50"),
        ("http://192.168.1.50:8080/settings", "192.168.1.50"),
        ("http://[fd00::50]/", "fd00::50"),
        # A cloud service's page, or a name: never taken for the device.
        ("https://www.ecovacs.com", None),
        ("http://8.8.8.8", None),
        ("http://shelly-ht.local", None),
        ("homeassistant://config/zwave_js", None),
        # Private to Python, but not one device on the network.
        ("http://169.254.169.254", None),
        ("http://[fe80::1]/", None),
        ("http://255.255.255.255", None),
        ("http://224.0.0.1", None),
        ("http://127.0.0.1", None),
        ("http://0.0.0.0", None),
    ],
)
async def test_the_configuration_link_gives_a_private_address(
    hass: HomeAssistant, url: str, address: str | None
) -> None:
    device = _device(hass, _owner(hass), "sensor", url=url)
    assert device_address(hass, device) == address


async def test_an_entity_of_the_device_can_report_its_address(hass: HomeAssistant) -> None:
    owner = _owner(hass, "esphome")
    device = _device(hass, owner, "plant")
    assert device_address(hass, device) is None
    er.async_get(hass).async_get_or_create(
        "sensor", "esphome", "plant_ip", suggested_object_id="plant_ip", device_id=device.id
    )
    hass.states.async_set("sensor.plant_ip", "10.0.0.7")
    assert device_address(hass, device) == "10.0.0.7"
    hass.states.async_set("sensor.plant_ip", "unknown", {"ip_address": "10.0.0.8"})
    assert device_address(hass, device) == "10.0.0.8"


async def test_the_entry_address_is_only_for_its_only_device(hass: HomeAssistant) -> None:
    """A hub's address belongs to the hub, never to a device behind it."""
    single = _owner(hass, "shelly", host="192.168.1.60")
    shelly = _device(hass, single, "shelly")
    assert device_address(hass, shelly) == "192.168.1.60"

    hub_entry = _owner(hass, "deconz", host="192.168.1.2")
    hub = _device(hass, hub_entry, "gateway")
    behind = _device(hass, hub_entry, "door", via=hub)
    assert device_address(hass, hub) == "192.168.1.2"
    assert device_address(hass, behind) is None

    shared = _owner(hass, "tuya_local", host="192.168.1.3")
    first = _device(hass, shared, "first")
    _device(hass, shared, "second")
    assert device_address(hass, first) is None


@pytest.mark.parametrize(
    ("value", "address"),
    [
        # Private ranges, both families.
        ("10.1.2.3", "10.1.2.3"),
        ("172.16.0.9", "172.16.0.9"),
        ("fd12:3456::1", "fd12:3456::1"),
        ("fc00::5", "fc00::5"),
        (" [fd00::50] ", "fd00::50"),
        # IPv4 written as IPv6 is judged as the IPv4 address it is.
        ("::ffff:192.168.1.5", "192.168.1.5"),
        ("::ffff:127.0.0.1", None),
        ("::ffff:8.8.8.8", None),
        ("::ffff:169.254.169.254", None),
        # Public, special or not one host.
        ("100.64.0.1", None),  # carrier-grade NAT: not this home's network
        ("2606:4700::1111", None),
        ("::1", None),
        ("::", None),
        ("fe80::1%eth0", None),
        ("ff02::1", None),
        ("240.0.0.1", None),
        ("192.168.1.256", None),
        ("192.168.1", None),
        ("0x7f000001", None),
        ("", None),
        (None, None),
        (3232235777, None),  # 192.168.1.1 as a number: not text, not taken
    ],
)
def test_only_one_private_host_s_address_is_taken(value: object, address: str | None) -> None:
    assert ping._private_ip(value) == address


# -- asking -------------------------------------------------------------------


async def test_a_device_with_an_address_is_pinged(hass: HomeAssistant) -> None:
    device = _device(hass, _owner(hass), "sensor", url="http://192.168.1.50")
    with patch(PING_ADDRESS, AsyncMock(return_value=True)) as ping:
        assert await async_ping_device(hass, device.id)
    ping.assert_awaited_once_with("192.168.1.50")


async def test_a_device_with_no_way_to_ask_is_not_there(hass: HomeAssistant) -> None:
    device = _device(hass, _owner(hass, "ecovacs"), "robot", url="https://www.ecovacs.com")
    with patch(PING_ADDRESS, AsyncMock(return_value=True)) as ping:
        assert not await async_ping_device(hass, device.id)
    ping.assert_not_awaited()


@pytest.mark.parametrize("answers", [True, False])
async def test_a_zwave_node_gets_zwave_js_s_ping(hass: HomeAssistant, answers: bool) -> None:
    device = _device(hass, _owner(hass, "zwave_js"), "lock", url="http://192.168.1.9")
    node = MagicMock()
    node.async_ping = AsyncMock(return_value=answers)
    with (
        patch(ZWAVE_NODE, return_value=node),
        patch(PING_ADDRESS, AsyncMock(return_value=True)) as ping,
    ):
        assert await async_ping_device(hass, device.id) is answers
    ping.assert_not_awaited()


async def test_a_ping_that_fails_unexpectedly_is_no_answer_and_a_warning(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    """A bug must not pass for a device that did not answer."""
    device = _device(hass, _owner(hass), "sensor", url="http://192.168.1.50")
    with patch(PING_ADDRESS, AsyncMock(side_effect=RuntimeError("boom"))):
        assert not await async_ping_device(hass, device.id)
    assert "Pinging Sensor failed unexpectedly" in caplog.text


class FailedZWaveCommand(Exception):
    """Stands in for the Z-Wave JS client library's own error."""


FailedZWaveCommand.__module__ = "zwave_js_server.exceptions"


async def test_a_node_z_wave_js_cannot_ping_is_no_answer(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    device = _device(hass, _owner(hass, "zwave_js"), "lock")
    node = MagicMock()
    node.async_ping = AsyncMock(side_effect=FailedZWaveCommand("not connected"))
    with patch(ZWAVE_NODE, return_value=node):
        assert not await async_ping_device(hass, device.id)
    assert "unexpectedly" not in caplog.text


# -- in the coordinator -------------------------------------------------------


async def _set_up(
    hass: HomeAssistant, config_entry: MockConfigEntry, **options: object
) -> tuple[PulseCheckCoordinator, dr.DeviceEntry]:
    device = _device(hass, _owner(hass), "sensor", url="http://192.168.1.50")
    hass.config_entries.async_update_entry(config_entry, options=options)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    coordinator: PulseCheckCoordinator = config_entry.runtime_data
    return coordinator, device


async def _later(
    hass: HomeAssistant,
    coordinator: PulseCheckCoordinator,
    freezer: FrozenDateTimeFactory,
    hours: float,
) -> None:
    freezer.tick(timedelta(hours=hours))
    await coordinator.async_refresh()
    await hass.async_block_till_done()


async def test_a_device_that_answers_is_not_quiet(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    coordinator, device = await _set_up(hass, config_entry)
    with patch(PING_ADDRESS, AsyncMock(return_value=True)) as ping:
        await _later(hass, coordinator, freezer, 23)
        ping.assert_not_awaited()  # only when the timer runs out

        await _later(hass, coordinator, freezer, 2)
        health = coordinator.data.by_id[device.id]
        assert not health.is_quiet
        # Heard from at the ping (to the millisecond, as the core keeps time).
        assert health.last_heard is not None
        assert abs(health.last_heard - coordinator.data.computed_at) < timedelta(milliseconds=1)
        assert ping.await_count == 1

        # Its timer started again: asked again a day later, not before.
        await _later(hass, coordinator, freezer, 23)
        assert ping.await_count == 1
        await _later(hass, coordinator, freezer, 2)
        assert ping.await_count == 2
        assert not coordinator.data.by_id[device.id].is_quiet


async def test_a_device_that_stays_silent_is_quiet_and_asked_once(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    coordinator, device = await _set_up(hass, config_entry)
    with patch(PING_ADDRESS, AsyncMock(return_value=False)) as ping:
        await _later(hass, coordinator, freezer, 25)
        assert coordinator.data.by_id[device.id].is_quiet
        for _ in range(3):
            await _later(hass, coordinator, freezer, 1)
        assert ping.await_count == 1

        # Heard from again, then silent for another day: asked again.
        hass.states.async_set("sensor.sensor_battery", "79", BATTERY)
        await _later(hass, coordinator, freezer, 0.1)
        assert not coordinator.data.by_id[device.id].is_quiet
        await _later(hass, coordinator, freezer, 25)
        assert coordinator.data.by_id[device.id].is_quiet
        assert ping.await_count == 2


async def test_nothing_is_asked_when_turned_off(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    coordinator, device = await _set_up(hass, config_entry, **{CONF_PING_QUIET: False})
    with patch(PING_ADDRESS, AsyncMock(return_value=True)) as ping:
        await _later(hass, coordinator, freezer, 25)
    assert coordinator.data.by_id[device.id].is_quiet
    ping.assert_not_awaited()


async def test_only_a_few_devices_are_asked_at_once(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """After an outage many devices can run out of time together."""
    for number in range(MAX_CONCURRENT_PINGS + 5):
        _device(hass, _owner(hass), f"sensor{number}")
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    coordinator: PulseCheckCoordinator = config_entry.runtime_data
    running = 0
    most = 0
    asked = 0

    async def ping(_hass: HomeAssistant, _device_id: str) -> bool:
        nonlocal running, most, asked
        running += 1
        asked += 1
        most = max(most, running)
        await asyncio.sleep(0)
        running -= 1
        return False

    with patch("custom_components.pulse_check.coordinator.async_ping_device", ping):
        await _later(hass, coordinator, freezer, 25)
    assert asked == MAX_CONCURRENT_PINGS + 5
    assert most == MAX_CONCURRENT_PINGS


async def test_the_entry_address_comes_before_an_entitys(hass: HomeAssistant) -> None:
    device = _device(hass, _owner(hass, "shelly", host="192.168.1.60"), "plant")
    er.async_get(hass).async_get_or_create(
        "sensor", "shelly", "plant_ip", suggested_object_id="plant_ip", device_id=device.id
    )
    hass.states.async_set("sensor.plant_ip", "10.0.0.7")
    assert device_address(hass, device) == "192.168.1.60"


@pytest.mark.parametrize(
    "object_id", ["plant_gateway_ip", "plant_dns_ip_address", "plant_wan_ip", "plant_status"]
)
async def test_another_hosts_address_is_not_the_devices(
    hass: HomeAssistant, object_id: str
) -> None:
    """Pinging the router would always get an answer."""
    device = _device(hass, _owner(hass, "esphome"), "plant")
    er.async_get(hass).async_get_or_create(
        "sensor", "esphome", object_id, suggested_object_id=object_id, device_id=device.id
    )
    hass.states.async_set(f"sensor.{object_id}", "192.168.1.1")
    assert device_address(hass, device) is None


async def test_a_system_that_forbids_pings_says_so_once(
    caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ping, "_warned_no_icmp", False)
    with patch(
        "custom_components.pulse_check.ping.async_ping",
        AsyncMock(side_effect=SocketPermissionError(False)),
    ):
        assert not await ping._ping_address("192.168.1.50")
        assert not await ping._ping_address("192.168.1.51")
    assert caplog.text.count("does not allow network pings") == 1


def _issue(hass: HomeAssistant) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, ping.PINGS_NOT_ALLOWED_ISSUE)


async def test_a_blocked_ping_raises_a_repair_that_a_working_one_clears(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ping, "_warned_no_icmp", True)
    device = _device(hass, _owner(hass), "sensor", url="http://192.168.1.50")
    with patch(
        "custom_components.pulse_check.ping.async_ping",
        AsyncMock(side_effect=SocketPermissionError(False)),
    ):
        assert (await ping.async_ask_device(hass, device.id)).outcome == "pings_not_allowed"
    issue = _issue(hass)
    assert issue is not None
    assert issue.translation_key == "pings_not_allowed"
    assert issue.severity is ir.IssueSeverity.WARNING
    assert not issue.is_fixable

    # A device that cannot be asked at all says nothing about permission.
    robot = _device(hass, _owner(hass, "ecovacs"), "robot", url="https://www.ecovacs.com")
    assert (await ping.async_ask_device(hass, robot.id)).outcome == "no_address"
    assert _issue(hass) is not None

    # Silence is still a ping that went out: allowed now.
    with patch(PING_ADDRESS, AsyncMock(return_value=False)):
        assert (await ping.async_ask_device(hass, device.id)).outcome == "no_answer"
    assert _issue(hass) is None


async def test_with_pinging_off_a_refused_ping_raises_no_repair(
    hass: HomeAssistant, config_entry: MockConfigEntry, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The card's button still pings; the repair would only say to turn off what is off."""
    monkeypatch.setattr(ping, "_warned_no_icmp", True)
    _coordinator, device = await _set_up(hass, config_entry, **{CONF_PING_QUIET: False})
    with patch(
        "custom_components.pulse_check.ping.async_ping",
        AsyncMock(side_effect=SocketPermissionError(False)),
    ):
        assert (await ping.async_ask_device(hass, device.id)).outcome == "pings_not_allowed"
    assert _issue(hass) is None


async def test_turning_pinging_off_takes_the_repair_away(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    ir.async_create_issue(
        hass,
        DOMAIN,
        ping.PINGS_NOT_ALLOWED_ISSUE,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ping.PINGS_NOT_ALLOWED_ISSUE,
    )
    await _set_up(hass, config_entry, **{CONF_PING_QUIET: False})
    assert _issue(hass) is None


async def test_the_repair_has_its_text_in_every_language() -> None:
    import json  # noqa: PLC0415
    from pathlib import Path  # noqa: PLC0415

    folder = Path(ping.__file__).parent / "translations"
    for path in folder.glob("*.json"):
        issue = json.loads(path.read_text(encoding="utf-8"))["issues"]["pings_not_allowed"]
        assert issue["title"], path.name
        assert "NET_RAW" in issue["description"], path.name


async def test_a_reload_does_not_ask_again(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """Saving the options reloads Pulse Check; the quiet devices were asked already."""
    coordinator, _device_entry = await _set_up(hass, config_entry)
    with patch(PING_ADDRESS, AsyncMock(return_value=False)) as asked:
        await _later(hass, coordinator, freezer, 25)
        assert asked.await_count == 1
        assert await hass.config_entries.async_reload(config_entry.entry_id)
        await hass.async_block_till_done()
        await _later(hass, config_entry.runtime_data, freezer, 0.1)
    assert asked.await_count == 1


# -- the ping action ----------------------------------------------------------


async def _ping_action(hass: HomeAssistant, device_id: str) -> dict[str, object]:
    response = await hass.services.async_call(
        DOMAIN, "ping", {"device_id": device_id}, blocking=True, return_response=True
    )
    assert response is not None
    return dict(response)


async def test_the_action_says_how_the_device_was_asked(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    _coordinator, device = await _set_up(hass, config_entry)
    with patch(PING_ADDRESS, AsyncMock(return_value=False)):
        assert await _ping_action(hass, device.id) == {
            "answered": False,
            "outcome": "no_answer",
            "method": "network",
            "address": "192.168.1.50",
        }


async def test_an_answer_to_the_action_counts_as_heard(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    coordinator, device = await _set_up(hass, config_entry, **{CONF_PING_QUIET: False})
    await _later(hass, coordinator, freezer, 25)
    assert coordinator.data.by_id[device.id].is_quiet
    with patch(PING_ADDRESS, AsyncMock(return_value=True)):
        assert (await _ping_action(hass, device.id))["answered"] is True
    health = coordinator.data.by_id[device.id]
    assert not health.is_quiet
    assert health.last_heard is not None
    assert abs(health.last_heard - coordinator.data.computed_at) < timedelta(milliseconds=1)


async def test_an_answer_outlasts_a_recompute_already_under_way(
    hass: HomeAssistant, config_entry: MockConfigEntry, freezer: FrozenDateTimeFactory
) -> None:
    """A recompute that began before the answer must not undo it.

    It read "last heard" before the answer came in, and ends after: it used
    to store that older time over the answer's, so the recompute the answer
    asks for, queued behind it, found the device quiet again.
    """
    coordinator, device = await _set_up(hass, config_entry, **{CONF_PING_QUIET: False})
    await _later(hass, coordinator, freezer, 25)
    assert coordinator.data.by_id[device.id].is_quiet

    real = coordinator_module._analyse
    started, release = threading.Event(), threading.Event()
    calls = 0

    def analyse(*args: Any) -> Any:
        nonlocal calls
        calls += 1
        if calls == 1:  # the recompute under way: held until the answer is in
            started.set()
            release.wait(5)
        return real(*args)

    heard_before = coordinator.store.data["heard"].get(device.id)
    with (
        patch.object(coordinator_module, "_analyse", analyse),
        patch(PING_ADDRESS, AsyncMock(return_value=True)),
    ):
        under_way = hass.async_create_task(coordinator.async_refresh())
        assert await hass.async_add_executor_job(started.wait, 5)
        answer = hass.async_create_task(_ping_action(hass, device.id))
        for _ in range(100):
            if coordinator.store.data["heard"].get(device.id) != heard_before:
                break
            await asyncio.sleep(0)
        # Give the answer's own recompute every chance to run.
        for _ in range(100):
            await asyncio.sleep(0)
        release.set()
        await under_way
        assert (await answer)["answered"] is True
        await hass.async_block_till_done()

    assert not coordinator.data.by_id[device.id].is_quiet
    assert coordinator.store.data["heard"][device.id] != heard_before


async def test_the_action_says_why_a_device_cannot_be_asked(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    await _set_up(hass, config_entry)
    robot = _device(hass, _owner(hass, "ecovacs"), "robot", url="https://www.ecovacs.com")
    assert await _ping_action(hass, robot.id) == {
        "answered": False,
        "outcome": "no_address",
        "method": "none",
        "address": None,
    }


async def test_the_action_says_when_the_system_forbids_pings(
    hass: HomeAssistant, config_entry: MockConfigEntry, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(ping, "_warned_no_icmp", True)
    _coordinator, device = await _set_up(hass, config_entry)
    with patch(
        "custom_components.pulse_check.ping.async_ping",
        AsyncMock(side_effect=SocketPermissionError(False)),
    ):
        assert (await _ping_action(hass, device.id))["outcome"] == "pings_not_allowed"


async def test_the_action_refuses_what_is_not_a_device(
    hass: HomeAssistant, config_entry: MockConfigEntry
) -> None:
    await _set_up(hass, config_entry)
    with pytest.raises(ServiceValidationError):
        await _ping_action(hass, "sensor.sensor_battery")
