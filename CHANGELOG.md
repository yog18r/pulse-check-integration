# Changelog

What changed in each release of Pulse Check. The section for a version is
also its release notes on GitHub, which is what HACS shows when it offers
the update.

## Unreleased

### Added
- **One message when an integration is down.** When Home Assistant could
  not set an integration up, or keeps retrying, its offline devices no
  longer each get a message: one says what is wrong, such as "Shelly
  (Garage hub) cannot connect and keeps trying: Failed to connect", and
  lists them. The same goes for an integration that is running while
  every one of its devices, at least three, is offline, which points at
  its hub or connection. Reminders come as one message too. The card
  shows a line for each above the Connectivity list, with a link to the
  integration for administrators.
- **A repair when Zigbee2MQTT's availability feature is off.** Without it
  Zigbee2MQTT never marks a device unavailable, so a dead mains device is
  never noticed and a battery one only once it counts as quiet. Pulse
  Check reads the settings Zigbee2MQTT publishes over MQTT and says so
  under Settings → Repairs, with how to turn it on.

### Fixed
- A sparkline keeps the day (or hour) its window starts in, which it lost
  when history reads were combined in 0.2.21.
- Tapping *Mark charged* again while a battery counts as charging no longer
  records a second charge, so one Undo takes back the charge and the
  "charging now" mark together.
- A "charging now" mark moves with the rest when an entity with no device
  is given one by its integration.
- Each "it answered" line on the card goes ten seconds after its own
  answer; a later answer no longer keeps an earlier line up.
- The repair for blocked pings is not raised while *Ping before marking
  quiet* is off: a ping from the card's button is refused without it.
- A device that answers a ping no longer turns quiet again when a
  recompute already under way ends just after the answer: it wrote the
  older "last heard" time back over the answer's.

## 0.2.25 - 2026-12-12

### Added
- **A repair when the system does not allow network pings.** Pulse Check
  pings a device before marking it quiet. Where Home Assistant may not send
  pings (often in a container), it used to say so once in the log, easy to
  miss; now Settings → Repairs says so and how to allow them. It goes away
  by itself once a ping gets through, or when *Ping before marking quiet*
  is turned off. The card's ping button points there too.

## 0.2.24 - 2026-12-04

### Added
- **Ping a quiet device from the card.** Administrators get a 📶 button on
  each quiet row of the Connectivity tab. It asks the device whether it is
  there, as `pulse_check.ping` does, and says what came of it. One that
  answers counts as heard from and leaves the list; for one that cannot be
  asked, it says why.

### Changed
- Pulse Check has a category, *Computers & network › Monitoring*, the one
  Home Assistant gives Ping and Uptime Kuma, for browsing the Marketplace.

### Fixed
- The notes on how the workflows are pinned, 0.2.21's here included, said
  more than was true. The actions of the release workflow are fixed by
  their pinned commits. Hassfest and the HACS validation, which run on each
  push with a token that can only read, are pinned but run container
  images that are not, so what they run can change. The README now says so.

## 0.2.23 - 2026-11-28

### Fixed
- **A save made just as the options are saved is no longer lost.** Saving
  the options reloads Pulse Check. Work the old setup still had under way,
  such as a message being retried, could save after the reload had read
  the file, and its change was then written over the new setup's, or lost.
  Pulse Check now keeps one copy of its saved data across reloads, so such
  a save lands in the data the new setup uses. Removing Pulse Check also
  cancels a save still waiting to run, which could otherwise write the
  file back after it was deleted.

## 0.2.22 - 2026-11-23

### Changed
- **Mark charged means "charging now".** It used to record the charge and
  nothing more, so a battery charging slowly (a home battery on the grid,
  an EV) stayed on the Charge list and kept its warning until it had
  climbed out of the warning range by itself. Now it also counts as
  charging until the first of: its level is above its warning level (not
  "full", which many batteries never reach on purpose), its level falls
  below where it was when marked, or it has not risen for 6 hours. While
  it does, it is not low, leaves the Charge list, its phone notification is
  cleared and its row shows ⚡ charging. Undo takes the mark back with the
  charge. See *Charging now* in the README.

## 0.2.21 - 2026-11-20

