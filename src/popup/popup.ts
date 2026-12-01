// SPDX-License-Identifier: GPL-3.0-or-later
// Popup (M7). Plain DOM, no framework (target: interactive < 100 ms).
// Permission requests are issued synchronously inside the click handler (user gesture).

import { ext } from '../platform/browser';
import { localize, send, t } from '../shared/i18n';
import type { SiteInfo } from '../shared/messages';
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
  const on = info.mode !== 'off';
  const toggle = $('toggle');
  toggle.setAttribute('aria-checked', String(on));
  toggle.title = on ? t('popupOn') : t('popupOff');
  ($('modes') as HTMLFieldSetElement).disabled = !on;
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

$('settings').addEventListener('click', () => {
  void ext.runtime.openOptionsPage();
  window.close();
});

void refresh();
