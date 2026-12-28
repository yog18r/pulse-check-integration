/**
 * The integration's data: the websocket subscription, battery history and
 * the services the card calls.
 *
 * The Pulse Check integration (github.com/yog18r/pulse-check-integration)
 * registers two websocket commands:
 *
 *   pulse_check/subscribe   streams a full `Snapshot` now and after every
 *                           recompute (about 10 s after a relevant change,
 *                           and at least every 5 minutes)
 *   pulse_check/history     sparkline points for one battery over N days
 *   pulse_check/histories   the same for many batteries in one request
 *
 * and the services `pulse_check.snooze`, `unsnooze`, `mark_replaced`,
 * `mark_charged` and `undo_mark`. Per-device settings are edited in the
 * integration's own Configure dialog; the card only reads them.
 *
 * Everything that arrives is parsed defensively: the payload comes from
 * outside, so a malformed entry is skipped rather than crashing the card.
 */
import {
  EMPTY_ACTIONS,
  type ActionItem,
  type ActionList,
  type ShoppingLine,
} from '../core/actions';
import { isDeviceType } from '../core/deviceType';
import type { BatteryHistory, DrainPoint } from '../core/drain';
import { EMPTY_SUMMARY, type Summary } from '../core/summarise';
import type { Thresholds } from '../core/thresholds';
import type {
  BatteryReading,
  DeviceHealth,
  EnhancerExtra,
  Estimate,
  HassLike,
  Severity,
  UnavailablePart,
  UnsubscribeFunc,
} from '../core/types';

/** Per-device settings as stored by the integration (`set_device_settings`). */
export interface DeviceSettings {
  name?: string;
  area?: string;
  quiet_threshold_hours?: number;
  /** Free text, usually a standard size: "CR2032", "AA", "Built-in rechargeable". */
  battery_type?: string;
  battery_count?: number;
  rechargeable?: boolean;
  notify_policy?: NotifyPolicy;
  /** Sparkline window for this device, in days (1-365). Overrides the card's. */
  sparkline_days?: number;
}

export const NOTIFY_POLICIES = ['instant', 'daily', 'weekly', 'none'] as const;
export type NotifyPolicy = (typeof NOTIFY_POLICIES)[number];

/** The rule inputs the integration used, so the card colours rows the same way. */
export interface RuleConfig extends Thresholds {
  quiet_threshold_hours: number;
  quiet_scope: 'battery' | 'all';
}

/** The kinds of outage: see `outages.py` in the integration. */
export const OUTAGE_KINDS = ['failed', 'retrying', 'unreachable'] as const;
export type OutageKind = (typeof OUTAGE_KINDS)[number];

/** An integration that is down, and the offline devices it explains. */
export interface Outage {
  entryId: string;
  /** The integration's domain, for the link to its page. */
  domain: string;
  /** The integration's name ("Shelly") and the entry's title ("Living room"). */
  integration: string;
  title: string;
  kind: OutageKind;
  /** What Home Assistant says went wrong, when it says. */
  reason?: string;
  deviceIds: string[];
}

/** One `pulse_check/subscribe` event. */
export interface Snapshot {
  devices: DeviceHealth[];
  summary: Summary;
  actions: ActionList;
  config: RuleConfig;
  /** Device id -> settings. Device-less batteries are keyed `entity:<entity_id>`. */
  deviceSettings: Record<string, DeviceSettings>;
  computedAt?: Date;
  /** Set while maintenance mode holds notifications back: when it ends. */
  maintenanceUntil?: Date;
  /** The installed integration's version, to compare with the card's own. */
  version?: string;
  /** Integrations that are down. */
  outages: Outage[];
}

/* ---- small parsers ----------------------------------------------------- */

