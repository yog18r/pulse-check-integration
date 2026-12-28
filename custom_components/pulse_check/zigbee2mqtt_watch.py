"""Telling the user when Zigbee2MQTT does not report offline devices.

With its availability feature off (the default), Zigbee2MQTT never marks
a device unavailable: one that has died keeps its last state for ever.
Pulse Check can then only find it once it has been silent long enough to
be quiet, a day by default, and a mains device not at all (only battery
devices can be quiet by default). With the feature on, Zigbee2MQTT pings
mains devices itself and marks battery devices unavailable after a day
without a message, and Pulse Check shows them offline.

Zigbee2MQTT publishes its settings, retained, on `<base topic>/bridge/info`.
Pulse Check reads `availability` from it and raises a repair issue for a
bridge that has it off, removed again once it is on. Nothing happens
without MQTT; nothing is sent to Zigbee2MQTT.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import logging
from typing import TYPE_CHECKING

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import issue_registry as ir

from .const import DOMAIN

if TYPE_CHECKING:
    from homeassistant.components.mqtt.models import ReceiveMessage
    from homeassistant.config_entries import ConfigEntry

_LOGGER = logging.getLogger(__name__)

# Zigbee2MQTT's base topic is `zigbee2mqtt` unless set otherwise; one or two
# levels covers that and the likes of `home/zigbee2mqtt`.
INFO_TOPICS = ("+/bridge/info", "+/+/bridge/info")
INFO_SUFFIX = "/bridge/info"
ISSUE_PREFIX = "z2m_availability_off_"
_DOCS = "https://www.zigbee2mqtt.io/guide/configuration/device-availability.html"


def availability_enabled(info: object) -> bool | None:
    """Whether a bridge/info payload says availability is on; None when it cannot tell.

    Zigbee2MQTT 2.x sends `availability: {enabled: ...}`. 1.x took
    `availability: true` or an object of options, which meant on, and left
    it out when off. A message without Zigbee2MQTT's `coordinator` is
    another program's that happens to use the same topic.
    """
    if not isinstance(info, dict) or "coordinator" not in info:
        return None
    config = info.get("config")
    if not isinstance(config, dict):
        return None
    value = config.get("availability")
    if isinstance(value, bool):
        return value
    if isinstance(value, dict):
        enabled = value.get("enabled")
        return enabled if isinstance(enabled, bool) else True
    return False if value is None else None


def issue_id(base_topic: str) -> str:
    """The repair issue for one bridge."""
    return ISSUE_PREFIX + hashlib.sha256(base_topic.encode()).hexdigest()[:12]


@callback
def handle_bridge_info(hass: HomeAssistant, topic: str, payload: object) -> None:
    """Raise or clear the repair for the bridge that published `payload`."""
    if not topic.endswith(INFO_SUFFIX):
        return
    base_topic = topic.removesuffix(INFO_SUFFIX)
    try:
        info = json.loads(payload) if isinstance(payload, str | bytes) else None
    except ValueError:
        return
    enabled = availability_enabled(info)
    if enabled is None:
        return
    if enabled:
        ir.async_delete_issue(hass, DOMAIN, issue_id(base_topic))
        return
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id(base_topic),
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="z2m_availability_off",
        translation_placeholders={"base_topic": base_topic},
        learn_more_url=_DOCS,
    )


async def async_watch_zigbee2mqtt(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Follow every Zigbee2MQTT bridge's settings, while the entry is loaded.

    Only when MQTT is set up (an after-dependency, so it is set up first),
    which also means its code is imported already: MQTT is an optional
    part of Home Assistant, and importing it here would block.
    """
    if "mqtt" not in hass.config.components:
        return
    mqtt = importlib.import_module("homeassistant.components.mqtt")
    if not await mqtt.async_wait_for_mqtt_client(hass):
        _LOGGER.debug("MQTT is not available; not checking Zigbee2MQTT's settings")
        return

    @callback
    def message(msg: ReceiveMessage) -> None:
        handle_bridge_info(hass, msg.topic, msg.payload)

    for topic in INFO_TOPICS:
        entry.async_on_unload(await mqtt.async_subscribe(hass, topic, message))
