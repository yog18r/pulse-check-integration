/** German. Machine translated; corrections welcome. */
import type { Catalog } from './index';

export const de: Catalog = {
  // -- the card ---------------------------------------------------------------
  'app.connecting': 'Verbindung zu Pulse Check',
  'app.connecting_detail': 'Einen Moment.',
  'app.missing': 'Pulse Check-Integration nicht gefunden',
  'app.missing_detail':
    'Diese Karte braucht die Pulse Check-Integration. Installiere sie, füge sie unter Einstellungen → Geräte & Dienste hinzu und lade diese Seite neu.',
  'app.error': 'Pulse Check nicht erreichbar',
  'app.error_detail': 'Das Abonnement ist fehlgeschlagen.',
  'app.tabs_label': 'Ansichten zum Gerätezustand',
  'app.maintenance': 'Wartungsmodus bis {time}. Benachrichtigungen werden zurückgehalten.',
  'app.snoozed': { one: '{count} pausiert', other: '{count} pausiert' },
  'app.show': 'anzeigen',
  'app.hide': 'ausblenden',
  'app.look_at': { one: '{count} zum Prüfen', other: '{count} zum Prüfen' },
  'app.look_at_title':
    'Online, aber einige ihrer Entitäten sind seit einer Weile nicht verfügbar. Nur zur Übersicht, ohne Benachrichtigung.',
  'app.updated':
    'Pulse Check wurde auf {version} aktualisiert. Neu laden, um die neue Karte zu verwenden.',
  'app.refresh': 'Neu laden',
  'app.stale':
    'Pulse Check wurde zuletzt {time} aktualisiert; die Daten unten sind womöglich veraltet.',
  'undo.replaced': '{name} als ersetzt markiert.',
  'undo.charged': '{name} als geladen markiert.',
  'undo.undo': 'Rückgängig',
  'failed.snooze': '{name} konnte nicht pausiert werden.',
  'failed.unsnooze': 'Pause für {name} konnte nicht beendet werden.',
  'failed.replaced': '{name} konnte nicht als ersetzt markiert werden.',
  'failed.charged': '{name} konnte nicht als geladen markiert werden.',
  'failed.undo': 'Markierung von {name} konnte nicht rückgängig gemacht werden.',

  'tab.batteries': 'Batterien',
  'tab.connectivity': 'Verbindung',
  'tab.actions': 'Aktionen',

  'headline.ok': 'Alle Geräte OK',
  'headline.attention': {
    one: '{count} Gerät braucht Aufmerksamkeit',
    other: '{count} Geräte brauchen Aufmerksamkeit',
  },
  'breakdown.low': { one: '{count} schwache Batterie', other: '{count} schwache Batterien' },
  'breakdown.offline': { one: '{count} offline', other: '{count} offline' },
  'breakdown.quiet': { one: '{count} stumm', other: '{count} stumm' },
  'breakdown.not_provided': {
    one: '{count} nicht bereitgestellt',
    other: '{count} nicht bereitgestellt',
  },

  'empty.no_batteries': 'Keine batteriebetriebenen Geräte',
  'empty.no_batteries_detail': 'Hier läuft nichts mit Batterien.',
  'empty.batteries_ok': 'Keine Batterieprobleme',
  'empty.batteries_ok_detail': 'Jede Batterie liegt über der Warnschwelle.',
  'empty.online': 'Alle Geräte online',
  'empty.online_detail': 'Keine Geräte sind offline oder ungewöhnlich lange stumm.',
  'empty.actions': 'Nichts zu tun',

  // -- one device row ---------------------------------------------------------
  'row.offline': 'Offline',
  'row.unavailable': 'Nicht verfügbar',
  'row.not_provided': 'Nicht bereitgestellt',
  'row.not_provided_by': 'von {integration} nicht mehr bereitgestellt',
  'row.quiet': 'Stumm',
  'row.online': 'Online',
  'row.unavailable_parts': 'Nicht verfügbar: {names}',
  'row.charging': 'lädt',
  'row.charging_title': 'Wird geladen',
  'row.snoozed_until': 'bis {date}',
  'row.unusual_title': 'Verglichen mit dem eigenen Verlauf dieses Geräts',
  'row.heard': 'gemeldet {time}',
  'row.last_heard': 'zuletzt gemeldet {time}',
  'row.limit': 'Grenze {hours}',
  'row.left': 'noch {days}',
  'row.charge_in': 'laden in {days}',
  'row.usual_low': 'fällt meist auf {level} %',
  'row.year_plus': 'noch mehr als ein Jahr',
  'row.estimate_high': '{basis} (hohe Sicherheit)',
  'row.estimate_medium': '{basis} (mittlere Sicherheit)',
  'row.estimate_low': '{basis} (geringe Sicherheit)',
  'row.estimate_fallback': 'Geschätzt von der Pulse Check-Integration',
  'row.done': 'Erledigt',
  'row.done_label': '{name} als erledigt markieren',
  'row.done_title': 'Festhalten, dass diese Batterie ersetzt oder geladen wurde',

  'battery.low': 'Schwach',
  'battery.ok': 'OK',

  'snooze.title': 'Pausieren: dieses Gerät eine Weile ausblenden',
  'snooze.label': '{name} pausieren',
  'snooze.until_title': 'Pausiert bis {date}. Klicken, um die Pause zu beenden.',
  'snooze.unsnooze_label': 'Pause für {name} beenden',
  'snooze.days': { one: '{count} Tag', other: '{count} Tage' },
  'snooze.indefinitely': 'Unbegrenzt',
  'snooze.indefinitely_title': 'Unbegrenzt stummgeschaltet. Klicken zum Aufheben.',
  'row.snoozed_indefinitely': 'unbegrenzt',
  'hint.snoozed_indefinitely':
    '{name} bleibt stummgeschaltet, bis du es aufhebst. Wenn du es in Pulse Check gar nicht mehr sehen willst, ignoriere es stattdessen in den Geräteeinstellungen von Pulse Check.',
  'hint.dismiss': 'Verstanden',

  'row.ping_label': '{name} anpingen',
  'row.pinging_label': '{name} wird angepingt…',
  'row.ping_title': 'Ping: dieses Gerät jetzt fragen, ob es da ist',
  'ping.answered': '{name} hat geantwortet und gilt als jetzt gehört.',
  'ping.no_answer':
    '{name} hat nicht geantwortet. Es ist vielleicht aus, außer Reichweite oder schläft.',
  'ping.no_address':
    '{name} kann nicht angepingt werden: Home Assistant kennt die Adresse nicht. Hat das Gerät einen ausgeschalteten Sensor für die IP-Adresse, schalte ihn ein.',
  'ping.part_of_another_device':
    '{name} ist Teil eines anderen Geräts und kann nicht einzeln angepingt werden.',
  'ping.zwave_unavailable': 'Z-Wave JS konnte {name} nicht anpingen.',
  'ping.pings_not_allowed':
    '{name} wurde nicht angepingt: Dieses System erlaubt keine Netzwerk-Pings. Unter Einstellungen → Reparaturen steht, wie man sie erlaubt.',
  'ping.failed':
    'Beim Anpingen von {name} ist etwas schiefgegangen. Vielleicht steht der Grund im Protokoll von Home Assistant.',
  'failed.ping': '{name} konnte nicht angepingt werden.',

  'rows.show_more': { one: '{count} weitere anzeigen', other: '{count} weitere anzeigen' },
  'rows.show_less': 'Weniger anzeigen',

  'outage.name': '{integration} ({title})',
  'outage.failed': '{integration} konnte nicht starten',
  'outage.failed_reason': '{integration} konnte nicht starten: {reason}',
  'outage.retrying': '{integration} kann keine Verbindung herstellen und versucht es weiter',
  'outage.retrying_reason':
    '{integration} kann keine Verbindung herstellen und versucht es weiter: {reason}',
  'outage.unreachable':
    'Alle Geräte von {integration} sind offline: Prüfe Hub, Cloud-Dienst oder Verbindung',
  'outage.devices': { one: '{count} Gerät offline', other: '{count} Geräte offline' },
  'outage.open': 'Öffnen',

  'integration.title': 'Integration: {platform}',
  'integration.phone': 'Telefon',
  'integration.unknown': 'Unbekannt',

  'spark.title': {
    one: 'Trend über {count} Tag: {first}% → {last}%',
    other: 'Trend über {count} Tage: {first}% → {last}%',
  },
  'spark.title_day': 'Trend des letzten Tages: {first}% → {last}%',

  // -- time and durations -----------------------------------------------------
  'time.never': 'nie',
  'time.just_now': 'gerade eben',
  'unit.minutes': '{n} Min.',
  'unit.hours': '{n} Std.',
  'unit.days': '{n} Tg.',
  'unit.weeks': '{n} Wo.',
  'unit.months': '{n} Mon.',
  'days_left.year_plus': '1 J.+',

  // -- the Actions tab --------------------------------------------------------
  'actions.to_buy': 'Zu kaufen:',
  'actions.unknown_type': 'unbekannt',
  'actions.hint':
    'Lege Batterietyp und -anzahl im Karteneditor fest (Einstellungen pro Gerät), damit die Liste genau ist.',
  'actions.replace': 'Ersetzen',
  'actions.charge': 'Laden',
  'action.replace_one': '{type} in {name} ersetzen',
  'action.replace_many': '{count} × {type} in {name} ersetzen',
  'action.replace_unknown': 'Batterie in {name} ersetzen',
  'action.charge': '{name} laden',

  // -- groups -----------------------------------------------------------------
  'group.no_area': 'Kein Bereich',
  'type.lock': 'Schlösser',
  'type.cover': 'Abdeckungen und Rollos',
  'type.vacuum': 'Staubsauger',
  'type.phone': 'Telefone und Tracker',
  'type.media': 'Mediaplayer',
  'type.remote': 'Fernbedienungen',
  'type.climate': 'Klima',
  'type.motion': 'Bewegungsmelder',
  'type.contact': 'Kontaktsensoren',
  'type.light': 'Lichter',
  'type.switch': 'Schalter',
  'type.other': 'Sonstige',

  // -- words the integration sends in English (see serverText.ts) --------------
  'basis.trend': 'Trend im aktuellen Zyklus',
  'basis.flat': { one: 'seit {count} Tag unverändert', other: 'seit {count} Tagen unverändert' },
  'basis.slow': {
    one: 'langsame Entladung über {count} Tag',
    other: 'langsame Entladung über {count} Tage',
  },
  'basis.cycles': {
    one: 'aus {count} früheren Zyklus von ~{days} Tagen',
    other: 'aus {count} früheren Zyklen von ~{days} Tagen',
  },
  'basis.charge': 'bis Laden nötig ist',
  'unusual.faster': 'entlädt sich {factor}× schneller als üblich',
  'unusual.drop': 'Stand plötzlich gefallen',

  // -- the editor -------------------------------------------------------------
  'editor.title': 'Titel',
  'editor.no_title': 'Kein Titel',
  'editor.tabs': 'Tabs',
  'editor.default_tab': 'Standard-Tab',
  'editor.group_by': 'Gruppieren nach',
  'group.none': 'Keine Gruppierung',
  'group.area': 'Bereich',
  'group.integration': 'Integration',
  'group.device_type': 'Gerätetyp',
  'editor.sort': 'Sortierung',
  'sort.level': 'Niedrigster Stand zuerst',
  'sort.name': 'Name',
  'sort.replace_soon': 'Als Nächstes zu wechseln zuerst',
  'editor.rows': 'Zeilen pro Tab',
  'editor.all_rows': 'Alle Zeilen anzeigen',
  'editor.sparklines': 'Trend-Sparklines',
  'editor.over': 'über',
  'editor.days': 'Tage',
  'editor.sparkline_days': 'Sparkline-Tage',
  'editor.problems_only': 'Tab Batterien: nur Probleme',
  'editor.areas': 'Auf dieser Karte angezeigte Bereiche',
  'editor.areas_hint':
    'Entferne den Haken bei einem Bereich, um seine Geräte von dieser Karte auszuschließen. Die Integration überwacht sie weiterhin.',
  'editor.integrations': 'Auf dieser Karte angezeigte Integrationen',
  'editor.device_types': 'Auf dieser Karte angezeigte Gerätetypen',
  'editor.note':
    'Was überhaupt überwacht wird, Schwellenwerte, Stumm-Regeln, Ausschlüsse und Benachrichtigungen werden in der Integration festgelegt: Einstellungen → Geräte & Dienste → Pulse Check → Konfigurieren. Die Listen oben ändern nur, was diese Karte zeigt.',
  'keep.stray_title': 'Aus YAML; in dieser Instanz nicht gefunden',

  'editor.device_settings': 'Einstellungen pro Gerät',
  'editor.device_settings_hint':
    'Name, Bereich, Batterieangaben, Stumm-Schwelle und Benachrichtigungsregel eines Geräts liegen jetzt in den Einstellungen der Pulse-Check-Integration (Konfigurieren → Einstellungen pro Gerät), weil sie für jede Karte und für Benachrichtigungen gelten, nicht nur für diese.',
  'editor.device_settings_link': 'Pulse-Check-Einstellungen öffnen',

  'battery_type.builtin': 'Eingebauter Akku',
  'battery_type.li_ion_pack': 'Li-Ionen-Akkupack',
  'battery_type.nimh_pack': 'NiMH-Akkupack',

  // -- YAML errors, shown on the card and in the editor -------------------------
  'config.mapping': 'Die Kartenkonfiguration muss eine YAML-Zuordnung sein (Schlüssel: Wert).',
  'config.one_of': '"{key}" muss eines davon sein: {allowed}.',
  'config.list': '"{key}" muss eine Liste von Namen oder IDs sein.',
  'config.boolean': '"{key}" muss true oder false sein.',
  'config.title': '"title" muss Text sein.',
  'config.show_tabs': '"show_tabs" muss eine nicht leere Liste sein, die nur enthält: {allowed}.',
  'config.default_tab_missing': '"default_tab" ({tab}) ist nicht in "show_tabs".',
  'config.max_rows': '"max_rows" muss eine ganze Zahl ab 1 oder "all" sein.',
  'config.sparkline_days':
    '"sparkline_days" muss eine ganze Zahl von Tagen zwischen 1 und {max} sein.',

  // -- the dashboard's card picker --------------------------------------------
  'card.name': 'Pulse Check-Karte',
  'card.description':
    'Batteriestände sowie offline und stumm gewordene Geräte über alle Integrationen hinweg.',
};
