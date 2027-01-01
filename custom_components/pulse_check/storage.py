"""Persistent state: per-device settings, snoozes, notification state, history.

Home Assistant's `Store` writes a JSON file under `.storage/` and loads it
back on start. Everything the user tells Pulse Check (snooze this, that
device takes two AAs, notify me weekly about blinds) lives here, shared
by every browser and every card, and survives restarts.

The file holds one dict with a few top-level sections. Writes are
delayed by a couple of seconds so a burst of changes costs one save.

Nothing in it grows without end: each device keeps its most recent
replacements and cycles only, and what was kept for a device or entity
that has left Home Assistant is dropped a week after it went (`prune`).

What is loaded is checked first (`normalise`): a record that cannot be
read is left out with a warning, so a damaged file never stops the
integration starting.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any

from homeassistant.helpers.storage import Store

from .const import DOMAIN, MAX_QUIET_HOURS
from .core.models import as_utc, to_iso

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Mapping

    from homeassistant.core import HomeAssistant

STORAGE_VERSION = 1
# 2 (0.2.14): `rechargeable: false` means "replaceable" rather than "not set".
STORAGE_MINOR_VERSION = 2
STORAGE_KEY = f"{DOMAIN}.data"
# The one store for this run of Home Assistant (see `shared_store`).
DATA_STORE = f"{DOMAIN}_store"
SAVE_DELAY_SECONDS = 2.0

# Per-device settings the core understands, plus the notification policy.
DEVICE_SETTING_KEYS = (
    "name",
    "area",
    "quiet_threshold_hours",
    "battery_type",
    "battery_count",
    "rechargeable",
    "notify_policy",
    # Only the card uses this one: its sparkline window for the device.
    "sparkline_days",
    "battery_warning",
    "battery_critical",
)

# Replacements and cycles kept per device, newest last. A phone charged
# every day records one a day; this keeps over six months of them.
MAX_HISTORY_RECORDS = 200
# What is kept for a device or entity that has left Home Assistant is
# dropped once it has been gone this long. A week rides out an integration
# that fails to start for a few days without losing a battery's history.
PRUNE_AFTER = timedelta(days=7)
# Sections keyed by device id that `prune` looks after. Notification state
# and last levels are already dropped by their owners as soon as a device
# is no longer watched; per-device settings stay until the user clears them.
_PRUNED_SECTIONS = ("history", "snoozes", "heard", "charging")
# Last heard changes with nearly every update; it is written at most this
# often (and when Home Assistant stops), not every minute.
HEARD_SAVE_EVERY = timedelta(minutes=15)


def stored_rechargeable(settings: Mapping[str, Any]) -> bool | None:
    """The charged-or-replaced setting: True, False, or None to detect it."""
    value = settings.get("rechargeable")
    return value if isinstance(value, bool) else None


def trim_history(entry: dict[str, Any]) -> bool:
    """Keep a device's newest replacements and cycles only. True when it dropped any."""
    trimmed = False
    for key in ("events", "cycles"):
        records = entry.get(key)
        if isinstance(records, list) and len(records) > MAX_HISTORY_RECORDS:
            del records[:-MAX_HISTORY_RECORDS]
            trimmed = True
    return trimmed


class _Store(Store[dict[str, Any]]):
    """The store, with the migrations between minor versions."""

    async def _async_migrate_func(
        self, old_major_version: int, old_minor_version: int, old_data: dict[str, Any]
    ) -> dict[str, Any]:
        if old_minor_version < 2:
            # Before 0.2.14 an unticked "rechargeable" could be saved as
            # false and meant "not set"; false now means "replaceable".
            for settings in (old_data.get("device_settings") or {}).values():
                if settings.get("rechargeable") is False:
                    del settings["rechargeable"]
        return old_data


_LOGGER = logging.getLogger(__name__)
# Sections whose values are each an ISO timestamp.
_TIMESTAMP_SECTIONS = ("snoozes", "gone", "heard", "digests")


def _is_timestamp(value: object) -> bool:
    if not isinstance(value, str):
        return False
    try:
        as_utc(datetime.fromisoformat(value))
    except TypeError, ValueError:
        return False
    return True


def _usable_history(entry: object) -> dict[str, Any] | None:
    """A device's replacement history with its unreadable events left out."""
    if not isinstance(entry, dict):
        return None
    events = entry.get("events")
    cycles = entry.get("cycles")
    return {
        **entry,
        "events": [
            e
            for e in (events if isinstance(events, list) else [])
            if isinstance(e, dict) and _is_timestamp(e.get("at"))
        ],
        "cycles": [c for c in (cycles if isinstance(cycles, list) else []) if isinstance(c, dict)],
    }


