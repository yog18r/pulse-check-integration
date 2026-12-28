/** Czech. Machine translated; corrections welcome. */
import type { Catalog } from './index';

export const cs: Catalog = {
  // -- the card ---------------------------------------------------------------
  'app.connecting': 'Připojování k Pulse Check',
  'app.connecting_detail': 'Okamžik.',
  'app.missing': 'Integrace Pulse Check nenalezena',
  'app.missing_detail':
    'Tato karta potřebuje integraci Pulse Check. Nainstalujte ji, přidejte ji v Nastavení → Zařízení a služby a pak tuto stránku znovu načtěte.',
  'app.error': 'Pulse Check není dostupný',
  'app.error_detail': 'Odběr se nezdařil.',
  'app.tabs_label': 'Zobrazení stavu zařízení',
  'app.maintenance': 'Režim údržby do {time}. Oznámení jsou zadržována.',
  'app.snoozed': {
    one: '{count} ztlumené',
    few: '{count} ztlumená',
    other: '{count} ztlumených',
  },
  'app.show': 'zobrazit',
  'app.hide': 'skrýt',
  'app.look_at': {
    one: '{count} ke kontrole',
    few: '{count} ke kontrole',
    other: '{count} ke kontrole',
  },
  'app.look_at_title':
    'Online, ale některé jejich entity jsou už chvíli nedostupné. Jen pro přehled, bez upozornění.',
  'app.updated':
    'Pulse Check byl aktualizován na {version}. Obnovte stránku pro načtení nové karty.',
  'app.refresh': 'Obnovit',
  'app.stale': 'Pulse Check byl naposledy aktualizován {time}; data níže mohou být zastaralá.',
  'undo.replaced': '{name} označeno jako vyměněné.',
  'undo.charged': '{name} označeno jako nabité.',
  'undo.undo': 'Zpět',
  'failed.snooze': '{name} se nepodařilo ztlumit.',
  'failed.unsnooze': 'Ztlumení {name} se nepodařilo zrušit.',
  'failed.replaced': '{name} se nepodařilo označit jako vyměněné.',
  'failed.charged': '{name} se nepodařilo označit jako nabité.',
  'failed.undo': 'Označení {name} se nepodařilo vrátit zpět.',

  'tab.batteries': 'Baterie',
  'tab.connectivity': 'Připojení',
  'tab.actions': 'Úkoly',

  'headline.ok': 'Všechna zařízení v pořádku',
  'headline.attention': {
    one: '{count} zařízení vyžaduje pozornost',
    few: '{count} zařízení vyžadují pozornost',
    other: '{count} zařízení vyžaduje pozornost',
  },
  'breakdown.low': {
    one: '{count} slabá baterie',
    few: '{count} slabé baterie',
    other: '{count} slabých baterií',
  },
  'breakdown.offline': { one: '{count} offline', few: '{count} offline', other: '{count} offline' },
  'breakdown.quiet': {
    one: '{count} se neozývá',
    few: '{count} se neozývají',
    other: '{count} se neozývá',
  },
  'breakdown.not_provided': {
    one: '{count} neposkytováno',
    few: '{count} neposkytována',
    other: '{count} neposkytováno',
  },

  'empty.no_batteries': 'Žádná zařízení na baterie',
  'empty.no_batteries_detail': 'Nic tady neběží na baterie.',
  'empty.batteries_ok': 'Žádné problémy s bateriemi',
  'empty.batteries_ok_detail': 'Každá baterie je nad prahem varování.',
  'empty.online': 'Všechna zařízení online',
  'empty.online_detail': 'Žádné zařízení není offline ani se neobvykle dlouho neozývá.',
  'empty.actions': 'Není co dělat',

  // -- one device row ---------------------------------------------------------
  'row.offline': 'Offline',
  'row.unavailable': 'Nedostupné',
  'row.not_provided': 'Neposkytováno',
  'row.not_provided_by': 'už neposkytováno integrací {integration}',
  'row.quiet': 'Neozývá se',
  'row.online': 'Online',
  'row.unavailable_parts': 'Nedostupné: {names}',
  'row.charging': 'nabíjí se',
  'row.charging_title': 'Nabíjí se',
  'row.snoozed_until': 'do {date}',
  'row.unusual_title': 'Ve srovnání s vlastní historií tohoto zařízení',
  'row.heard': 'ozvalo se {time}',
  'row.last_heard': 'naposledy se ozvalo {time}',
  'row.limit': 'limit {hours}',
  'row.left': 'zbývá {days}',
  'row.charge_in': 'nabít za {days}',
  'row.usual_low': 'obvykle nejníže {level} %',
  'row.year_plus': 'zbývá více než rok',
  'row.estimate_high': '{basis} (vysoká spolehlivost)',
  'row.estimate_medium': '{basis} (střední spolehlivost)',
  'row.estimate_low': '{basis} (nízká spolehlivost)',
  'row.estimate_fallback': 'Odhad integrace Pulse Check',
  'row.done': 'Hotovo',
  'row.done_label': 'Označit {name} jako hotové',
  'row.done_title': 'Zaznamenat, že tato baterie byla vyměněna nebo nabita',

  'battery.low': 'Slabá',
  'battery.ok': 'OK',

  'snooze.title': 'Ztlumit: na čas skrýt toto zařízení',
  'snooze.label': 'Ztlumit {name}',
  'snooze.until_title': 'Ztlumeno do {date}. Kliknutím ztlumení zrušíte.',
  'snooze.unsnooze_label': 'Zrušit ztlumení {name}',
  'snooze.days': { one: '{count} den', few: '{count} dny', other: '{count} dní' },
  'snooze.indefinitely': 'Na neurčito',
  'snooze.indefinitely_title': 'Uspáno na neurčito. Kliknutím probudíte.',
  'row.snoozed_indefinitely': 'na neurčito',
  'hint.snoozed_indefinitely':
    '{name} zůstane uspáno, dokud ho neprobudíte. Pokud ho v Pulse Check nechcete vidět vůbec, ignorujte ho raději v nastavení jednotlivých zařízení Pulse Check.',
  'hint.dismiss': 'Rozumím',

  'row.ping_label': 'Pingnout {name}',
  'row.pinging_label': 'Probíhá ping: {name}…',
  'row.ping_title': 'Ping: zeptat se zařízení hned teď, zda je dostupné',
  'ping.answered': '{name}: odpověď přišla, počítá se jako ozvané právě teď.',
  'ping.no_answer': '{name}: žádná odpověď. Zařízení může být vypnuté, mimo dosah nebo uspané.',
  'ping.no_address':
    '{name}: nelze pingnout, Home Assistant nezná adresu. Má-li zařízení vypnutý senzor IP adresy, zapněte ho.',
  'ping.part_of_another_device':
    '{name}: je součástí jiného zařízení, samostatně ho nelze pingnout.',
  'ping.zwave_unavailable': 'Z-Wave JS nemohl pingnout {name}.',
  'ping.pings_not_allowed':
    '{name}: ping neproběhl, tento systém nepovoluje síťové pingy. Nastavení → Opravy říká, jak je povolit.',
  'ping.failed': '{name}: při pingu se něco pokazilo. Důvod může být v protokolu Home Assistantu.',
  'failed.ping': '{name}: ping se nezdařil.',

  'rows.show_more': {
    one: 'Zobrazit další {count}',
    few: 'Zobrazit další {count}',
    other: 'Zobrazit dalších {count}',
  },
  'rows.show_less': 'Zobrazit méně',

  'outage.name': '{integration} ({title})',
  'outage.failed': '{integration} se nepodařilo spustit',
  'outage.failed_reason': '{integration} se nepodařilo spustit: {reason}',
  'outage.retrying': '{integration} se nemůže připojit a zkouší to znovu',
  'outage.retrying_reason': '{integration} se nemůže připojit a zkouší to znovu: {reason}',
  'outage.unreachable':
    'Všechna zařízení {integration} jsou offline: zkontrolujte hub, cloudovou službu nebo připojení',
  'outage.devices': {
    one: '{count} zařízení offline',
    few: '{count} zařízení offline',
    other: '{count} zařízení offline',
  },
  'outage.open': 'Otevřít',

  'integration.title': 'Integrace: {platform}',
  'integration.phone': 'Telefon',
  'integration.unknown': 'Neznámé',

  'spark.title': {
    one: 'Trend za {count} den: {first}% → {last}%',
    few: 'Trend za {count} dny: {first}% → {last}%',
    other: 'Trend za {count} dní: {first}% → {last}%',
  },
  'spark.title_day': 'Trend za poslední den: {first}% → {last}%',

  // -- time and durations -----------------------------------------------------
  'time.never': 'nikdy',
  'time.just_now': 'právě teď',
  'unit.minutes': '{n} min',
  'unit.hours': '{n} h',
  'unit.days': '{n} d',
  'unit.weeks': '{n} týd.',
  'unit.months': '{n} měs.',
  'days_left.year_plus': '1 r.+',

  // -- the Actions tab --------------------------------------------------------
  'actions.to_buy': 'Koupit:',
  'actions.unknown_type': 'neznámý',
  'actions.hint':
    'Nastavte typ a počet baterií v editoru karty (Nastavení jednotlivých zařízení), aby byl seznam přesný.',
  'actions.replace': 'Vyměnit',
  'actions.charge': 'Nabít',
  'action.replace_one': 'Vyměnit {type} v {name}',
  'action.replace_many': 'Vyměnit {count} × {type} v {name}',
  'action.replace_unknown': 'Vyměnit baterii v {name}',
  'action.charge': 'Nabít {name}',

  // -- groups -----------------------------------------------------------------
  'group.no_area': 'Bez oblasti',
  'type.lock': 'Zámky',
  'type.cover': 'Rolety a žaluzie',
  'type.vacuum': 'Vysavače',
  'type.phone': 'Telefony a lokátory',
  'type.media': 'Přehrávače médií',
  'type.remote': 'Ovladače',
  'type.climate': 'Klima',
  'type.motion': 'Pohybové senzory',
  'type.contact': 'Kontaktní senzory',
  'type.light': 'Světla',
  'type.switch': 'Spínače',
  'type.other': 'Ostatní',

  // -- words the integration sends in English (see serverText.ts) --------------
  'basis.trend': 'trend v aktuálním cyklu',
  'basis.flat': {
    one: 'beze změny {count} den',
    few: 'beze změny {count} dny',
    other: 'beze změny {count} dní',
  },
  'basis.slow': {
    one: 'pomalé vybíjení za {count} den',
    few: 'pomalé vybíjení za {count} dny',
    other: 'pomalé vybíjení za {count} dní',
  },
  'basis.cycles': {
    one: 'z {count} předchozího cyklu o délce ~{days} dní',
    few: 'z {count} předchozích cyklů o délce ~{days} dní',
    other: 'z {count} předchozích cyklů o délce ~{days} dní',
  },
  'basis.charge': 'do potřeby nabití',
  'unusual.faster': 'vybíjí se {factor}× rychleji než obvykle',
  'unusual.drop': 'úroveň náhle klesla',

  // -- the editor -------------------------------------------------------------
  'editor.title': 'Název',
  'editor.no_title': 'Bez názvu',
  'editor.tabs': 'Záložky',
  'editor.default_tab': 'Výchozí záložka',
  'editor.group_by': 'Seskupit podle',
  'group.none': 'Bez seskupení',
  'group.area': 'Oblast',
  'group.integration': 'Integrace',
  'group.device_type': 'Typ zařízení',
  'editor.sort': 'Řazení',
  'sort.level': 'Nejnižší úroveň první',
  'sort.name': 'Název',
  'sort.replace_soon': 'Nejdříve k výměně',
  'editor.rows': 'Řádků na záložku',
  'editor.all_rows': 'Zobrazit všechny řádky',
  'editor.sparklines': 'Minigrafy trendu',
  'editor.over': 'za',
  'editor.days': 'dní',
  'editor.sparkline_days': 'Dny minigrafu',
  'editor.problems_only': 'Záložka Baterie: jen problémy',
  'editor.areas': 'Oblasti zobrazené na této kartě',
  'editor.areas_hint':
    'Zrušte zaškrtnutí oblasti, chcete-li její zařízení z této karty vynechat. Integrace je dál sleduje.',
  'editor.integrations': 'Integrace zobrazené na této kartě',
  'editor.device_types': 'Typy zařízení zobrazené na této kartě',
  'editor.note':
    'Co se vůbec sleduje, prahy, pravidla neozývání, výjimky a oznámení se nastavují v integraci: Nastavení → Zařízení a služby → Pulse Check → Konfigurovat. Seznamy výše mění jen to, co ukazuje tato karta.',
  'keep.stray_title': 'Z YAML; v této instanci nenalezeno',

  'editor.device_settings': 'Nastavení zařízení',
  'editor.device_settings_hint':
    'Název, oblast, údaje o baterii, doba neozývání a pravidlo oznámení zařízení jsou nyní v nastavení integrace Pulse Check (Konfigurovat → Nastavení zařízení), protože platí pro každou kartu i pro oznámení, nejen pro tuto.',
  'editor.device_settings_link': 'Otevřít nastavení Pulse Check',

  'battery_type.builtin': 'Vestavěná nabíjecí',
  'battery_type.li_ion_pack': 'Li-ion sada',
  'battery_type.nimh_pack': 'NiMH sada',

  // -- YAML errors, shown on the card and in the editor -------------------------
  'config.mapping': 'Konfigurace karty musí být mapování YAML (dvojice klíč: hodnota).',
  'config.one_of': '„{key}“ musí být jedno z: {allowed}.',
  'config.list': '„{key}“ musí být seznam názvů nebo ID.',
  'config.boolean': '„{key}“ musí být true nebo false.',
  'config.title': '„title“ musí být text.',
  'config.show_tabs': '„show_tabs“ musí být neprázdný seznam obsahující jen: {allowed}.',
  'config.default_tab_missing': '„default_tab“ ({tab}) není v „show_tabs“.',
  'config.max_rows': '„max_rows“ musí být celé číslo alespoň 1, nebo „all“.',
  'config.sparkline_days': '„sparkline_days“ musí být celý počet dní od 1 do {max}.',

  // -- the dashboard's card picker --------------------------------------------
  'card.name': 'Karta Pulse Check',
  'card.description':
    'Úrovně baterií, offline zařízení a zařízení, která se přestala ozývat, napříč všemi integracemi.',
};