### Added
- **Snooze indefinitely.** The card's 💤 menu has *Indefinitely* after 1, 7
  and 30 days, and `pulse_check.snooze` takes `indefinitely: true`. The
  device stays snoozed until it is unsnoozed, and shows as "💤
  indefinitely". Afterwards the card points out that ignoring the device
  in Pulse Check's per-device settings leaves it out altogether, snoozed
  list included, with a link to the settings for administrators.

### Changed
- **Actions check who is calling them.** Changing a device's settings
  (`set_device_settings`), re-reading history (`refresh`) and pinging a
  device (`ping`) are for administrators only, like the integration's
  options. Snoozing, marking a battery replaced or charged and maintenance
  mode need permission to control Pulse Check's entities, so a read-only
  user can no longer call them; every other user still can, from the card
  and the phone buttons. Automations are not affected.
- **The card's data follows each user's entity permissions**, as Home
  Assistant's states and history do. Home Assistant's own user groups can
  read every entity, so nothing changes for them; a user limited to some
  entities sees only the devices made of those.
- `set_device_settings` refuses a `battery_count` above 20, as the settings
  form already did.
- **One history request reads the recorder at most twice**, once in hours
  and once in days, however many batteries and window lengths it asks for.
- A notification that cannot be sent is logged without its text, which
  names devices and rooms.
- An IPv4 address written as IPv6 (`::ffff:192.168.1.50`) is judged and
  pinged as the IPv4 address it is.
- The card cuts a name, area, model or label from another integration to
  200 characters.
- The release and CI workflows run every action pinned to a commit, and
  leave no token in git's configuration.
- The README has a *Permissions and privacy* section.

### Fixed
- **The card works better with a screen reader and the keyboard.** A row
  is named by what it shows (the device, or on the Actions tab the
  instruction) and described by its battery level, last heard and
  details, which a screen reader used to skip. The tabs are one Tab stop,
  with the arrow keys, Home and End moving between them, and the snooze
  menu is named after its button.

## 0.2.20 - 2026-11-18

### Added
- **Download diagnostics.** Settings → Devices & services → Pulse Check →
  ⋮ → Download diagnostics now gives a file to attach to a bug report. It
  is made to be posted in public: devices are numbered instead of named,
  and it holds no entity or device ids, area names, IP addresses,
  notification targets or text typed into a setting. See *Reporting a
  problem* in the README.
- **`pulse_check.ping`** asks a device now whether it is there, the way it
  is asked before it is marked quiet, and responds with whether it
  answered, how it was asked (Z-Wave JS or a network ping) and the address
  pinged, or why it could not be asked. A device that answers counts as
  heard from. Try it under Developer tools → Actions.

### Changed
- The repair issue for a notify target that fails or no longer exists no
  longer has the target's name in its id, which Home Assistant includes in
  a diagnostics download. The issue still names the target. One raised by
  an earlier version is cleared and raised again under its new id.

## 0.2.19 - 2026-11-14

### Changed
- **Charging devices can be quiet again, with an option to give them
  longer.** 0.2.17 never marked a device on its charger quiet, so a wall
  tablet whose companion app stopped while plugged in was never reported.
  It is now judged like any other device. *Longer quiet time while
  charging* (off by default, at 1×) multiplies a charging or docked
  device's own quiet time, such as 2× or 3× for a robot vacuum that says
  nothing on its dock.
- **A restart no longer makes a silent device "heard just now".**
  Integrations write their cached values while Home Assistant starts,
  stamped as new. For a device Pulse Check remembers, those no longer
  count until its grace period is over, so its quiet timer is not reset.
  Zigbee2MQTT's `last_seen`, when turned on, now decides on its own.

### Fixed
- iPhones and iPads are recognised as charging: the iOS companion app
  writes `Charging` and `Full` with capitals.
- A digest that no target accepts is tried again every 15 minutes, four
  times in all, instead of being lost.
- The ping looks for a device's address in a safer order, and never takes
  a gateway, DNS or WAN address sensor for the device's own (the router
  would always answer). Saving the options no longer pings every quiet
  device again, and a system that does not allow pings says so once in
  the log.
- The ping no longer uses a device property Home Assistant has deprecated,
  which logged a warning and would stop working in 2027.10.
- A quiet time over a year set through `set_device_settings` could stop
  every refresh; it is now refused, as is a snooze over 10 years. A
  damaged record deeper in the saved file is left out like the rest.
