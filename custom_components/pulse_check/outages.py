"""Telling an integration that is down from devices that are.

When an integration fails to start, or its hub or cloud goes away, all of
its devices go offline together. One line saying so ("Shelly failed to
start: could not connect") says more than a dozen saying each device is
offline, and points at what to fix. An outage is one config entry that is
either:

- failed: Home Assistant could not set it up (`setup_error`,
  `migration_error`) or keeps trying to (`setup_retry`), with the reason
  it gives, while at least one of its devices is offline;
- unreachable: set up, yet every one of its devices is offline, with at
  least `ALL_OFFLINE_MIN` of them, so it is not a couple of devices that
  happen to be off at the same time.

Each device belongs to the config entry most of its entities come from.
Disabled entries are left alone: their devices are disabled too.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.loader import IntegrationNotLoaded, async_get_loaded_integration

if TYPE_CHECKING:
    from .core.models import DeviceHealth

OutageKind = Literal["failed", "retrying", "unreachable"]

# Fewer devices than this all offline at once can be chance: two plugs on
# one switched socket. This many, from one entry, is the entry.
ALL_OFFLINE_MIN = 3
# A reason is an exception's text: keep its first line, and not all of it.
REASON_MAX = 200

_FAILED_STATES = {
    ConfigEntryState.SETUP_ERROR: "failed",
    ConfigEntryState.MIGRATION_ERROR: "failed",
    ConfigEntryState.SETUP_RETRY: "retrying",
}


@dataclass(frozen=True, slots=True)
class Outage:
    """One config entry whose devices are offline because of it."""

    entry_id: str
    domain: str
    # The integration's name ("Shelly") and the entry's own title ("Living room").
    integration: str
    title: str
    kind: OutageKind
    # What Home Assistant says went wrong, for a failed entry, when it says.
    reason: str | None
    # Its devices that are offline, the ones the outage explains.
    device_ids: tuple[str, ...]

    def to_dict(self) -> dict[str, Any]:
        """The card's shape."""
        return {
            "entryId": self.entry_id,
            "domain": self.domain,
            "integration": self.integration,
            "title": self.title,
            "kind": self.kind,
            "reason": self.reason,
            "deviceIds": list(self.device_ids),
        }


def short_reason(reason: str | None) -> str | None:
    """The first line of a reason, cut to `REASON_MAX`; None when there is nothing to say."""
    if not reason:
        return None
    line = reason.strip().splitlines()[0].strip() if reason.strip() else ""
    if not line:
        return None
    return line if len(line) <= REASON_MAX else line[: REASON_MAX - 1].rstrip() + "…"


@callback
def integration_name(hass: HomeAssistant, domain: str) -> str:
    """The integration's own name ("UniFi Network"), or its domain."""
    try:
        return async_get_loaded_integration(hass, domain).name
    except IntegrationNotLoaded:
        return domain


@callback
def find_outages(hass: HomeAssistant, devices: list[DeviceHealth]) -> list[Outage]:
    """The config entries behind offline devices, in the order of their titles."""
    registry = er.async_get(hass)
    by_entry: dict[str, list[DeviceHealth]] = {}
    for device in devices:
        entries = Counter(
            registered.config_entry_id
            for entity_id in device.entity_ids
            if (registered := registry.async_get(entity_id)) is not None
            and registered.config_entry_id is not None
        )
        if entries:
            by_entry.setdefault(entries.most_common(1)[0][0], []).append(device)

    outages: list[Outage] = []
    for entry_id, members in by_entry.items():
        offline = tuple(device.device_id for device in members if device.is_offline)
        if not offline:
            continue
        entry = hass.config_entries.async_get_entry(entry_id)
        if entry is None or entry.disabled_by is not None:
            continue
        kind: OutageKind
        if entry.state in _FAILED_STATES:
            kind = _FAILED_STATES[entry.state]  # type: ignore[assignment]
        elif (
            entry.state is ConfigEntryState.LOADED
            and len(members) >= ALL_OFFLINE_MIN
            and len(offline) == len(members)
        ):
            kind = "unreachable"
        else:
            continue
        outages.append(
            Outage(
                entry_id=entry_id,
                domain=entry.domain,
                integration=integration_name(hass, entry.domain),
                title=entry.title,
                kind=kind,
                reason=short_reason(entry.reason) if kind != "unreachable" else None,
                device_ids=offline,
            )
        )
    return sorted(outages, key=lambda outage: (outage.integration.lower(), outage.title.lower()))
