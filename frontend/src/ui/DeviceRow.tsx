/**
 * One device in a list. Both tabs use this; `mode` picks what the right-hand
 * status column emphasises.
 *
 * The main part of the row is a <button>, so it is keyboard reachable and
 * announced as clickable. Tapping it opens the device in Home Assistant.
 * The snooze control sits beside it as a separate button.
 *
 * A button's content is flattened for screen readers, so the row names
 * itself after the text it shows first (the device, or the Actions tab's
 * instruction) and is described by its status and details: "Kitchen
 * Mini Switch, button, 12 %, heard 5 min ago, Kitchen, ZHA".
 */
import { useId } from 'react';
import { formatDaysLeft, type BatteryHistory } from '../core/drain';
import { formatHours, formatRelative } from '../core/time';
import type { DeviceHealth, Severity } from '../core/types';
import type { Translator } from '../i18n';
import { translateBasis, translateUnusual } from '../i18n/serverText';
import { BatteryBar } from './BatteryBar';
import { useT } from './i18n';
import { IntegrationBadge } from './IntegrationBadge';
import { integrationLabel } from './labels';
import { SnoozeMenu, type SnoozeChoice } from './SnoozeMenu';
import { Sparkline } from './Sparkline';

interface Props {
  device: DeviceHealth;
  /** The severity to colour this row with (battery-only on the battery tab, etc). */
  severity: Severity;
  mode: 'battery' | 'connectivity';
  now: Date;
  /** Called when the row is activated. Optional so the row works without HA. */
  onOpen?: ((device: DeviceHealth) => void) | undefined;
  /** Battery history (trend points and drain estimate), when the recorder had any. */
  history?: BatteryHistory | undefined;
  /** Draw the trend line next to the bar. */
  sparkline?: boolean;
  /** On the Actions tab: the instruction shown in place of the device name. */
  action?: string | undefined;
  /** Snooze handlers. When absent the 💤 control is not rendered. */
  onSnooze?: ((device: DeviceHealth, choice: SnoozeChoice) => void) | undefined;
  onUnsnooze?: ((device: DeviceHealth) => void) | undefined;
  /** On the Actions tab in integration mode: "I did it". Absent otherwise. */
  onDone?: ((device: DeviceHealth) => void) | undefined;
  /** Ask a quiet device whether it is there. Absent for those who may not. */
  onPing?: ((device: DeviceHealth) => void) | undefined;
  /** True while it is being asked, which can take some ten seconds. */
  pinging?: boolean;
}

function connectivityLabel(device: DeviceHealth, t: Translator): string {
  if (device.isOffline) return t.t(device.source ? 'row.unavailable' : 'row.offline');
  if (device.isNotProvided) return t.t('row.not_provided');
  if (device.isQuiet) return t.t('row.quiet');
  return t.t('row.online');
}