def _usable_levels(record: dict[str, Any]) -> bool:
    """A device's observed battery record, with readable times where it has them."""
    for key in ("charging_seen_at", "sudden_drop_at"):
        if record.get(key) is not None and not _is_timestamp(record[key]):
            return False
    jump = record.get("jump")
    return jump is None or (
        isinstance(jump, dict)
        and _is_timestamp(jump.get("at"))
        and isinstance(jump.get("from"), int | float)
    )


def _usable_notify(record: object) -> bool:
    """One issue's notification state, with readable times."""
    if not isinstance(record, dict) or not _is_timestamp(record.get("since")):
        return False
    for key in ("notified_at", "retry_at"):
        if record.get(key) is not None and not _is_timestamp(record[key]):
            return False
    held = record.get("held")
    return held is None or (
        isinstance(held, dict)
        and _is_timestamp(held.get("at"))
        and isinstance(held.get("integration"), str)
        and (held.get("retry_at") is None or _is_timestamp(held["retry_at"]))
    )


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _usable_charging(mark: object) -> bool:
    """A charging mark says when it was made; its levels are numbers or unknown."""
    return (
        isinstance(mark, dict)
        and _is_timestamp(mark.get("at"))
        and all(mark.get(key) is None or _is_number(mark.get(key)) for key in ("from", "peak"))
        and (mark.get("peak_at") is None or _is_timestamp(mark.get("peak_at")))
    )


def normalise(loaded: Mapping[str, Any]) -> dict[str, Any]:
    """The stored data with anything unreadable left out, record by record.

    Pulse Check writes the file itself, so this only matters after a hand
    edit or a damaged disk. One bad record (a snooze that is not a time, a
    device's settings that are not a mapping) then costs that record, not
    the whole integration failing to start.
    """
    data = _empty()
    dropped = 0
    for section, default in data.items():
        value = loaded.get(section, default)
        if not isinstance(value, dict):
            dropped += 1
            continue
        data[section] = value
    for section in _TIMESTAMP_SECTIONS:
        good = {k: v for k, v in data[section].items() if _is_timestamp(v)}
        dropped += len(data[section]) - len(good)
        data[section] = good
    for section in ("device_settings", "notify", "levels"):
        good = {k: v for k, v in data[section].items() if isinstance(v, dict)}
        dropped += len(data[section]) - len(good)
        data[section] = good
    # Levels are derived again from the next readings, so a bad one goes whole.
    good = {k: v for k, v in data["levels"].items() if _usable_levels(v)}
    dropped += len(data["levels"]) - len(good)
    data["levels"] = good
    for device_id, issues in list(data["notify"].items()):
        good = {k: v for k, v in issues.items() if _usable_notify(v)}
        dropped += len(issues) - len(good)
        data["notify"][device_id] = good
    for settings in data["device_settings"].values():
        hours = settings.get("quiet_threshold_hours")
        if hours is not None and not (
            isinstance(hours, int | float) and 0 < hours <= MAX_QUIET_HOURS
        ):
            del settings["quiet_threshold_hours"]
            dropped += 1
    history: dict[str, Any] = {}
    for device_id, entry in data["history"].items():
        usable = _usable_history(entry)
        if usable is None or usable != entry:
            dropped += 1
        if usable is not None:
            history[device_id] = usable
    data["history"] = history
    good = {k: v for k, v in data["charging"].items() if _usable_charging(v)}
    dropped += len(data["charging"]) - len(good)
    data["charging"] = good
    # A maintenance window that does not say when it ends is no window.
    window = data["maintenance"]
    if window and not (
        _is_timestamp(window.get("until")) and _is_timestamp(window.get("started_at"))
    ):
        data["maintenance"] = {}
        dropped += 1
    # Sections from a newer version are kept for it.
    data.update({k: v for k, v in loaded.items() if k not in data})
    if dropped:
        _LOGGER.warning("Left out %d unreadable records of Pulse Check's saved data", dropped)
    return data


def _empty() -> dict[str, Any]:
    return {
        "device_settings": {},  # device id -> settings dict
        "snoozes": {},  # device id -> ISO timestamp the snooze ends
        "notify": {},  # device id -> issue key -> notification state
        "digests": {},  # "daily" / "weekly" -> ISO timestamp last judged
        "history": {},  # device id -> replacement history (phase 4)
        "levels": {},  # device id -> last observed battery level (phase 4)
        "maintenance": {},  # empty, or the maintenance window (see `start_maintenance`)
        "gone": {},  # device id -> ISO timestamp it was first found missing (see `prune`)
        "heard": {},  # device id -> ISO timestamp it was last heard from (see `note_heard`)
        "charging": {},  # device id -> the user's "charging now" mark (see core/charging.py)
    }


