// SPDX-License-Identifier: GPL-3.0-or-later
// Popup (M7). Plain DOM, no framework (target: interactive < 100 ms).
// Permission requests are issued synchronously inside the click handler (user gesture).

import { ext } from '../platform/browser';
import { localize, send, t } from '../shared/i18n';
import type { DomainChoice, SiteInfo } from '../shared/messages';
import type { Overview } from '../background/overview';
import { hostPatterns, modeAtLeast, type Mode } from '../shared/settings';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
let tabId = -1;
let info: SiteInfo | null = null;

const MODE_HELP: Record<string, string> = { basic: 'modeBasicHelp', optimal: 'modeOptimalHelp', complete: 'modeCompleteHelp' };

function render(): void {
  if (!info) return;
  $('unsupported').hidden = info.supported;
  $('site').hidden = !info.supported;
  $('picker').hidden = !info.supported;
  if (!info.supported) return;
  $('host').textContent = info.host;
  // Enterprise policy lock (M19): everything that changes settings is read-only.
  $('managed').hidden = !info.locked;
  for (const id of ['toggle', 'picker', 'grant', 'broken', 'aab-raise', 'aab-pause']) ($(id) as HTMLButtonElement).disabled = info.locked;
  ($('aab-raise') as HTMLButtonElement).hidden = info.mode === 'complete';
  for (const sel of document.querySelectorAll<HTMLSelectElement>('#overview-list select')) sel.disabled = info.locked;
  const on = info.mode !== 'off';
  const toggle = $('toggle');
  toggle.setAttribute('aria-checked', String(on));
  toggle.title = on ? t('popupOn') : t('popupOff');
  ($('modes') as HTMLFieldSetElement).disabled = !on || info.locked;
  const shownMode = on ? info.mode : info.defaultMode;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) r.checked = r.value === shownMode;
  $('mode-help').textContent = t(MODE_HELP[shownMode] ?? 'modeBasicHelp');
  $('access').hidden = !(on && modeAtLeast(info.mode, 'optimal') && !info.hasHostAccess);
  $('anti-adblock').hidden = !info.antiAdblock;
  $('counter').hidden = info.blockedCount === null;
  $('count').textContent = String(info.blockedCount ?? 0);
}

async function refresh(): Promise<void> {
  // ?tabId= lets automated tests open the popup as a page for a specific tab.
  const forced = Number(new URLSearchParams(location.search).get('tabId'));
  const tab = forced ? await ext.tabs.get(forced) : (await ext.tabs.query({ active: true, currentWindow: true }))[0];
  tabId = tab?.id ?? -1;
  info = await send<SiteInfo>({ type: 'site:get', tabId, url: tab?.url ?? '' });
  render();
  // Interactive marker for the performance benchmark (popup < 100 ms).
  if (!document.documentElement.dataset.ready) {
    performance.mark('ss-ready');
    document.documentElement.dataset.ready = '1';
  }
}

function requestSiteAccess(host: string): Promise<boolean> {
  // Must be called synchronously from a user gesture.
  return ext.permissions.request({ origins: hostPatterns(host) }).catch(() => false);
}

async function setMode(mode: Mode): Promise<void> {
  if (!info?.host) return;
  $('status').textContent = t('popupReloadHint');
  await send({ type: 'site:setMode', host: info.host, mode, tabId });
  await refresh();
}

localize();

$('toggle').addEventListener('click', () => {
  if (!info?.host) return;
  void setMode(info.mode === 'off' ? info.defaultMode : 'off');
});

for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
  radio.addEventListener('change', () => {
    if (!info?.host) return;
    const mode = radio.value as Mode;
    const needsAccess = modeAtLeast(mode, 'optimal') && !info.hasHostAccess;
    const gate = needsAccess ? requestSiteAccess(info.host) : Promise.resolve(true);
    void gate.then(() => setMode(mode));
  });
}

$('grant').addEventListener('click', () => {
  if (!info?.host) return;
  void requestSiteAccess(info.host).then((granted) => {
    if (granted) void ext.tabs.reload(tabId).then(refresh);
  });
});

$('picker').addEventListener('click', () => {
  if (!info?.host) return;
  // Ask for persistent site access so the saved rule also applies after reload (optional).
  const gate = info.hasHostAccess ? Promise.resolve(true) : requestSiteAccess(info.host);
  void gate.then(async () => {
    await send({ type: 'picker:start', tabId });
    window.close();
  });
});

// ---- Tracker overview (S1) with domain rules (M18) ------------------------------------------