export function DeviceRow({
  device,
  severity,
  mode,
  now,
  onOpen,
  history,
  sparkline = true,
  action,
  onSnooze,
  onUnsnooze,
  onDone,
  onPing,
  pinging = false,
}: Props) {
  const t = useT();
  const id = useId();
  // The estimate: the fetched history's when it has one, else the device's own.
  const estimate = history?.estimate ?? device.estimate;
  const daysLeft = estimate?.daysLeft ?? device.daysLeft;
  const lastHeard = formatRelative(device.lastHeard, now, t);
  const charging = device.battery?.isCharging === true;
  // Only offer snoozing where there is something to snooze.
  const snoozable =
    onSnooze !== undefined &&
    onUnsnooze !== undefined &&
    (device.snoozedUntil !== undefined || severity !== 'ok');

  return (
    <li
      className="row"
      data-severity={severity}
      data-snoozed={device.snoozedUntil ? 'true' : undefined}
    >
      <button
        type="button"
        className="rowbutton"
        onClick={() => onOpen?.(device)}
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-status ${id}-meta`}
      >
        <span className="stripe" aria-hidden="true" />

        <span className="main">
          <span className="name" id={`${id}-name`} title={device.name}>
            {action ?? device.name}
          </span>
          <span className="meta" id={`${id}-meta`}>
            {device.area && <span>{device.area}</span>}
            <IntegrationBadge platform={device.integration} />
            {charging && (
              <span className="badge" data-kind="charging" title={t.t('row.charging_title')}>
                ⚡ {t.t('row.charging')}
              </span>
            )}
            {device.snoozedUntil && (
              <span className="badge" data-kind="snoozed">
                💤{' '}
                {device.snoozedIndefinitely
                  ? t.t('row.snoozed_indefinitely')
                  : t.t('row.snoozed_until', {
                      date: device.snoozedUntil.toLocaleDateString(t.language),
                    })}
              </span>
            )}
            {device.extras.map((extra) => (
              <span key={extra.label} className="badge" data-severity={extra.severity ?? 'ok'}>
                {extra.label}: {extra.value}
              </span>
            ))}
            {mode === 'connectivity' && device.unavailableParts && (
              <span className="badge" data-kind="parts" title={t.t('app.look_at_title')}>
                {t.t('row.unavailable_parts', {
                  names: device.unavailableParts.map((p) => p.name).join(', '),
                })}
              </span>
            )}
            {device.unusual !== undefined && (
              <span className="badge" data-severity="warning" title={t.t('row.unusual_title')}>
                ⚠ {translateUnusual(device.unusual, t)}
              </span>
            )}
          </span>
        </span>

        <span className="status" id={`${id}-status`}>
          {mode === 'battery' && device.battery ? (
            <>
              <span className="gauge">
                {sparkline && history && (
                  <Sparkline points={history.points} days={history.days} severity={severity} />
                )}
                <BatteryBar battery={device.battery} severity={severity} />
              </span>
              <span className="sub">
                {t.t('row.heard', { time: lastHeard })}
                {daysLeft !== undefined && !charging && (
                  <>
                    {' · '}
                    <span
                      title={
                        estimate
                          ? t.t(`row.estimate_${estimate.confidence}`, {
                              basis: translateBasis(estimate.basis, t),
                            })
                          : t.t('row.estimate_fallback')
                      }
                    >
                      {estimate?.kind === 'charge'
                        ? t.t('row.charge_in', { days: formatDaysLeft(daysLeft, t) })
                        : estimate?.openEnded
                          ? t.t('row.year_plus')
                          : t.t('row.left', { days: formatDaysLeft(daysLeft, t) })}
                    </span>
                  </>
                )}
                {device.usualLow !== undefined && (
                  <>
                    {' · '}
                    {t.t('row.usual_low', { level: Math.round(device.usualLow) })}
                  </>
                )}
              </span>
            </>
          ) : (
            <>
              <span className="label" data-severity={severity}>
                {connectivityLabel(device, t)}
              </span>
              <span className="sub">
                {device.isNotProvided
                  ? t.t('row.not_provided_by', {
                      integration: integrationLabel(device.integration, t),
                    })
                  : t.t('row.last_heard', { time: lastHeard })}
                {device.isQuiet &&
                  ` · ${t.t('row.limit', { hours: formatHours(device.quietThresholdHours, t) })}`}
              </span>
            </>
          )}
        </span>
      </button>

      {onDone !== undefined && (
        <button
          type="button"
          className="done"
          aria-label={t.t('row.done_label', { name: device.name })}
          title={t.t('row.done_title')}
          onClick={() => {
            onDone(device);
          }}
        >
          ✓ {t.t('row.done')}
        </button>
      )}

      <span className="rowactions">
        {/* `aria-disabled`, not `disabled`: a disabled button drops the focus. */}
        {onPing !== undefined && device.isQuiet && (
          <button
            type="button"
            className="ping"
            aria-label={t.t(pinging ? 'row.pinging_label' : 'row.ping_label', {
              name: device.name,
            })}
            title={t.t('row.ping_title')}
            aria-disabled={pinging}
            onClick={() => {
              if (!pinging) onPing(device);
            }}
          >
            {pinging ? '⏳' : '📶'}
          </button>
        )}

        {snoozable && (
          <SnoozeMenu
            deviceName={device.name}
            snoozedUntil={device.snoozedUntil}
            snoozedIndefinitely={device.snoozedIndefinitely}
            onSnooze={(choice) => {
              onSnooze(device, choice);
            }}
            onUnsnooze={() => {
              onUnsnooze(device);
            }}
          />
        )}
      </span>
    </li>
  );
}
