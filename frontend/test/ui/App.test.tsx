// @vitest-environment jsdom
/**
 * Component tests: render the real React tree against a canned
 * subscription payload and assert on what a user would see. The rules
 * themselves are the integration's; these tests check that its data
 * reaches the screen and that clicks do what the labels promise.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DEFAULT_CONFIG, type ResolvedConfig } from '../../src/card/config';
import type { Snapshot } from '../../src/card/snapshot';
import type { HassBox, HassLike } from '../../src/core/types';
import { translator } from '../../src/i18n';
import { CARD_VERSION } from '../../src/version';
import { ANSWERED_MS, App } from '../../src/ui/App';
import { FIXED_NOW } from '../fixtures/hass';
import {
  deviceEntry,
  fakeHass,
  SNAPSHOT_PAYLOAD,
  type FakeHass,
  type FakeHassOptions,
} from '../fixtures/snapshot';

function renderApp(overrides: Partial<ResolvedConfig> = {}, options: FakeHassOptions = {}) {
  const fake = fakeHass(options);
  const hassBox: HassBox = { latest: fake.hass };
  const onOpenDevice = vi.fn();
  const config = { ...DEFAULT_CONFIG, ...overrides };
  const utils = render(<App hassBox={hassBox} config={config} onOpenDevice={onOpenDevice} />);
  return { ...utils, ...fake, onOpenDevice };
}

beforeEach(() => {
  vi.useFakeTimers({ now: FIXED_NOW, toFake: ['Date', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

describe('App', () => {
  it('shows the headline, breakdown and tab counts from the snapshot', async () => {
    renderApp({ title: 'Pulse Check' });
    expect(screen.getByText('Connecting to Pulse Check')).toBeInTheDocument();
    expect(await screen.findByText('⚠️ 7 devices need attention')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pulse Check' })).toBeInTheDocument();
    expect(screen.getByText('5 low batteries · 1 offline · 2 quiet')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Batteries/ })).toHaveTextContent('5');
    expect(screen.getByRole('tab', { name: /Connectivity/ })).toHaveTextContent('3');
  });

  it('lists batteries lowest first and opens a device when a row is tapped', async () => {
    const { onOpenDevice } = renderApp();
    await screen.findByText(/devices need attention/);
    const rows = screen.getAllByRole('listitem');
    expect(within(rows[0]!).getByText('Hallway Smoke Alarm')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('TV Remote Battery')).toBeInTheDocument();

    // Named by what it shows, described by its status, so the level is read too.
    const row = screen.getByRole('button', { name: 'Living Room Motion' });
    expect(row).toHaveAccessibleDescription(/\d+%/);
    await user().click(row);
    expect(onOpenDevice).toHaveBeenCalledOnce();
    expect(onOpenDevice.mock.calls[0]?.[0]).toMatchObject({ deviceId: 'dev_z2m_motion' });
  });

  it('says so while maintenance mode holds notifications back', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    expect(screen.queryByText(/Maintenance mode/)).not.toBeInTheDocument();
    emit({ ...SNAPSHOT_PAYLOAD, maintenance_until: '2026-10-15T12:00:00.000Z' });
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Maintenance mode until .*12.00.*Notifications are held back/,
    );
  });

  it('says which integration is down above the Connectivity list', async () => {
    const shelly = {
      entryId: 'entry_shelly',
      domain: 'shelly',
      integration: 'Shelly',
      title: 'Garage hub',
      kind: 'retrying',
      reason: 'Failed to connect',
      deviceIds: ['dev_a'],
    };
    const hue = {
      entryId: 'entry_hue',
      domain: 'hue',
      integration: 'Philips Hue',
      title: 'Philips Hue',
      kind: 'unreachable',
      deviceIds: ['dev_b', 'dev_c', 'dev_d'],
    };
    const { emit } = renderApp({ show_tabs: ['connectivity'] }, { admin: true });
    await screen.findByText(/devices need attention/);
    emit({ ...SNAPSHOT_PAYLOAD, outages: [hue, shelly] });
    expect(
      await screen.findByText(
        '⚠️ Shelly (Garage hub) cannot connect and keeps trying: Failed to connect · 1 device offline',
      ),
    ).toBeInTheDocument();
    // A title that only repeats the integration's name is left out.
    expect(
      screen.getByText(
        '⚠️ Every device of Philips Hue is offline: check its hub, cloud service or connection · 3 devices offline',
      ),
    ).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Open' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/config/integrations/integration/hue',
      '/config/integrations/integration/shelly',
    ]);
  });

  it('links an integration that is down for administrators only', async () => {
    const { emit } = renderApp({ show_tabs: ['connectivity'] }, { admin: false });
    await screen.findByText(/devices need attention/);
    emit({
      ...SNAPSHOT_PAYLOAD,
      outages: [
        {
          entryId: 'entry_shelly',
          domain: 'shelly',
          integration: 'Shelly',
          title: '',
          kind: 'failed',
          deviceIds: ['dev_a'],
        },
      ],
    });
    expect(
      await screen.findByText('⚠️ Shelly failed to start · 1 device offline'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument();
  });

  it('shows devices an integration no longer provides as stale, not offline', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    const leftover = {
      deviceId: 'dev_unifi_rule',
      name: 'UniFi Network Allow DNS',
      integration: 'unifi',
      deviceType: 'switch',
      isOffline: false,
      isQuiet: false,
      isNotProvided: true,
      quietThresholdHours: 24,
      severity: 'warning',
      extras: [],
      entityIds: ['switch.allow_dns'],
    };
    const devices = SNAPSHOT_PAYLOAD.devices as unknown[];
    emit({ ...SNAPSHOT_PAYLOAD, devices: [...devices, leftover] });
    expect(await screen.findByText('⚠️ 8 devices need attention')).toBeInTheDocument();
    expect(screen.getByText(/1 not provided/)).toBeInTheDocument();

    await user().click(screen.getByRole('tab', { name: /Connectivity/ }));
    const row = screen.getByText('UniFi Network Allow DNS').closest('li');
    expect(row).not.toBeNull();
    const cells = within(row!);
    expect(cells.getByText('Not provided')).toBeInTheDocument();
    expect(cells.getByText('no longer provided by UniFi Network')).toBeInTheDocument();
    expect(cells.queryByText('Offline')).not.toBeInTheDocument();
  });

  it('lists working devices with unavailable parts under "to look at", without alerting', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    const controller = {
      deviceId: 'dev_hydrawise',
      name: 'Irrigation Controller',
      integration: 'hydrawise',
      deviceType: 'other',
      isOffline: false,
      isQuiet: false,
      quietThresholdHours: 24,
      severity: 'ok',
      extras: [],
      entityIds: ['binary_sensor.controller', 'sensor.daily_time'],
      unavailableParts: [{ entityId: 'sensor.daily_time', name: 'Daily active watering time' }],
    };
    const devices = SNAPSHOT_PAYLOAD.devices as unknown[];
    emit({ ...SNAPSHOT_PAYLOAD, devices: [...devices, controller] });
    // Not counted as needing attention.
    expect(await screen.findByText('⚠️ 7 devices need attention')).toBeInTheDocument();
    // Only on the Connectivity tab.
    expect(screen.queryByRole('button', { name: /to look at/ })).not.toBeInTheDocument();

    await user().click(screen.getByRole('tab', { name: /Connectivity/ }));
    expect(screen.queryByText('Irrigation Controller')).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: '🔍 1 to look at · show' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user().click(toggle);
    expect(toggle).toHaveTextContent('🔍 1 to look at · hide');
    const row = screen.getByText('Irrigation Controller').closest('li');
    const cells = within(row!);
    expect(cells.getByText('Unavailable: Daily active watering time')).toBeInTheDocument();
    expect(cells.getByText('Online')).toBeInTheDocument();
  });

  it('shows a service or an entity with no device as unavailable', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    const down = (deviceId: string, name: string, source: string) => ({
      deviceId,
      name,
      integration: 'adguard',
      deviceType: 'other',
      isOffline: true,
      isQuiet: false,
      quietThresholdHours: 24,
      severity: 'critical',
      extras: [],
      entityIds: [],
      source,
    });
    const devices = SNAPSHOT_PAYLOAD.devices as unknown[];
    emit({
      ...SNAPSHOT_PAYLOAD,
      devices: [
        ...devices,
        down('dev_adguard', 'AdGuard Home', 'service'),
        down('entity:sensor.front_door', 'Front door', 'entity'),
      ],
    });
    expect(await screen.findByText('⚠️ 9 devices need attention')).toBeInTheDocument();

    await user().click(screen.getByRole('tab', { name: /Connectivity/ }));
    for (const name of ['AdGuard Home', 'Front door']) {
      const row = screen.getByText(name).closest('li');
      expect(row).not.toBeNull();
      const cells = within(row!);
      expect(cells.getByText('Unavailable')).toBeInTheDocument();
      expect(cells.queryByText('Offline')).not.toBeInTheDocument();
    }
  });

  it("speaks the user's language", async () => {
    const fake = fakeHass();
    fake.hass.locale = { language: 'de' };
    render(<App hassBox={{ latest: fake.hass }} config={DEFAULT_CONFIG} />);
    const de = translator('de');
    expect(await screen.findByText(`⚠️ ${de.tn('headline.attention', 7)}`)).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: new RegExp(de.t('tab.batteries')) }),
    ).toBeInTheDocument();
    const breakdown = [
      de.tn('breakdown.low', 5),
      de.tn('breakdown.offline', 1),
      de.tn('breakdown.quiet', 2),
    ].join(' · ');
    expect(screen.getByText(breakdown)).toBeInTheDocument();
  });

  it('re-renders when the subscription sends a new snapshot', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    emit({
      ...SNAPSHOT_PAYLOAD,
      summary: { ...(SNAPSHOT_PAYLOAD.summary as object), attention: 1, lowBatteries: 1 },
      devices: [deviceEntry('Living Room Motion')],
    });
    expect(await screen.findByText('⚠️ 1 device needs attention')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it("shows the integration's days-left and unusual note on a row", async () => {
    renderApp(
      {},
      {
        payload: {
          ...SNAPSHOT_PAYLOAD,
          devices: [
            {
              ...deviceEntry('Living Room Motion'),
              daysLeft: 6.2,
              estimate: {
                daysLeft: 6.2,
                basis: 'trend over current cycle',
                confidence: 'high',
                kind: 'replace',
              },
              unusual: 'draining 3× faster than usual',
            },
          ],
        },
      },
    );
    const row = (await screen.findAllByRole('listitem'))[0]!;
    const label = within(row).getByText(/~6d left/);
    expect(label).toHaveAttribute('title', 'trend over current cycle (high confidence)');
    expect(within(row).getByText(/draining 3× faster/)).toBeInTheDocument();
  });

  it('labels charge estimates and open-ended ones differently', async () => {
    renderApp(
      {},
      {
        payload: {
          ...SNAPSHOT_PAYLOAD,
          devices: [
            {
              ...deviceEntry('Front Door Sensor'),
              daysLeft: 58,
              batteryKind: 'charged',
              estimate: {
                daysLeft: 58,
                basis: 'until charge needed',
                confidence: 'medium',
                kind: 'charge',
              },
            },
            {
              ...deviceEntry('Window Sensor'),
              daysLeft: 365,
              batteryKind: 'replaceable',
              estimate: {
                daysLeft: 365,
                basis: 'flat for 120 days',
                confidence: 'low',
                kind: 'replace',
                openEnded: true,
              },
            },
          ],
        },
      },
    );
    const charge = await screen.findByText(/charge in ~8w/);
    expect(charge).toHaveAttribute('title', 'until charge needed (medium confidence)');
    const flat = screen.getByText(/more than a year left/);
    expect(flat).toHaveAttribute('title', 'flat for 120 days (low confidence)');
  });

  it('shows a daily charger in hours, with its usual low', async () => {
    renderApp(
      {},
      {
        payload: {
          ...SNAPSHOT_PAYLOAD,
          devices: [
            {
              ...deviceEntry('Pixel 9'),
              daysLeft: 0.25,
              batteryKind: 'charged',
              usualLow: 24,
              estimate: {
                daysLeft: 0.25,
                basis: 'until charge needed',
                confidence: 'low',
                kind: 'charge',
              },
            },
          ],
        },
      },
    );
    expect(await screen.findByText(/charge in ~6h/)).toBeInTheDocument();
    expect(screen.getByText(/usually lowest 24%/)).toBeInTheDocument();
  });

  it('shows a home battery that never runs low by its usual low alone', async () => {
    renderApp(
      {},
      {
        payload: {
          ...SNAPSHOT_PAYLOAD,
          devices: [
            { ...deviceEntry('Pixel 9'), name: 'FoxESS', batteryKind: 'charged', usualLow: 47 },
          ],
        },
      },
    );
    const row = (await screen.findAllByRole('listitem'))[0]!;
    expect(within(row).getByText(/usually lowest 47%/)).toBeInTheDocument();
    expect(within(row).queryByText(/charge in/)).not.toBeInTheDocument();
  });

  it('shows no days-left for devices without an estimate, charging or not', async () => {
    renderApp();
    await screen.findByText(/devices need attention/);
    const rows = screen.getAllByRole('listitem');
    const phone = rows.find((r) => within(r).queryByText('Pixel 9'))!;
    const vacuum = rows.find((r) => within(r).queryByText('Mr Roboto'))!;
    expect(within(phone).queryByText(/left/)).not.toBeInTheDocument();
    expect(within(vacuum).queryByText(/left/)).not.toBeInTheDocument();
    expect(within(vacuum).getByText(/charging/)).toBeInTheDocument();
  });

  it('snoozes through the integration service', async () => {
    const { callService } = renderApp({ show_tabs: ['connectivity'] });
    await screen.findByText(/devices need attention/);

    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    await user().click(screen.getByRole('menuitem', { name: /7 days/ }));
    expect(callService).toHaveBeenCalledWith('pulse_check', 'snooze', {
      device_id: 'dev_zwave_lock',
      days: 7,
    });
  });

  it('snoozes indefinitely, then says the device can be ignored instead', async () => {
    const { callService } = renderApp({ show_tabs: ['connectivity'] }, { admin: true });
    await screen.findByText(/devices need attention/);

    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    await user().click(screen.getByRole('menuitem', { name: 'Indefinitely' }));
    expect(callService).toHaveBeenCalledWith('pulse_check', 'snooze', {
      device_id: 'dev_zwave_lock',
      indefinitely: true,
    });
    const hint = await screen.findByText(/Front Door Lock stays snoozed until you unsnooze it/);
    const notice = hint.closest('p')!;
    expect(within(notice).getByRole('link', { name: 'Open Pulse Check settings' })).toHaveAttribute(
      'href',
      '/config/integrations/integration/pulse_check',
    );
    await user().click(within(notice).getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText(/stays snoozed until you unsnooze it/)).not.toBeInTheDocument();
  });

  it('offers the settings link to administrators only', async () => {
    renderApp({ show_tabs: ['connectivity'] }, { admin: false });
    await screen.findByText(/devices need attention/);
    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    await user().click(screen.getByRole('menuitem', { name: 'Indefinitely' }));
    await screen.findByText(/stays snoozed until you unsnooze it/);
    expect(
      screen.queryByRole('link', { name: 'Open Pulse Check settings' }),
    ).not.toBeInTheDocument();
  });

  it('shows no hint after a snooze with an end', async () => {
    renderApp({ show_tabs: ['connectivity'] }, { admin: true });
    await screen.findByText(/devices need attention/);
    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    await user().click(screen.getByRole('menuitem', { name: /7 days/ }));
    await act(() => Promise.resolve());
    expect(screen.queryByText(/stays snoozed until you unsnooze it/)).not.toBeInTheDocument();
  });

  it('lists snoozed devices apart and unsnoozes one through the integration service', async () => {
    const { callService, emit } = renderApp({ show_tabs: ['connectivity'] });
    await screen.findByText('⚠️ 7 devices need attention');
    // As the integration sends a snoozed device: facts kept, severity "ok".
    const lock = {
      ...deviceEntry('Front Door Lock'),
      severity: 'ok',
      snoozedUntil: '2026-10-22T10:00:00.000Z',
    };
    const devices = (SNAPSHOT_PAYLOAD.devices as Record<string, unknown>[]).map((d) =>
      d.deviceId === 'dev_zwave_lock' ? lock : d,
    );
    emit({ ...SNAPSHOT_PAYLOAD, devices });
    expect(await screen.findByText('⚠️ 6 devices need attention')).toBeInTheDocument();
    expect(screen.queryByText('Front Door Lock')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: '💤 1 snoozed · show' });
    await user().click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user().click(screen.getByRole('button', { name: 'Unsnooze Front Door Lock' }));
    expect(callService).toHaveBeenCalledOnce();
    expect(callService).toHaveBeenCalledWith('pulse_check', 'unsnooze', {
      device_id: 'dev_zwave_lock',
    });
  });

  it('says a device is snoozed indefinitely rather than until 9999', async () => {
    const { emit } = renderApp({ show_tabs: ['connectivity'] });
    await screen.findByText('⚠️ 7 devices need attention');
    const lock = {
      ...deviceEntry('Front Door Lock'),
      severity: 'ok',
      snoozedUntil: '9999-12-31T00:00:00.000Z',
      snoozedIndefinitely: true,
    };
    const devices = (SNAPSHOT_PAYLOAD.devices as Record<string, unknown>[]).map((d) =>
      d.deviceId === 'dev_zwave_lock' ? lock : d,
    );
    emit({ ...SNAPSHOT_PAYLOAD, devices });
    await user().click(await screen.findByRole('button', { name: '💤 1 snoozed · show' }));
    expect(screen.getByText(/💤 indefinitely/)).toBeInTheDocument();
    expect(screen.queryByText(/9999/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unsnooze Front Door Lock' })).toHaveAttribute(
      'title',
      'Snoozed indefinitely. Click to unsnooze.',
    );
  });

  it('records a charge, not a replacement, for a battery on the Charge list', async () => {
    const charge = {
      kind: 'charge',
      deviceId: 'dev_phone',
      name: 'Pixel 9',
      severity: 'warning',
      batteryType: 'Built-in rechargeable',
      count: 1,
      label: 'Charge Pixel 9',
    };
    const { callService } = renderApp(
      { show_tabs: ['actions'], default_tab: 'actions' },
      {
        payload: {
          ...SNAPSHOT_PAYLOAD,
          actions: { replace: [], charge: [charge], shopping: [] },
        },
      },
    );
    await user().click(await screen.findByRole('button', { name: 'Mark Pixel 9 done' }));
    expect(callService).toHaveBeenCalledOnce();
    expect(callService).toHaveBeenCalledWith('pulse_check', 'mark_charged', {
      device_id: 'dev_phone',
    });
    expect(await screen.findByText('Marked Pixel 9 as charged.')).toBeInTheDocument();
  });

  it('offers "done" on the Actions tab and records a replacement', async () => {
    const { callService } = renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    await screen.findByText(/To buy/);
    await user().click(screen.getByRole('button', { name: 'Mark Living Room Motion done' }));
    expect(callService).toHaveBeenCalledWith('pulse_check', 'mark_replaced', {
      device_id: 'dev_z2m_motion',
    });
    // A battery with no device, not even a registry entry, goes by its entity: id.
    await user().click(screen.getByRole('button', { name: 'Mark Garden Soil Sensor done' }));
    expect(callService).toHaveBeenCalledWith('pulse_check', 'mark_replaced', {
      device_id: 'entity:sensor.garden_soil_moisture',
    });
  });

  it('view filters narrow the card, header included', async () => {
    renderApp({ areas: ['Hallway'], show_tabs: ['batteries', 'connectivity'] });
    expect(await screen.findByText('⚠️ 2 devices need attention')).toBeInTheDocument();
    expect(screen.getByText('1 low battery · 1 offline')).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Hallway Smoke Alarm')]),
    );
    expect(screen.queryByText('Living Room Motion')).not.toBeInTheDocument();
  });

  it('groups rows when asked', async () => {
    renderApp({ group_by: 'device_type' });
    await screen.findByText(/devices need attention/);
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings[0]).toMatch(/^Climate/);
    expect(headings).toContainEqual(expect.stringMatching(/^Contact sensors/));
    expect(headings.at(-1)).toMatch(/^Other/);
  });

  it("asks for each battery's history with its own sparkline window", async () => {
    const history = vi.fn((_entityId: string, days: number) => ({
      days,
      points: [],
      estimate: null,
    }));
    renderApp(
      { sparkline_days: 14 },
      {
        history,
        payload: {
          ...SNAPSHOT_PAYLOAD,
          device_settings: {
            dev_phone: { sparkline_days: 1 },
            'entity:sensor.garden_soil_moisture': { sparkline_days: 3 },
          },
        },
      },
    );
    await screen.findByText(/devices need attention/);
    await vi.waitFor(() => {
      expect(history).toHaveBeenCalledWith('sensor.pixel_9_battery_level', 1);
    });
    expect(history).toHaveBeenCalledWith('sensor.kitchen_ht_battery', 14);
    expect(history).toHaveBeenCalledWith('sensor.garden_soil_moisture', 3);
  });

  it('explains itself when the integration is not installed', async () => {
    renderApp({}, { reject: { code: 'not_loaded', message: 'Pulse Check is not set up' } });
    expect(await screen.findByText('Pulse Check integration not found')).toBeInTheDocument();
  });

  it('reports other subscription failures', async () => {
    renderApp({}, { reject: { code: 'unauthorized', message: 'Unauthorized' } });
    expect(await screen.findByText('Could not reach Pulse Check')).toBeInTheDocument();
    expect(screen.getByText('Unauthorized')).toBeInTheDocument();
  });

  it('unsubscribes when unmounted', async () => {
    const { unmount, unsubscribe, subscribed } = renderApp();
    await screen.findByText(/devices need attention/);
    expect(subscribed()).toBe(true);
    unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('App, after an update', () => {
  it('asks for a refresh when the page runs an older card than is installed', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    expect(screen.queryByText(/Refresh to load the new card/)).not.toBeInTheDocument();

    emit({ ...SNAPSHOT_PAYLOAD, version: CARD_VERSION });
    expect(screen.queryByText(/Refresh to load the new card/)).not.toBeInTheDocument();

    emit({ ...SNAPSHOT_PAYLOAD, version: '9.9.9' });
    expect(
      await screen.findByText(
        /Pulse Check was updated to 9\.9\.9\. Refresh to load the new card\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeInTheDocument();
  });
});

describe('App, undo', () => {
  it('offers to undo a Done, and undoes it only once it is recorded', async () => {
    const { callService } = renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    await screen.findByText(/To buy/);
    await user().click(screen.getByRole('button', { name: 'Mark Living Room Motion done' }));
    expect(await screen.findByText('Marked Living Room Motion as replaced.')).toBeInTheDocument();

    await user().click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenLastCalledWith('pulse_check', 'undo_mark', {
        device_id: 'dev_z2m_motion',
      });
    });
    expect(callService.mock.calls.map((call: unknown[]) => call[1])).toEqual([
      'mark_replaced',
      'undo_mark',
    ]);
    expect(screen.queryByText('Marked Living Room Motion as replaced.')).not.toBeInTheDocument();
  });
});

describe('App, accessible names', () => {
  it('names an Actions row by the instruction it shows', async () => {
    renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    await screen.findByText(/To buy/);
    const done = screen.getByRole('button', { name: 'Mark Living Room Motion done' });
    const row = within(done.closest('li')!).getAllByRole('button')[0]!;
    // WCAG 2.5.3: the visible text is the name.
    expect(row).toHaveAccessibleName(within(row).getByText(/Living Room Motion/).textContent);
  });

  it('names the snooze menu after its button', async () => {
    renderApp({ show_tabs: ['connectivity'] });
    await screen.findByText(/devices need attention/);
    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    expect(screen.getByRole('menu', { name: 'Snooze Front Door Lock' })).toBeInTheDocument();
  });
});

describe('App, tab keyboard', () => {
  it('is one Tab stop, and the arrow keys, Home and End move and select', async () => {
    renderApp({ show_tabs: ['batteries', 'connectivity', 'actions'] });
    await screen.findByText(/devices need attention/);
    const [batteries, connectivity, actions] = screen.getAllByRole('tab');
    expect(batteries).toHaveAttribute('tabindex', '0');
    expect(connectivity).toHaveAttribute('tabindex', '-1');
    expect(batteries).not.toHaveAttribute('aria-controls');

    batteries!.focus();
    await user().keyboard('{ArrowRight}');
    expect(connectivity).toHaveFocus();
    expect(connectivity).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: /Connectivity/ })).toBeInTheDocument();
    await user().keyboard('{End}');
    expect(actions).toHaveFocus();
    await user().keyboard('{ArrowRight}'); // wraps round
    expect(batteries).toHaveFocus();
    await user().keyboard('{ArrowLeft}');
    expect(actions).toHaveFocus();
    await user().keyboard('{Home}');
    expect(batteries).toHaveAttribute('aria-selected', 'true');
  });
});

describe('App, snooze menu keyboard', () => {
  it('focuses the first option, moves with the arrow keys and closes on Escape', async () => {
    renderApp({ show_tabs: ['connectivity'] });
    await screen.findByText(/devices need attention/);
    const toggle = screen.getByRole('button', { name: 'Snooze Front Door Lock' });

    await user().click(toggle);
    expect(screen.getByRole('menuitem', { name: '1 day' })).toHaveFocus();
    await user().keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: '7 days' })).toHaveFocus();
    await user().keyboard('{End}');
    expect(screen.getByRole('menuitem', { name: 'Indefinitely' })).toHaveFocus();
    await user().keyboard('{ArrowDown}'); // wraps round
    expect(screen.getByRole('menuitem', { name: '1 day' })).toHaveFocus();
    await user().keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Indefinitely' })).toHaveFocus();

    await user().keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });
});

describe('App, ping', () => {
  const QUIET = 'Garage Multisensor';
  const ping = () => screen.getByRole('button', { name: `Ping ${QUIET}` });
  const open = async (admin = true) => {
    const app = renderApp({ show_tabs: ['connectivity'] }, { admin });
    await screen.findByText(/devices need attention/);
    return app;
  };
  const answering = (outcome: string) => () => Promise.resolve({ response: { outcome } });

  it('offers it to administrators, on quiet rows only', async () => {
    await open();
    expect(ping()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ping Front Door Lock' })).not.toBeInTheDocument();
    cleanup();
    await open(false);
    expect(screen.queryByRole('button', { name: /^Ping / })).not.toBeInTheDocument();
  });

  it('is not on the Batteries tab', async () => {
    renderApp({ show_tabs: ['batteries'] }, { admin: true });
    await screen.findByText(/devices need attention/);
    expect(screen.queryByRole('button', { name: /^Ping / })).not.toBeInTheDocument();
  });

  it('asks once, shows it is asking, then says it did not answer until dismissed', async () => {
    const { callService } = await open();
    let answer: (result: unknown) => void = () => undefined;
    nextServiceCall(callService, () => new Promise((resolve) => (answer = resolve)));
    ping().focus();
    await user().keyboard('{Enter}');
    const asking = screen.getByRole('button', { name: `Pinging ${QUIET}…` });
    expect(asking).toHaveAttribute('aria-disabled', 'true');
    expect(asking).toHaveFocus();
    await user().click(asking);
    expect(callService).toHaveBeenCalledOnce();
    expect(callService).toHaveBeenCalledWith(
      'pulse_check',
      'ping',
      { device_id: deviceEntry(QUIET).deviceId },
      undefined,
      undefined,
      true,
    );

    await act(async () => {
      answer({ response: { outcome: 'no_answer', answered: false } });
      await Promise.resolve();
    });
    expect(await screen.findByText(/Garage Multisensor did not answer/)).toBeInTheDocument();
    expect(ping()).toHaveAttribute('aria-disabled', 'false');
    await user().click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText(/did not answer/)).not.toBeInTheDocument();
  });

  it('says it answered, and keeps saying so when its row goes', async () => {
    const { callService, emit } = await open();
    nextServiceCall(callService, answering('answered'));
    await user().click(ping());
    expect(await screen.findByText(/Garage Multisensor answered/)).toBeInTheDocument();
    const heard = { ...deviceEntry(QUIET), isQuiet: false, severity: 'ok' };
    const devices = (SNAPSHOT_PAYLOAD.devices as Record<string, unknown>[]).map((d) =>
      d.deviceId === deviceEntry(QUIET).deviceId ? heard : d,
    );
    emit({ ...SNAPSHOT_PAYLOAD, devices });
    await screen.findByText('⚠️ 6 devices need attention');
    expect(screen.queryByRole('button', { name: `Ping ${QUIET}` })).not.toBeInTheDocument();
    expect(screen.getByText(/Garage Multisensor answered/)).toBeInTheDocument();
  });

  it('takes down each answered line ten seconds after its own answer', async () => {
    const { callService } = await open();
    vi.useFakeTimers({
      now: FIXED_NOW,
      toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
    });
    const settle = () =>
      act(async () => {
        for (let i = 0; i < 5; i++) await Promise.resolve();
      });
    nextServiceCall(callService, answering('answered'));
    fireEvent.click(ping());
    await settle();
    expect(screen.getByText(/Garage Multisensor answered/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(ANSWERED_MS - 1000);
    });
    nextServiceCall(callService, answering('answered'));
    fireEvent.click(screen.getByRole('button', { name: 'Ping Bedroom Temp & Humidity' }));
    await settle();
    expect(screen.getByText(/Bedroom Temp & Humidity answered/)).toBeInTheDocument();

    // The first line's ten seconds are up; the later answer does not hold it.
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByText(/Garage Multisensor answered/)).not.toBeInTheDocument();
    expect(screen.getByText(/Bedroom Temp & Humidity answered/)).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(ANSWERED_MS);
    });
    expect(screen.queryByText(/answered/)).not.toBeInTheDocument();
  });

  it('gives each device its own line', async () => {
    const { callService } = await open();
    nextServiceCall(callService, answering('no_answer'));
    await user().click(ping());
    nextServiceCall(callService, answering('no_address'));
    await user().click(screen.getByRole('button', { name: 'Ping Bedroom Temp & Humidity' }));
    expect(await screen.findByText(/Bedroom Temp & Humidity cannot be pinged/)).toBeVisible();
    expect(screen.getByText(/Garage Multisensor did not answer/)).toBeVisible();

    // Asked again, its old line is replaced.
    nextServiceCall(callService, answering('zwave_unavailable'));
    await user().click(ping());
    expect(await screen.findByText(/Z-Wave JS could not ping Garage/)).toBeVisible();
    expect(screen.queryByText(/Garage Multisensor did not answer/)).not.toBeInTheDocument();
  });

  it('says so when the ping is refused, and can be pressed again', async () => {
    const { callService } = await open();
    nextServiceCall(callService, refuse({ code: 'unauthorized', message: 'Unauthorized' }));
    await user().click(ping());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not ping Garage Multisensor. Unauthorized',
    );
    expect(ping()).toHaveAttribute('aria-disabled', 'false');
  });
});

/** Script the fake's next service call (typed like Home Assistant's `callService`). */
function nextServiceCall(callService: FakeHass['callService'], answer: () => Promise<unknown>) {
  (callService as Mock<NonNullable<HassLike['callService']>>).mockImplementationOnce(answer);
}