- An entity with no device gets its transitions on its own logbook.
- Saving the options judges the last six hours' battery history again
  instead of reading it from the recorder once more.
- The card loads sparklines in batches the integration accepts, and tries
  a failed load again after two minutes.

## 0.2.18 - 2026-11-14

### Fixed
- **Pings go only to a device's own address.** Self-assigned (169.254.x.x,
  fe80::) and broadcast addresses are no longer pinged, and at most ten
  devices are asked at once.
- **A damaged saved file no longer stops Pulse Check starting.** An
  unreadable snooze, setting or history entry is left out, with a warning
  in the log, instead of failing the whole load.
- A ping that fails because of a bug is now logged as a warning, not
  hidden among devices that did not answer.
- Battery history reads no longer overlap, so a full read cannot drop
  what a catch-up read just found.
- `pulse_check.set_device_settings` refuses a name, area or battery type
  that is not text, or is longer than 100 characters.

## 0.2.17 - 2026-11-14

### Added
- **Asking before quiet.** When a device's quiet timer runs out, Pulse
  Check now asks it once whether it is still there: a Z-Wave node with
  Z-Wave JS's ping, any other device whose local IP address is known with
  a network ping. One that answers is not quiet, and its timer starts
  again. On by default; turn off *Ping before marking quiet* in the
  options if the occasional ping matters to a battery.

### Fixed
- **Devices on their charger are never quiet.** A docked robot vacuum or
  a phone plugged in often has nothing to report for days, so it was
  marked quiet while fine.

## 0.2.16 - 2026-11-12

### Added
- **Transitions in the logbook.** Each device's page now shows when Pulse
  Check found it offline, quiet or low on battery, and when that was
  resolved, beside its entities' history. The Logbook panel lists them
  too, whatever the device's notification policy.

## 0.2.15 - 2026-11-11

### Added
- **To look at.** The Connectivity tab lists working devices with a part
  that has stopped, such as a Hydrawise controller whose daily watering
  time is unavailable, under "🔍 to look at" beside the snoozed devices.
  Only main entities unavailable for 10 minutes or more count. They are
  listed for a look only: no alerts, and the severity is unchanged.
- **Phone notifications clear themselves.** When a problem goes away, its
  notification is removed from companion-app phones, so an overnight blip
  leaves nothing behind by morning. Reminders replace the earlier
  notification instead of stacking up. On by default; turn **Clear phone
  notifications once resolved** off under Notifications to keep them.

### Fixed
- **A Hydrawise controller showed as offline while connected.** Its daily
  watering time comes from a separate, slower cloud request and can be
  unavailable on its own. A device whose connectivity sensor reads "on"
  is no longer called offline, whatever its other entities show.
- **A switched-off device with a camera stayed online, "heard just now".**
  Home Assistant rewrites every camera and image entity each 5 minutes,
  and some (Moonraker's printer webcam) stay available when the hardware
  is off. They no longer count towards last heard, and decide offline
  only for a device that has nothing else.

## 0.2.14 - 2026-11-09

### Upgrading
- A device saved with **Rechargeable** unticked by an older version reads
  as "work it out from the history", as before.

### Added
- **A device's own battery levels.** Per-device settings take a warning
  and a critical level of their own, so a phone charged every night can
  warn at 10 % and be critical at 5 % instead of sending a critical
  message every evening. The card colours, counts and sorts it the same.
- **Charged or replaced, your call.** The old **Rechargeable** tick box
  could only force "charged". It is now a choice: work it out from the
  history (the default), **Charged** or **Replaced**, for when detection
  gets a device wrong. The `set_device_settings` action takes
  `rechargeable: false` for "replaced" and `battery_warning` /
  `battery_critical`.
- **Ignore a device from its own settings.** **Ignore this device** puts it
  on the general options' ignore list at once, without a reload, and the
  device stays in the per-device list so it can be taken back.

### Changed
- **Per-device settings open with a list of what is saved.** Configure →
  Per-device settings now lists every device that has settings or is
  ignored and what they are, such as "Kitchen H&T: 2 × CR2032 · quiet after
  48 h · weekly digest", then offers **Edit saved settings** (only those
  devices) or **Add settings for a device** (only devices without any),
  instead of one long list with ⚙ marks.