def shared_store(hass: HomeAssistant) -> PulseCheckStore:
    """The store, one per run of Home Assistant, kept across reloads.

    Saving the options reloads Pulse Check. Work the old setup had under way
    (a message being retried, a refresh finishing) can still save after the
    unload. With a store of its own per setup, that late save would write
    the old setup's data over the file the new one had just read, and the
    new one would never see it. With one store, it lands in the data the
    new setup is using.
    """
    store: PulseCheckStore | None = hass.data.get(DATA_STORE)
    if store is None:
        store = hass.data[DATA_STORE] = PulseCheckStore(hass)
    return store


class PulseCheckStore:
    """The integration's saved state, with small typed accessors."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Create the store; nothing is read until `async_load`."""
        self._store: Store[dict[str, Any]] = _Store(
            hass, STORAGE_VERSION, STORAGE_KEY, minor_version=STORAGE_MINOR_VERSION
        )
        self.data: dict[str, Any] = _empty()
        self._loaded = False
        # Last heard changed since it was last written, and when that was.
        self._heard_dirty = False
        self._heard_saved: datetime | None = None

    async def async_load(self) -> None:
        """Read the file, keeping defaults for any section it lacks.

        Once only: after that, what is in memory is the newest there is.
        """
        if self._loaded:
            return
        loaded = await self._store.async_load()
        if loaded:
            self.data = normalise(loaded)
        self._loaded = True

    def async_save(self) -> None:
        """Write soon (delayed and coalesced)."""
        self._store.async_delay_save(lambda: self.data, SAVE_DELAY_SECONDS)

    async def async_save_now(self) -> None:
        """Write at once. On unload, so the next load (a reload) reads every change."""
        await self._store.async_save(self.data)

    async def async_remove(self) -> None:
        """Delete the file, when the integration is removed."""
        await self._store.async_remove()

    # -- per-device settings -------------------------------------------------

    @property
    def device_settings(self) -> dict[str, dict[str, Any]]:
        """Every device's settings, keyed by device id."""
        return self.data["device_settings"]  # type: ignore[no-any-return]

    def update_device_settings(self, device_id: str, updates: Mapping[str, Any]) -> None:
        """Merge new values in. A `None` or empty value removes that setting."""
        current = dict(self.device_settings.get(device_id, {}))
        for key, value in updates.items():
            if key not in DEVICE_SETTING_KEYS:
                continue
            if value is None or value == "":
                current.pop(key, None)
            else:
                current[key] = value
        if current:
            self.device_settings[device_id] = current
        else:
            self.device_settings.pop(device_id, None)
        self.async_save()

    # -- snoozes -------------------------------------------------------------

    def snoozes(self, now: datetime) -> dict[str, datetime]:
        """Active snoozes as device id -> end time. Expired ones are dropped."""
        active: dict[str, datetime] = {}
        expired: list[str] = []
        for device_id, iso in self.data["snoozes"].items():
            until = as_utc(datetime.fromisoformat(iso))
            if until > as_utc(now):
                active[device_id] = until
            else:
                expired.append(device_id)
        for device_id in expired:
            del self.data["snoozes"][device_id]
        if expired:
            self.async_save()
        return active

    def snooze(self, device_id: str, until: datetime) -> None:
        """Mute a device until the given time."""
        self.data["snoozes"][device_id] = to_iso(until)
        self.async_save()

    def unsnooze(self, device_id: str) -> bool:
        """Lift a snooze. Returns False if there was none."""
        removed = self.data["snoozes"].pop(device_id, None) is not None
        if removed:
            self.async_save()
        return removed

    # -- maintenance mode ----------------------------------------------------

    @property
    def maintenance(self) -> dict[str, Any]:
        """The maintenance window, or an empty dict when there is none.

        `started_at` and `until` are ISO timestamps; `known` maps each
        device id to the issues it already had, confirmed, when the window
        began. The record outlives `until` until the notifier has sent its
        summary, so a window that ends while Home Assistant is off is still
        summarised after the next start.
        """
        return self.data["maintenance"]  # type: ignore[no-any-return]

    @property
    def maintenance_until(self) -> datetime | None:
        """When the maintenance window ends, if there is one."""
        until = self.maintenance.get("until")
        return as_utc(datetime.fromisoformat(until)) if until else None

    def in_maintenance(self, now: datetime) -> bool:
        """True while a maintenance window is open."""
        until = self.maintenance_until
        return until is not None and as_utc(now) < until

    def start_maintenance(self, now: datetime, until: datetime) -> None:
        """Open a window until the given time, or move the end of an open one.

        Extending keeps the original start and the issues known then, so the
        summary at the end still covers everything since the work began.
        """
        if self.maintenance:
            self.maintenance["until"] = to_iso(until)
        else:
            known = {
                device_id: sorted(
                    key for key, record in records.items() if record.get("confirmed", True)
                )
                for device_id, records in self.notify.items()
            }
            self.data["maintenance"] = {
                "started_at": to_iso(now),
                "until": to_iso(until),
                "known": {device_id: keys for device_id, keys in known.items() if keys},
            }
        self.async_save()

    def end_maintenance(self, now: datetime) -> bool:
        """End an open window now. Returns False if there was none."""
        if not self.maintenance:
            return False
        self.maintenance["until"] = to_iso(now)
        self.async_save()
        return True

    def clear_maintenance(self) -> None:
        """Forget the window, once its summary has been dealt with."""
        self.data["maintenance"] = {}
        self.async_save()

    # -- other sections, used by the notifier and history tracking -----------

    @property
    def notify(self) -> dict[str, dict[str, Any]]:
        """Notification state per device (see notify.py)."""
        return self.data["notify"]  # type: ignore[no-any-return]

    @property
    def digests(self) -> dict[str, str]:
        """When each digest was last judged: sent, or found to have nothing to say."""
        return self.data["digests"]  # type: ignore[no-any-return]

    @property
    def history(self) -> dict[str, dict[str, Any]]:
        """Replacement and charge history per device (see replacements.py)."""
        return self.data["history"]  # type: ignore[no-any-return]

    @property
    def levels(self) -> dict[str, Any]:
        """Last observed battery level per device, for auto-detection."""
        return self.data["levels"]  # type: ignore[no-any-return]

    # -- last heard ----------------------------------------------------------

    def last_heard(self) -> dict[str, datetime]:
        """When each device was last heard from, as remembered across restarts."""
        out: dict[str, datetime] = {}
        for device_id, iso in self.data["heard"].items():
            try:
                out[device_id] = as_utc(datetime.fromisoformat(iso))
            except TypeError, ValueError:
                continue
        return out

    def note_heard(self, heard: Iterable[tuple[str, datetime | None]], now: datetime) -> None:
        """Remember when each device was last heard from.

        Home Assistant gives every unavailable entity a fresh timestamp at a
        restart, so a device that was already offline would otherwise read
        "last heard just now". Written at most every `HEARD_SAVE_EVERY`.

        A time only moves forward: a recompute that read the store before a
        device answered a ping must not write the older time back over the
        answer. One in the future (the clock was wrong) may be corrected.
        """
        stored: dict[str, str] = self.data["heard"]
        for device_id, moment in heard:
            if moment is None:
                continue
            iso = to_iso(moment)
            previous = stored.get(device_id)
            if previous == iso:
                continue
            if previous is not None:
                try:
                    known = as_utc(datetime.fromisoformat(previous))
                except TypeError, ValueError:
                    known = None
                if known is not None and as_utc(moment) < known <= as_utc(now):
                    continue
            stored[device_id] = iso
            self._heard_dirty = True
        if self._heard_dirty and (
            self._heard_saved is None or now - self._heard_saved >= HEARD_SAVE_EVERY
        ):
            self._heard_dirty = False
            self._heard_saved = now
            self.async_save()

    # -- charging marks ------------------------------------------------------

    @property
    def charging(self) -> dict[str, dict[str, Any]]:
        """Devices the user has marked as charging, with each mark (see core/charging.py)."""
        return self.data["charging"]  # type: ignore[no-any-return]

    def mark_charging(self, device_id: str, mark: dict[str, Any]) -> None:
        """Mark a device as charging, or replace its mark."""
        self.data["charging"][device_id] = mark
        self.async_save()

    def end_charging(self, device_id: str) -> bool:
        """End a device's charging mark. False when it had none."""
        removed = self.data["charging"].pop(device_id, None) is not None
        if removed:
            self.async_save()
        return removed

    # -- housekeeping --------------------------------------------------------

    def prune(self, exists: Callable[[str], bool], now: datetime) -> bool:
        """Drop what is kept for devices and entities that have left Home Assistant.

        `exists` says whether an id still names a device or an entity. One
        that does not is noted with the time it was first missed, and its
        history and snooze are dropped once it has stayed missing for
        `PRUNE_AFTER`; one that comes back in the meantime keeps everything.
        Over-long histories are trimmed on the way. True when anything changed.
        """
        gone: dict[str, str] = self.data["gone"]
        ids = {device_id for section in _PRUNED_SECTIONS for device_id in self.data[section]}
        changed = False
        for device_id in ids:
            if exists(device_id):
                changed |= gone.pop(device_id, None) is not None
                continue
            since = gone.setdefault(device_id, to_iso(now))
            changed |= since == to_iso(now)
            if as_utc(now) - as_utc(datetime.fromisoformat(since)) >= PRUNE_AFTER:
                for section in _PRUNED_SECTIONS:
                    self.data[section].pop(device_id, None)
                del gone[device_id]
                changed = True
        for device_id in [d for d in gone if d not in ids]:
            del gone[device_id]
            changed = True
        for entry in self.history.values():
            changed |= trim_history(entry)
        if changed:
            self.async_save()
        return changed