/** A refused call, as Home Assistant sends it: often a plain object, not an Error. */
function refuse(reason: unknown): () => Promise<never> {
  // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
  return () => Promise.reject(reason);
}

describe('App, when a row action fails', () => {
  const refusal = { code: 'service_validation_error', message: 'Unknown device.' };

  it('says so when a snooze is refused', async () => {
    const { callService } = renderApp({ show_tabs: ['connectivity'] });
    nextServiceCall(callService, refuse(refusal));
    await screen.findByText(/devices need attention/);

    await user().click(screen.getByRole('button', { name: 'Snooze Front Door Lock' }));
    await user().click(screen.getByRole('menuitem', { name: /7 days/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not snooze Front Door Lock. Unknown device.',
    );
  });

  it('offers Undo only once the mark is recorded', async () => {
    const { callService } = renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    // Hold the mark_replaced call open until the test says it is recorded.
    let record: () => void = () => undefined;
    nextServiceCall(
      callService,
      () =>
        new Promise<void>((resolve) => {
          record = resolve;
        }),
    );
    await screen.findByText(/To buy/);
    await user().click(screen.getByRole('button', { name: 'Mark Living Room Motion done' }));
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();

    act(() => {
      record();
    });
    expect(await screen.findByText('Marked Living Room Motion as replaced.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('shows the error instead of Undo when the mark is refused', async () => {
    const { callService } = renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    nextServiceCall(callService, refuse(refusal));
    await screen.findByText(/To buy/);
    await user().click(screen.getByRole('button', { name: 'Mark Living Room Motion done' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not mark Living Room Motion as replaced. Unknown device.',
    );
    expect(screen.queryByText('Marked Living Room Motion as replaced.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('says so when the undo is refused', async () => {
    const { callService } = renderApp({ show_tabs: ['actions'], default_tab: 'actions' });
    await screen.findByText(/To buy/);
    await user().click(screen.getByRole('button', { name: 'Mark Living Room Motion done' }));
    await screen.findByText('Marked Living Room Motion as replaced.');

    nextServiceCall(callService, refuse(new Error('Not allowed')));
    await user().click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not undo marking Living Room Motion. Not allowed',
    );
  });
});

describe('App, when the integration stops updating', () => {
  it('warns once the newest snapshot is more than 15 minutes old', async () => {
    const { emit } = renderApp();
    await screen.findByText('⚠️ 7 devices need attention');
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();

    // Ten minutes old: within the integration's five-minute rhythm, plus slack.
    emit({ ...SNAPSHOT_PAYLOAD, computed_at: '2026-10-15T09:50:00.000Z' });
    await screen.findByText('⚠️ 7 devices need attention');
    expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();

    // No new snapshot for another ten minutes: the card notices on its own.
    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(
      await screen.findByText(
        /Pulse Check last updated 20m ago; the data below may be out of date\./,
      ),
    ).toBeInTheDocument();

    // A fresh snapshot clears it.
    emit({ ...SNAPSHOT_PAYLOAD, computed_at: '2026-10-15T10:10:00.000Z' });
    await vi.waitFor(() => {
      expect(screen.queryByText(/may be out of date/)).not.toBeInTheDocument();
    });
  });
});

describe('App, onSnapshot', () => {
  it('hands each new snapshot to the element once', async () => {
    const fake = fakeHass();
    const onSnapshot = vi.fn();
    render(<App hassBox={{ latest: fake.hass }} config={DEFAULT_CONFIG} onSnapshot={onSnapshot} />);
    await screen.findByText(/devices need attention/);
    expect(onSnapshot).toHaveBeenCalledOnce();
    const first = onSnapshot.mock.calls[0]?.[0] as Snapshot | undefined;
    expect(first?.devices.length).toBeGreaterThan(0);

    // Re-renders that bring no new snapshot (a tab click) do not call it again.
    await user().click(screen.getByRole('tab', { name: /Connectivity/ }));
    expect(onSnapshot).toHaveBeenCalledOnce();
    fake.emit(SNAPSHOT_PAYLOAD);
    await vi.waitFor(() => {
      expect(onSnapshot).toHaveBeenCalledTimes(2);
    });
  });
});