- **Saving returns to the list.** Changing several devices no longer means
  reopening Configure for each one; **Done** closes the dialog.
- **The settings form says what Pulse Check sees.** It opens with the
  battery level, whether it gets charged or replaced, and what an empty
  field falls back to, such as "quiet after 48 h" from a per-integration
  threshold.
- The card receives per-device settings once per update instead of twice.

### Fixed
- **Phones were listed as "Replace the battery".** The Actions tab, the
  shopping list and the **Mark replaced / Mark charged** button on phone
  notifications only treated a device as charged when it was ticked
  rechargeable. They now follow the same rule as the estimates: a phone,
  a robot vacuum or a battery whose history shows it gets charged is
  charged, unless its settings say otherwise.
- **"Last heard just now" after a restart.** Home Assistant gives every
  entity of an offline device a fresh timestamp when it starts, so a
  device last heard from hours before the restart read "last heard just
  now". Unavailable and unknown states no longer count as being heard
  from, and the last time a device was heard from is remembered across
  restarts.
- **Stored history no longer grows without end.** Each device keeps its
  newest 200 replacements and charges (a phone records one a day), and
  the history and snooze kept for a device or entity removed from Home
  Assistant are dropped after it has been gone a week.

## 0.2.13 - 2026-11-09

### Upgrading
- Per-device settings have moved from the card editor to the integration:
  **Settings → Devices & services → Pulse Check → Configure → Per-device
  settings**. Everything saved before is still there. The card editor links
  to it with **Open Pulse Check settings**.

### Changed
- **Per-device settings are in the integration's Configure dialog.** They
  were never card settings: every card and every notification uses them.
  Configure now opens with a choice between the general options and
  per-device settings; a device is picked from a list where ⚙ marks saved
  settings and ⚠ marks settings for something no longer found.

### Fixed
- **A battery that reports late gets its history read soon after.** One
  still unknown when Home Assistant started (a cloud integration such as
  FoxESS) waited up to six hours for its estimate and usual low; now it is
  read about two minutes after its first reading, on its own.

## 0.2.12 - 2026-11-09

### Added
- **Clear settings** in the card editor's per-device panel removes every
  setting saved for a device, and its chip with them.

### Fixed
- **Settings saved for something no longer found can be removed.** They
  show as "(no longer found)" in the editor, and the
  `pulse_check.set_device_settings` action accepts them, so they can be
  cleared. Before, they could not be changed at all.
- **Settings follow an entity onto its device.** When an integration gives
  a battery sensor a device (FoxESS did), what was saved for the sensor on
  its own (settings, snooze, replacement history) moves to the device,
  unless the device has settings of its own.
- The sort option reads "Soonest to replace first", matching "Next to
  replace", and the editor switches the older `battery_sort` to `sort`.

## 0.2.11 - 2026-11-09

### Added
- **Batteries charged every day get a time and their usual low.** A phone
  now shows how long until it reaches the warning level and the level
  it usually falls to before a charge, such as "charge in ~6h · usually
  lowest 24%". A home battery that never runs down to the warning level,
  such as one topped up by solar, shows its usual low alone, such as
  "usually lowest 47%". These used to show nothing. Nothing is notified
  from them.

### Changed
- **"Next to run out" is now "Next to replace".** It only considers
  batteries that get replaced, so a phone due a charge tonight never
  takes it over, and it always names one, even when the soonest is
  "more than a year". Existing installs keep the entity id
  `sensor.pulse_check_next_to_run_out`; the card's "replace soon" sort
  ignores charge estimates the same way.
- **A battery charged every day is recognised as one** from its hourly
  history, including a home battery that charges gradually. It used to
  switch between "charged" and "unknown" through the day. A lock whose
  reading glitches for a few hours is not mistaken for one, and robot
  vacuums count as charged like phones.
- **Estimates beyond a year read "more than a year" consistently**,
  however they were worked out, instead of flipping between "~15
  months" and "more than a year".
- The README, the card's notes and the blueprint describe everything up
  to 0.2.10, and the actions' device field says it takes any entity with
  no device, not only a battery sensor, in every language.

## 0.2.10 - 2026-11-08