const CHOICES: [DomainChoice, string][] = [
  ['default', 'choiceDefault'], ['block-site', 'choiceBlockSite'], ['block-all', 'choiceBlockAll'],
  ['allow-site', 'choiceAllowSite'], ['allow-all', 'choiceAllowAll'],
];

async function renderOverview(): Promise<void> {
  if (!info?.host) return;
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  const forced = Number(new URLSearchParams(location.search).get('tabId'));
  const target = forced ? await ext.tabs.get(forced) : tab;
  const o = await send<Overview>({ type: 'site:overview', tabId: target?.id ?? -1, url: target?.url ?? '' });
  const note = $('overview-note');
  const list = $('overview-list');
  if (!o.available) {
    note.textContent = t('popupOverviewNoAccess');
    list.replaceChildren();
    return;
  }
  const notes: string[] = [];
  if (o.domains.length === 0) notes.push(t('popupOverviewEmpty'));
  if (!o.blockedStatusAvailable) notes.push(t('popupOverviewNoStatus'));
  if (o.unattributed > 0) notes.push(t('popupUnattributed', String(o.unattributed)));
  note.textContent = notes.join(' ');
  list.replaceChildren(
    ...o.domains.map((d) => {
      const li = document.createElement('li');
      const host = document.createElement('span');
      host.className = 'host';
      host.textContent = d.host;
      li.append(host);
      if (d.blocked !== null) {
        const st = document.createElement('span');
        st.className = d.blocked ? 'blocked' : 'muted';
        st.textContent = d.blocked ? t('popupStatusBlocked') : t('popupStatusNotBlocked');
        li.append(st);
      }
      const select = document.createElement('select');
      select.setAttribute('aria-label', t('popupRuleFor', d.host));
      const current: DomainChoice = d.rule ? (`${d.rule.action}-${d.rule.scope}` as DomainChoice) : 'default';
      for (const [value, key] of CHOICES) {
        const opt = document.createElement('option');
        opt.value = value;
        opt.textContent = t(key);
        opt.selected = value === current;
        select.append(opt);
      }
      select.disabled = info?.locked === true;
      select.addEventListener('change', () => {
        void send<{ ok?: boolean; reason?: string }>({ type: 'domainrule:choose', domain: d.host, site: o.site, choice: select.value as DomainChoice }).then((r) => {
          if (r?.ok === false && r.reason === 'limit') {
            select.value = current;
            $('status').textContent = t('popupDomainRuleLimit');
            return;
          }
          $('status').textContent = t('popupReloadHint');
          return ext.tabs.reload(target!.id!);
        });
      });
      li.append(select);
      return li;
    }),
  );
}

$('overview').addEventListener('toggle', () => {
  if (($('overview') as HTMLDetailsElement).open) void renderOverview();
});

// ---- M21 anti-adblock hint actions and S3 "page is broken" ----------------------------------

const ORDER: Mode[] = ['off', 'basic', 'optimal', 'complete'];

$('aab-raise').addEventListener('click', () => {
  if (!info?.host) return;
  const next = ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(info.mode) + 1)]!;
  const gate = modeAtLeast(next, 'optimal') && !info.hasHostAccess ? requestSiteAccess(info.host) : Promise.resolve(true);
  void gate.then(() => setMode(next));
});

$('aab-pause').addEventListener('click', () => void setMode('off'));

$('broken').addEventListener('click', () => {
  void (async () => {
    const forced = Number(new URLSearchParams(location.search).get('tabId'));
    const tab = forced ? await ext.tabs.get(forced) : (await ext.tabs.query({ active: true, currentWindow: true }))[0];
    const r = await send<{ ok: boolean; after?: Mode; reportUrl?: string | null; error?: string }>({ type: 'site:broken', tabId: tab?.id ?? -1, url: tab?.url ?? '' });
    $('broken-area').hidden = false;
    if (!r.ok) {
      $('broken-result').textContent = r.error === 'locked' ? t('popupManaged') : t('popupUnsupported');
      return;
    }
    const modeKey = { off: 'modeOff', basic: 'modeBasic', optimal: 'modeOptimal', complete: 'modeComplete' }[r.after!];
    $('broken-result').textContent = t('popupBrokenDone', t(modeKey));
    const link = $('report-link') as HTMLAnchorElement;
    link.hidden = !r.reportUrl;
    if (r.reportUrl) link.href = r.reportUrl;
    await refresh();
  })();
});

$('settings').addEventListener('click', () => {
  void ext.runtime.openOptionsPage();
  window.close();
});

void refresh();