const SEVERITIES = new Set<string>(['ok', 'warning', 'critical']);
const SOURCES = new Set<string>(['sensor', 'binary', 'attribute']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Longest name, label or model shown, in characters. Names come from other
 * integrations and their devices; React shows any text as text, but one of
 * thousands of characters would still swamp a row.
 */
export const MAX_TEXT = 200;

/** A string to show: `str`, cut to `MAX_TEXT` with an ellipsis. */
function text(value: unknown): string | undefined {
  const found = str(value);
  return found !== undefined && found.length > MAX_TEXT
    ? `${found.slice(0, MAX_TEXT - 1)}…`
    : found;
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function date(value: unknown): Date | undefined {
  if (typeof value !== 'string' || value === '') return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function severity(value: unknown): Severity | undefined {
  return typeof value === 'string' && SEVERITIES.has(value) ? (value as Severity) : undefined;
}

function parseBattery(raw: unknown): BatteryReading | undefined {
  if (!isRecord(raw)) return undefined;
  const source = str(raw.source);
  const entityId = str(raw.entityId);
  if (source === undefined || !SOURCES.has(source) || entityId === undefined) return undefined;
  const battery: BatteryReading = {
    isLow: raw.isLow === true,
    source: source as BatteryReading['source'],
    entityId,
  };
  const level = num(raw.level);
  if (level !== undefined) battery.level = level;
  if (raw.isCharging === true) battery.isCharging = true;
  return battery;
}

function parseExtras(raw: unknown): EnhancerExtra[] {
  if (!Array.isArray(raw)) return [];
  const extras: EnhancerExtra[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const label = text(item.label);
    const value = text(item.value);
    if (label === undefined || value === undefined) continue;
    const extra: EnhancerExtra = { label, value };
    const sev = severity(item.severity);
    if (sev !== undefined) extra.severity = sev;
    extras.push(extra);
  }
  return extras;
}

const CONFIDENCES = new Set<string>(['high', 'medium', 'low']);

/** The integration's `estimate` object, or undefined if it is not usable. */
export function parseEstimate(raw: unknown): Estimate | undefined {
  if (!isRecord(raw)) return undefined;
  const daysLeft = num(raw.daysLeft);
  const basis = str(raw.basis);
  const confidence = str(raw.confidence);
  const kind = raw.kind === 'charge' ? 'charge' : raw.kind === 'replace' ? 'replace' : undefined;
  if (daysLeft === undefined || basis === undefined || !kind) return undefined;
  const estimate: Estimate = {
    daysLeft,
    basis,
    confidence:
      confidence !== undefined && CONFIDENCES.has(confidence)
        ? (confidence as Estimate['confidence'])
        : 'low',
    kind,
  };
  if (raw.openEnded === true) estimate.openEnded = true;
  return estimate;
}

/** One device entry -> DeviceHealth, or undefined if it is not usable. */
export function parseDevice(raw: unknown): DeviceHealth | undefined {
  if (!isRecord(raw)) return undefined;
  const deviceId = str(raw.deviceId);
  const name = text(raw.name);
  const integration = str(raw.integration);
  const sev = severity(raw.severity);
  if (deviceId === undefined || name === undefined || integration === undefined || !sev) {
    return undefined;
  }
  const device: DeviceHealth = {
    deviceId,
    name,
    integration,
    deviceType: isDeviceType(raw.deviceType) ? raw.deviceType : 'other',
    isOffline: raw.isOffline === true,
    isQuiet: raw.isQuiet === true,
    quietThresholdHours: num(raw.quietThresholdHours) ?? 24,
    severity: sev,
    extras: parseExtras(raw.extras),
    entityIds: Array.isArray(raw.entityIds)
      ? raw.entityIds.filter((id): id is string => typeof id === 'string')
      : [],
  };
  if (raw.isNotProvided === true) device.isNotProvided = true;
  if (raw.source === 'service' || raw.source === 'entity') device.source = raw.source;
  const area = text(raw.area);
  if (area !== undefined) device.area = area;
  const manufacturer = text(raw.manufacturer);
  if (manufacturer !== undefined) device.manufacturer = manufacturer;
  const model = text(raw.model);
  if (model !== undefined) device.model = model;
  const battery = parseBattery(raw.battery);
  if (battery) device.battery = battery;
  const lastHeard = date(raw.lastHeard);
  if (lastHeard) device.lastHeard = lastHeard;
  const snoozedUntil = date(raw.snoozedUntil);
  if (snoozedUntil) device.snoozedUntil = snoozedUntil;
  if (snoozedUntil && raw.snoozedIndefinitely === true) device.snoozedIndefinitely = true;
  const daysLeft = num(raw.daysLeft);
  if (daysLeft !== undefined) device.daysLeft = daysLeft;
  const estimate = parseEstimate(raw.estimate);
  if (estimate) device.estimate = estimate;
  const usualLow = num(raw.usualLow);
  if (usualLow !== undefined) device.usualLow = usualLow;
  const batteryWarning = num(raw.batteryWarning);
  if (batteryWarning !== undefined) device.batteryWarning = batteryWarning;
  const batteryCritical = num(raw.batteryCritical);
  if (batteryCritical !== undefined) device.batteryCritical = batteryCritical;
  const batteryKind = str(raw.batteryKind);
  if (batteryKind === 'charged' || batteryKind === 'replaceable' || batteryKind === 'unknown') {
    device.batteryKind = batteryKind;
  }
  const lastReplaced = date(raw.lastReplaced);
  if (lastReplaced) device.lastReplaced = lastReplaced;
  const unusual = text(raw.unusual);
  if (unusual !== undefined) device.unusual = unusual;
  const parts = parseUnavailableParts(raw.unavailableParts);
  if (parts.length > 0) device.unavailableParts = parts;
  return device;
}

/** The integration's `unavailableParts` list; unusable entries are dropped. */
function parseUnavailableParts(raw: unknown): UnavailablePart[] {
  if (!Array.isArray(raw)) return [];
  const parts: UnavailablePart[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const entityId = str(item.entityId);
    if (entityId === undefined) continue;
    parts.push({ entityId, name: text(item.name) ?? entityId });
  }
  return parts;
}

function parseSummary(raw: unknown): Summary {
  if (!isRecord(raw)) return EMPTY_SUMMARY;
  const summary = { ...EMPTY_SUMMARY };
  for (const key of Object.keys(summary) as (keyof Summary)[]) {
    summary[key] = num(raw[key]) ?? 0;
  }
  return summary;
}

function parseActionItem(raw: unknown): ActionItem | undefined {
  if (!isRecord(raw)) return undefined;
  const kind = raw.kind === 'charge' ? 'charge' : raw.kind === 'replace' ? 'replace' : undefined;
  const deviceId = str(raw.deviceId);
  const name = text(raw.name);
  const sev = severity(raw.severity);
  const label = text(raw.label);
  if (!kind || deviceId === undefined || name === undefined || !sev || label === undefined) {
    return undefined;
  }
  return {
    kind,
    deviceId,
    name,
    severity: sev,
    batteryType: text(raw.batteryType) ?? 'Unknown type',
    count: num(raw.count) ?? 1,
    label,
  };
}

function parseActions(raw: unknown): ActionList {
  if (!isRecord(raw)) return EMPTY_ACTIONS;
  const items = (list: unknown) =>
    Array.isArray(list)
      ? list.map(parseActionItem).filter((i): i is ActionItem => i !== undefined)
      : [];
  const shopping: ShoppingLine[] = Array.isArray(raw.shopping)
    ? raw.shopping.flatMap((line: unknown) => {
        if (!isRecord(line)) return [];
        const batteryType = text(line.batteryType);
        if (batteryType === undefined) return [];
        return [{ batteryType, count: num(line.count) ?? 0, devices: num(line.devices) ?? 0 }];
      })
    : [];
  return { replace: items(raw.replace), charge: items(raw.charge), shopping };
}

const DEFAULT_RULES: RuleConfig = {
  battery_warning: 30,
  battery_critical: 15,
  quiet_threshold_hours: 24,
  quiet_scope: 'battery',
};

function parseRules(raw: unknown): RuleConfig {
  if (!isRecord(raw)) return DEFAULT_RULES;
  return {
    battery_warning: num(raw.battery_warning) ?? DEFAULT_RULES.battery_warning,
    battery_critical: num(raw.battery_critical) ?? DEFAULT_RULES.battery_critical,
    quiet_threshold_hours: num(raw.quiet_threshold_hours) ?? DEFAULT_RULES.quiet_threshold_hours,
    quiet_scope: raw.quiet_scope === 'all' ? 'all' : 'battery',
  };
}

export function parseDeviceSettings(raw: unknown): DeviceSettings {
  if (!isRecord(raw)) return {};
  const settings: DeviceSettings = {};
  const name = text(raw.name);
  if (name !== undefined) settings.name = name;
  const area = text(raw.area);
  if (area !== undefined) settings.area = area;
  const quiet = num(raw.quiet_threshold_hours);
  if (quiet !== undefined) settings.quiet_threshold_hours = quiet;
  const type = text(raw.battery_type);
  if (type !== undefined) settings.battery_type = type;
  const count = num(raw.battery_count);
  if (count !== undefined) settings.battery_count = count;
  if (typeof raw.rechargeable === 'boolean') settings.rechargeable = raw.rechargeable;
  const policy = str(raw.notify_policy);
  if (policy !== undefined && (NOTIFY_POLICIES as readonly string[]).includes(policy)) {
    settings.notify_policy = policy as NotifyPolicy;
  }
  const days = num(raw.sparkline_days);
  if (days !== undefined && days >= 1) settings.sparkline_days = Math.floor(days);
  return settings;
}

/** A whole subscription event -> Snapshot. Never throws. */
export function parseSnapshot(raw: unknown): Snapshot {
  const record = isRecord(raw) ? raw : {};
  const devices = Array.isArray(record.devices)
    ? record.devices.map(parseDevice).filter((d): d is DeviceHealth => d !== undefined)
    : [];
  const deviceSettings: Record<string, DeviceSettings> = {};
  if (isRecord(record.device_settings)) {
    for (const [id, value] of Object.entries(record.device_settings)) {
      deviceSettings[id] = parseDeviceSettings(value);
    }
  }
  const snapshot: Snapshot = {
    devices,
    summary: parseSummary(record.summary),
    actions: parseActions(record.actions),
    config: parseRules(record.config),
    deviceSettings,
    outages: Array.isArray(record.outages)
      ? record.outages.map(parseOutage).filter((o): o is Outage => o !== undefined)
      : [],
  };
  const computedAt = date(record.computed_at);
  if (computedAt) snapshot.computedAt = computedAt;
  const maintenanceUntil = date(record.maintenance_until);
  if (maintenanceUntil) snapshot.maintenanceUntil = maintenanceUntil;
  const version = str(record.version);
  if (version !== undefined) snapshot.version = version;
  return snapshot;
}

function parseOutage(raw: unknown): Outage | undefined {
  if (!isRecord(raw)) return undefined;
  const entryId = str(raw.entryId);
  const domain = str(raw.domain);
  const kind = str(raw.kind);
  if (entryId === undefined || domain === undefined) return undefined;
  if (kind === undefined || !(OUTAGE_KINDS as readonly string[]).includes(kind)) return undefined;
  const deviceIds = Array.isArray(raw.deviceIds)
    ? raw.deviceIds.filter((id): id is string => typeof id === 'string')
    : [];
  if (deviceIds.length === 0) return undefined;
  const outage: Outage = {
    entryId,
    domain,
    integration: text(raw.integration) ?? domain,
    title: text(raw.title) ?? '',
    kind: kind as OutageKind,
    deviceIds,
  };
  const reason = text(raw.reason);
  if (reason) outage.reason = reason;
  return outage;
}

/* ---- subscription ------------------------------------------------------ */

/** Why a subscription could not be made. */
export type SubscribeFailure = 'missing' | 'error';

export interface SubscribeHandlers {
  onSnapshot: (snapshot: Snapshot) => void;
  onError: (kind: SubscribeFailure, message: string) => void;
}

/** Error codes HA sends when the integration is not there. */
const MISSING_CODES = new Set(['not_loaded', 'unknown_command']);

function errorKind(err: unknown): [SubscribeFailure, string] {
  if (isRecord(err)) {
    const code = str(err.code);
    const message = str(err.message) ?? code ?? 'subscription failed';
    if (code !== undefined && MISSING_CODES.has(code)) return ['missing', message];
    return ['error', message];
  }
  return ['error', err instanceof Error ? err.message : String(err)];
}

/** Waits before trying again: quick while Home Assistant starts, then every 30 s. */
export const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;

/** True while Home Assistant is still starting and integrations are loading one by one. */
function isStarting(hass: HassLike | undefined): boolean {
  const state = hass?.config?.state;
  return state !== undefined && state !== 'RUNNING';
}

/**
 * Subscribe to the integration's snapshots, and keep the subscription
 * alive. Returns a function that stops it; safe to call at any time.
 *
 * After Home Assistant restarts, the browser reconnects before every
 * integration has loaded. So:
 * - a failed subscribe is tried again, quickly at first and then every
 *   30 seconds, so the card recovers without a page refresh (and finds
 *   the integration once it is installed);
 * - while Home Assistant says it is still starting, "not found" is not
 *   reported: the card keeps saying it is connecting;
 * - after a reconnect the card subscribes again itself. The websocket
 *   library would re-send the subscription once, possibly before Pulse
 *   Check has loaded, and give up silently, leaving stale data on screen.
 *
 * `currentHass` returns the latest `hass`, for its run state.
 */
export function subscribeSnapshots(
  hass: HassLike,
  handlers: SubscribeHandlers,
  currentHass: () => HassLike | undefined = () => hass,
): () => void {
  const connection = hass.connection;
  if (!connection) {
    handlers.onError('error', 'No websocket connection');
    return () => undefined;
  }
  let cancelled = false;
  let unsubscribe: UnsubscribeFunc | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  // Each attempt has a number, so an answer to a superseded one is ignored.
  let attempt = 0;

  const subscribe = () => {
    retry = undefined;
    const mine = ++attempt;
    connection
      .subscribeMessage(
        (message) => {
          if (!cancelled && mine === attempt) handlers.onSnapshot(parseSnapshot(message));
        },
        { type: 'pulse_check/subscribe' },
        { resubscribe: false },
      )
      .then((unsub) => {
        if (cancelled || mine !== attempt) {
          void unsub();
          return;
        }
        unsubscribe = unsub;
        failures = 0;
      })
      .catch((err: unknown) => {
        if (cancelled || mine !== attempt) return;
        if (!isStarting(currentHass())) handlers.onError(...errorKind(err));
        const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)];
        failures += 1;
        retry = setTimeout(subscribe, delay);
      });
  };

  // Back after a restart: the old subscription died with the old server.
  const onReady = () => {
    if (cancelled) return;
    if (retry !== undefined) clearTimeout(retry);
    unsubscribe = undefined;
    failures = 0;
    subscribe();
  };

  connection.addEventListener?.('ready', onReady);
  subscribe();
  return () => {
    cancelled = true;
    if (retry !== undefined) clearTimeout(retry);
    connection.removeEventListener?.('ready', onReady);
    void unsubscribe?.();
  };
}

/* ---- history ----------------------------------------------------------- */

/** One sparkline wanted: a battery entity and how many days back. */
export interface HistoryRequest {
  entityId: string;
  days: number;
}

/** Sparkline points and the estimate from one `pulse_check/history` answer. */
function parseHistory(raw: unknown, days: number): BatteryHistory | undefined {
  if (!isRecord(raw)) return undefined;
  const points: DrainPoint[] = Array.isArray(raw.points)
    ? raw.points.flatMap((p: unknown) => {
        if (!isRecord(p)) return [];
        const time = num(p.time);
        const level = num(p.level);
        return time !== undefined && level !== undefined ? [{ time, level }] : [];
      })
    : [];
  const history: BatteryHistory = { points, days: num(raw.days) ?? days };
  const estimate = parseEstimate(raw.estimate);
  if (estimate) history.estimate = estimate;
  return history;
}

/** Fetch sparkline points for one battery; undefined when hass cannot ask. */
export async function loadHistory(
  hass: HassLike,
  entityId: string,
  days: number,
): Promise<BatteryHistory | undefined> {
  if (!hass.callWS) return undefined;
  const raw = await hass.callWS<unknown>({
    type: 'pulse_check/history',
    entity_id: entityId,
    days,
  });
  return parseHistory(raw, days);
}

/**
 * Fetch every sparkline on screen in one request, keyed by entity id. The
 * integration asks the recorder once per window length rather than once per
 * battery. Batteries it does not know come back with an error and are left out.
 */
/** The most requests the integration takes in one `pulse_check/histories` call. */
export const HISTORIES_BATCH = 500;

export async function loadHistories(
  hass: HassLike,
  requests: readonly HistoryRequest[],
): Promise<Map<string, BatteryHistory>> {
  const found = new Map<string, BatteryHistory>();
  if (!hass.callWS || requests.length === 0) return found;
  // A larger call would be refused whole, so it goes in batches.
  for (let start = 0; start < requests.length; start += HISTORIES_BATCH) {
    const batch = requests.slice(start, start + HISTORIES_BATCH);
    const raw = await hass.callWS<unknown>({
      type: 'pulse_check/histories',
      requests: batch.map((r) => ({ entity_id: r.entityId, days: r.days })),
    });
    if (!isRecord(raw) || !Array.isArray(raw.results)) continue;
    for (const item of raw.results as unknown[]) {
      if (!isRecord(item) || item.error !== undefined) continue;
      const entityId = str(item.entity_id);
      const history = parseHistory(item, num(item.days) ?? 14);
      if (entityId !== undefined && history) found.set(entityId, history);
    }
  }
  return found;
}

/* ---- services ---------------------------------------------------------- */

export type PulseCheckService =
  'snooze' | 'unsnooze' | 'mark_replaced' | 'mark_charged' | 'undo_mark';

/**
 * The readable part of a failed call, if there is one. Home Assistant
 * rejects service calls with a plain `{ code, message }` object rather
 * than an `Error`, so `String(err)` would print "[object Object]".
 */
export function errorMessage(err: unknown): string | undefined {
  let text: string | undefined;
  if (err instanceof Error) text = err.message;
  else if (typeof err === 'string') text = err;
  else if (isRecord(err)) text = str(err.message) ?? str(err.code);
  return text === '' ? undefined : text;
}

/** Call one of the integration's services, if hass can. */
export async function callPulseCheck(
  hass: HassLike | undefined,
  service: PulseCheckService,
  data: Record<string, unknown>,
): Promise<void> {
  if (!hass?.callService) return;
  await hass.callService('pulse_check', service, data);
}

/** What came of pinging a device, as `pulse_check.ping` answers (ping.py). */
const PING_OUTCOMES = [
  'answered',
  'no_answer',
  'no_address',
  'part_of_another_device',
  'zwave_unavailable',
  'pings_not_allowed',
  'failed',
] as const;
export type PingOutcome = (typeof PING_OUTCOMES)[number];

/**
 * Ask a device now whether it is there. For administrators: anyone else is
 * refused, which rejects. An answer this card does not know is a failure.
 */
export async function pingDevice(
  hass: HassLike | undefined,
  deviceId: string,
): Promise<PingOutcome> {
  const result = await hass?.callService?.(
    'pulse_check',
    'ping',
    { device_id: deviceId },
    undefined,
    undefined,
    true,
  );
  const response = isRecord(result) && isRecord(result.response) ? result.response : undefined;
  return PING_OUTCOMES.find((known) => known === response?.outcome) ?? 'failed';
}