### Fixed
- **Per-device battery sensors no longer hide problems.** With that option
  on, Pulse Check's own sensors on a device counted as the device
  reporting, so it never went quiet, and a device with a single battery
  entity could drop out of monitoring altogether. Pulse Check's own
  entities are now ignored when judging a device.
- **No more duplicate notifications** when a recompute started while a
  slow notification was still being sent.
- **Notifications that fail are retried**, every 15 minutes up to four
  times, instead of being counted as sent; so are the grouped messages of
  the per-integration limit and the maintenance summary. A notify target
  that does not exist or keeps failing appears under Settings, Repairs,
  and the repair clears once a message gets through or the target is
  taken out of the options.
- **Saving the options no longer pauses notifications for five minutes**,
  and a snooze or Done made just before saving is no longer lost.
- **A restart timeout shorter than the quiet period after start** no
  longer silently does nothing.
- **A battery reporting 100 % once is not a new battery.** A rise in level
  now has to hold for an hour before it counts as a replacement or charge,
  and Undo can take back one that was detected automatically.
- **The shopping-list example in the README works**: the attention sensor
  now has the `shopping` attribute it relied on.
- Devices that Home Assistant 2026.10 registers as child devices are
  treated as devices instead of loose entities, and a YAML entity removed
  from the configuration (an automation deleted from `automations.yaml`,
  say) reads as *not provided* rather than as a critical "unavailable".
- Removing Pulse Check deletes its saved data and repair issues.
- The card says when a snooze, Done or Undo fails, shows Undo only once
  the mark is recorded, and warns when its data is more than 15 minutes
  old. Its editor can now pick services and entities with no device.

### Changed
- Battery history is read from the recorder once per refresh instead of
  twice, and sparklines only fetch the batteries they don't have yet.

## 0.2.9 - 2026-11-08

### Added
- **Devices that don't come back after a restart are reported.** Until
  now a device had to work once after a restart before it could count as
  offline, so one that died while Home Assistant was off was never
  reported. Thirty minutes after the start, one still not seen working
  counts as offline, "offline since the restart". Change the wait under
  Configure, Notifications, "Offline if not back after a restart"; 0
  waits for ever, as before.

