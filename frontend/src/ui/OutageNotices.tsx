/**
 * Integrations that are down, one line each, above the Connectivity list.
 *
 * "Shelly (Living room) failed to start: could not connect · 3 devices
 * offline", with a link to the integration's page for administrators, the
 * only ones who may open it. The integration decides what counts as down
 * (`outages.py`); the card only words it.
 */
import { navigateTo } from '../card/navigation';
import type { Outage } from '../card/snapshot';
import type { Translator } from '../i18n';
import { useT } from './i18n';

/** What is wrong with the integration, in one line: the same words as its notification. */
export function outageHeading(outage: Outage, t: Translator): string {
  const name =
    outage.title !== '' && outage.title.toLowerCase() !== outage.integration.toLowerCase()
      ? t.t('outage.name', { integration: outage.integration, title: outage.title })
      : outage.integration;
  if (outage.kind === 'unreachable') return t.t('outage.unreachable', { integration: name });
  if (outage.reason) {
    return t.t(`outage.${outage.kind}_reason`, { integration: name, reason: outage.reason });
  }
  return t.t(`outage.${outage.kind}`, { integration: name });
}

/** Home Assistant's page for one integration, where its entries and their errors show. */
export function integrationPage(domain: string): string {
  return `/config/integrations/integration/${encodeURIComponent(domain)}`;
}

export function OutageNotices({ outages, isAdmin }: { outages: Outage[]; isAdmin: boolean }) {
  const t = useT();
  if (outages.length === 0) return null;
  return (
    <div className="outages" role="status">
      {outages.map((outage) => {
        const page = integrationPage(outage.domain);
        return (
          <p key={outage.entryId} className="notice" data-kind="error">
            <span>
              ⚠️ {outageHeading(outage, t)} · {t.tn('outage.devices', outage.deviceIds.length)}
            </span>
            {isAdmin && (
              <a
                className="noticebutton"
                href={page}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  navigateTo(page);
                }}
              >
                {t.t('outage.open')}
              </a>
            )}
          </p>
        );
      })}
    </div>
  );
}