### Fixed
- **A restart no longer forgets devices that were already offline.** One
  still down after the restart was treated as fixed: a false "resolved"
  event (a message, with the blueprint's resolved option), and no more
  reminders or digest entries. It now stays offline until it comes back.
- **The startup timings in Configure keep their values.** "Quiet period
  after start" and "Confirm offline or quiet after" showed their defaults
  when the dialog was opened again, so saving it put them back.

## 0.2.8 - 2026-11-08

### Added
- **Services and entities with no device can be unavailable.** Pulse
  Check used to watch only hardware for being offline. Services such as
  Sun, AdGuard Home or Backup, and entities with no device such as
  template sensors, automations and helpers, now count as unavailable when
  they stop working: shown on the Connectivity tab and notified as
  "unavailable" under the critical policy. They are never quiet. Turn it
  off under Configure, Filters, "Watch services and entities with no
  device", or leave out a noisy one with the usual filters.

### Changed
- The README leads with installing from the Home Assistant Marketplace,
  which replaced HACS in Home Assistant 2026.11.

## 0.2.7 - 2026-11-08

### Added
- **Refresh prompt after updates.** A browser tab keeps running the card it
  loaded until the page is refreshed. When the installed version is newer
  than the card on screen, the card now says so and offers a Refresh button.
  This first shows after the update that follows this one.
- **Undo for Done.** After pressing Done on the Actions tab, "Marked … as
  replaced" stays on screen for ten seconds with an Undo button, so a
  mistaken tap no longer resets the device's battery cycle.
- **`pulse_check.undo_mark` action.** Takes back the most recent replacement
  or charge recorded by hand, with the cycle it closed. One detected
  automatically from a jump in level is left alone.
- **Keyboard support in the snooze menu.** It focuses the first option when
  it opens; the arrow keys, Home and End move between options, and Escape
  closes it.

### Changed
- **Sparklines arrive in one request.** The card used to fetch each
  battery's history separately; it now asks once for all of them, and the
  integration reads the recorder once per window length instead of once per
  battery.

### Under the hood
- Dependabot opens weekly update pull requests for the card's packages, the
  Python tools and the GitHub Actions.
- Development tools updated; an unused coverage tool removed; a test that
  failed now and then on CI fixed.

## 0.2.6 - 2026-10-30

### Fixed
- **"Configuration error" on a dashboard opened while Home Assistant
  starts.** The card's file was only served at the end of Pulse Check's
  setup, so a page loaded during startup could not load the card at all. It
  is now served from the integration's first setup step.

## 0.2.5 - 2026-10-28

### Upgrading
- The first restart after updating still runs the card your browser already
  had. Refresh the dashboard once; later restarts recover by themselves.

### Fixed
- **"Pulse Check integration not found" after a restart.** The card now
  tries again until Pulse Check answers and subscribes again after the
  connection comes back, so it fills in by itself instead of needing a page
  refresh. While Home Assistant is still starting it says it is connecting.

## 0.2.4 - 2026-10-28

### Added
- **"Not provided" instead of offline for leftover entities.** When an
  integration stops providing an entity, typically after an update, Home
  Assistant keeps it as an unavailable placeholder. A device made only of
  those used to read as offline and send critical notifications. While its
  integration is running it now reads as *not provided*: a warning on the
  Connectivity tab saying which integration no longer provides it, notified
  under the warning policy (the weekly digest by default). Delete it from
  the device page to clear it.

### Under the hood
- Releases are built with the newest Node 24, which includes the fix for
  CVE-2026-111497 (Node2Shell). Nothing that ships was affected.

## 0.2.3 - 2026-10-23

### Fixed
- **A failed firmware check no longer reads as offline.** A device with no
  primary entities, such as Home Assistant's SkyConnect, was judged by its
  firmware update entity, which goes unavailable whenever a firmware check
  fails. Settings and update checkers no longer decide whether a device is
  offline.

## 0.2.2 - 2026-10-22

### Added
- **A limit on offline and quiet messages per integration.** An outage
  outside Home Assistant, such as a network controller updating, used to
  send one message per device. Each integration now sends at most three an
  hour by default; the rest follow an hour later as one message listing
  those still unresolved. Each integration has its own allowance, and
  battery messages are never held back. Set it under Configure,
  Notifications; 0 turns it off.

### Fixed
- **The snooze menu is no longer cut off** at the bottom of the card. It
  opens upwards when there is no room below.

## 0.2.1 - 2026-10-16

### Upgrading
- The switch replaces `binary_sensor.pulse_check_maintenance_mode`, which
  is removed. Point any dashboard or automation that used it at the switch.

### Changed
- **Maintenance mode is a switch.** `switch.pulse_check_maintenance_mode` on
  the Pulse Check device page turns it on for the default length from the
  options, and off ends it at once. The `pulse_check.maintenance_mode`
  action still takes any number of hours.

## 0.2.0 - 2026-10-16

### Added
- **Maintenance mode.** Holds every notification back for a few hours, for
  planned work such as migrating a Zigbee coordinator. Problems are still
  tracked; when it ends, one message lists those that appeared meanwhile
  and are still there.
- **Buttons on phone notifications.** Instant notifications sent to the
  companion app offer Mark replaced (or Mark charged), Remind me later and
  Snooze 1 day.
- **Nine more languages**: German, French, Spanish, Dutch, Italian,
  Brazilian Portuguese, Polish, Simplified Chinese and Czech, for the
  settings dialogs, the notifications and the card. They are machine
  translations; corrections are welcome.

## 0.1.1 - 2026-10-16

### Fixed
- The screenshots and links in the README now show in HACS.

## 0.1.0 - 2026-10-16

The first release of the integration and its dashboard card in one install.

- **Detection** of low batteries, offline devices and devices that have gone
  quiet, across every integration, grouped by device.
- **Entities**: counts of devices needing attention, low and critical
  batteries, offline and quiet devices, the next battery to run out, and a
  problem binary sensor.
- **Notifications** once per change of state, never per update: instant
  with reminders, or collected into daily or weekly digests, chosen per
  device. A digest missed while Home Assistant was off is sent once after
  the next start.
- **Days left** for each battery from its own history, replacement
  tracking, and a note when a battery drains faster than it used to.
- **The dashboard card**, served by the integration and added to the card
  picker automatically, with Batteries, Connectivity and Actions tabs,
  snoozing, and per-device settings.
- Batteries with no device or registry entry, such as YAML template
  sensors, are watched too.
