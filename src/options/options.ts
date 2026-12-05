// SPDX-License-Identifier: GPL-3.0-or-later
// Settings page (M10, M14 diagnostics, M12 toggle, M16 subscriptions). Plain DOM.

import { ext } from '../platform/browser';
import { FEATURES } from '../shared/features';
import { checkListUrl, STORAGE_FULL, type ListReport } from '../shared/subscriptions';
import { normalizeHostname } from '../shared/filters/parser';
import { localize, send, t } from '../shared/i18n';
import type { ApplyStatus, Diagnostics, ValidationIssue } from '../shared/messages';
import { QUICKFIX_ORIGIN } from '../shared/quickfix';
import { MODES, modeAtLeast, type Mode, type Settings } from '../shared/settings';
import { hasPolicy, type Policy } from '../shared/policy';

interface ListEntry { id: string; rules: number; defaultEnabled: boolean; category: string; testOnly?: boolean }
interface SettingsResponse { settings: Settings; effective: Settings; policy: Policy; lists: ListEntry[]; applyStatus: ApplyStatus | null }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  e.append(...children);
  return e;
};

let state: SettingsResponse;
const ALL_URLS = { origins: ['<all_urls>'] };

function showApplyStatus(status: ApplyStatus | null): void {
  const box = $('apply-errors');
  if (!status || status.ok) {
    box.hidden = true;
    return;
  }
  box.replaceChildren(el('p', { textContent: t('optApplyErrors') }), el('ul', {}, ...status.errors.map((e) => el('li', { textContent: e }))));
  box.hidden = false;
}

async function update(patch: Partial<Settings>): Promise<void> {
  const status = await send<ApplyStatus>({ type: 'settings:update', patch });
  await load();
  showApplyStatus(status);
}

/**
 * Per-site changes go through site messages that change only this host, so a mode set meanwhile
 * in the popup or context menu is not overwritten with this page's older copy of all hosts.
 */
async function setSiteMode(host: string, mode: Mode | null): Promise<void> {
  const status = await send<ApplyStatus>(mode === null ? { type: 'site:clearMode', host } : { type: 'site:setMode', host, mode });
  await load();
  showApplyStatus(status);
}

async function renderGeneral(): Promise<void> {
  const s = state.settings;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="defaultMode"]')) {
    r.checked = r.value === state.effective.defaultMode;
    r.disabled = state.policy.defaultMode !== undefined;
  }
  const hasAll = await ext.permissions.contains(ALL_URLS).catch(() => false);
  $('welcome').hidden = modeAtLeast(s.defaultMode, 'optimal') && hasAll;
  $('access-missing').hidden = !(modeAtLeast(s.defaultMode, 'optimal') && !hasAll);
}

async function renderLists(): Promise<void> {
  // Test-only lists exist only in the E2E build and are never shown.
  const items = state.lists.filter((l) => !l.testOnly).map((l) => {
    const id = `list-${l.id}`;
    const managed = (state.policy.enforcedLists ?? []).includes(l.id) || (state.policy.blockedLists ?? []).includes(l.id);
    const box = el('input', { type: 'checkbox', id, checked: state.effective.enabledLists.includes(l.id), disabled: managed });
    box.addEventListener('change', () => {
      const enabled = new Set(state.settings.enabledLists);
      if (box.checked) enabled.add(l.id);
      else enabled.delete(l.id);
      void update({ enabledLists: [...enabled] });
    });
    return el(
      'li',
      {},
      el('label', { htmlFor: id, className: 'check' }, box, el('span', { textContent: t(`list_${l.id.replace(/-/g, '_')}`) })),
      el('span', { className: 'muted', textContent: t('optRules', String(l.rules)) }),
    );
  });
  $('list-items').replaceChildren(...items);
}

function renderIssues(issues: ValidationIssue[]): void {
  const box = $('custom-result');
  if (issues.length === 0) {
    box.replaceChildren(el('p', { textContent: t('optNoIssues') }));
    return;
  }
  box.replaceChildren(
    el('p', { className: 'error', textContent: t('optIssues', String(issues.length)) }),
    el('ul', { className: 'issues' }, ...issues.slice(0, 200).map((i) => el('li', {}, `${i.line ? t('optLine', String(i.line)) + ': ' : ''}`, el('code', { textContent: i.text }), ` – ${i.reason}`))),
  );
}

function modeSelect(host: string, mode: Mode): HTMLSelectElement {
  const select = el('select', { ariaLabel: `${t('optMode')}: ${host}` });
  for (const m of MODES) {
    const key = { off: 'modeOff', basic: 'modeBasic', optimal: 'modeOptimal', complete: 'modeComplete' }[m];
    select.append(el('option', { value: m, textContent: t(key), selected: m === mode }));
  }
  select.addEventListener('change', () => {
    const next = select.value as Mode;
    const gate = modeAtLeast(next, 'optimal')
      ? ext.permissions.request({ origins: [`*://${host}/*`, `*://*.${host}/*`] }).catch(() => false)
      : Promise.resolve(true);
    void gate.then(() => setSiteMode(host, next));
  });
  return select;
}

function renderDomainRules(): void {
  const rules = [...state.settings.domainRules].sort((a, b) => a.domain.localeCompare(b.domain) || (a.site ?? '').localeCompare(b.site ?? ''));
  const rows = rules.map((r) => {
    const remove = el('button', { textContent: t('optRemove'), ariaLabel: `${t('optRemove')}: ${r.domain} (${r.site ?? t('optScopeAll')})` });
    remove.addEventListener('click', () => void send({ type: 'domainrule:remove', domain: r.domain, site: r.site }).then(load));
    return el('tr', {}, el('td', { textContent: r.domain }), el('td', { textContent: r.site ?? t('optScopeAll') }), el('td', { textContent: t(r.action === 'block' ? 'optActionBlock' : 'optActionAllow') }), el('td', {}, remove));
  });
  $('domainrule-table').querySelector('tbody')!.replaceChildren(...rows);
  $('domainrule-table').hidden = rows.length === 0;
  $('no-domainrules').hidden = rows.length > 0;
}

function renderSites(): void {
  const entries = Object.entries(state.effective.hostModes).sort(([a], [b]) => a.localeCompare(b));
  const rows = entries.map(([host, mode]) => {
    const remove = el('button', { textContent: t('optRemove'), ariaLabel: `${t('optRemove')}: ${host}` });
    remove.addEventListener('click', () => {
      void setSiteMode(host, null);
    });
    return el('tr', {}, el('td', { textContent: host }), el('td', {}, modeSelect(host, mode)), el('td', {}, remove));
  });
  $('site-table').querySelector('tbody')!.replaceChildren(...rows);
  $('site-table').hidden = rows.length === 0;
  $('no-sites').hidden = rows.length > 0;
}

async function renderDiagnostics(): Promise<void> {
  const d = await send<Diagnostics>({ type: 'diag:get' });
  const rows = Object.entries(d.features).map(([k, v]) =>
    el('tr', {}, el('td', { textContent: t(`feat_${k}`) }), el('td', { textContent: v ? `✓ ${t('optYes')}` : `– ${t('optNo')}` })),
  );
  $('diag-table').querySelector('tbody')!.replaceChildren(...rows);
  $('diag-raw').textContent = JSON.stringify(
    { target: d.target, browser: d.browserInfo, limits: d.limits, availableStaticRules: d.availableStaticRules, enabledRulesets: d.enabledRulesets, dynamicRules: d.dynamicRules, conditionKeys: d.conditionKeys, lastApply: d.lastApply },
    null,
    2,
  );
  $('capacity').textContent = d.availableStaticRules === null ? '' : t('optFreeCapacity', String(d.availableStaticRules));

  // Quick-fix section (M12): hidden controls when unavailable (feature detection).
  const qf = d.quickfix;
  const unavailable = !qf.configured ? t('optQuickfixNotConfigured') : !qf.supported ? t('optQuickfixUnsupported') : '';
  $('qf-unavailable').textContent = unavailable;
  $('qf-unavailable').hidden = unavailable === '';
  $('qf-controls').hidden = unavailable !== '';
  ($('qf-enabled') as HTMLInputElement).checked = qf.enabled;
  $('qf-status').textContent = qf.version ? t('optQuickfixStatus', [String(qf.version), qf.lastCheck ?? '–']) : qf.lastError ?? '';
}

// ---- Subscriptions (M16) --------------------------------------------------------------------

interface SubView {
  url: string;
  enabled: boolean;
  title: string | null;
  fetchedAt: string | null;
  nextRefresh: string | null;
  error: string | null;
  report: ListReport | null;
  active: { rules: number; truncated: number; skipped?: number };
}

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString(ext.i18n.getUILanguage()) : '–');

function subReport(r: ListReport): HTMLElement {
  const reasons = Object.entries(r.droppedByReason).sort((a, b) => b[1] - a[1]);
  return el(
    'details',
    {},
    el('summary', { textContent: t('optSubsReport') }),
    el('p', { textContent: t('optSubsReportCounts', [String(r.totalFilters), String(r.accepted), String(r.network), String(r.cosmetic), String(r.scriptlets), String(r.dropped)]) }),
    ...(reasons.length ? [el('ul', { className: 'issues' }, ...reasons.map(([k, n]) => el('li', { textContent: `${k}: ${n}` })))] : []),
    ...(r.rejectedScriptlets.length
      ? [el('p', { textContent: t('optSubsRejectedScriptlets', String(r.rejectedScriptlets.length)) }), el('ul', { className: 'issues' }, ...r.rejectedScriptlets.slice(0, 20).map((s) => el('li', {}, el('code', { textContent: s }))))]
      : []),
  );
}

async function renderSubscriptions(): Promise<void> {
  const subs = await send<SubView[]>({ type: 'subs:get' });
  const items = subs.map((s) => {
    const box = el('input', { type: 'checkbox', checked: s.enabled, ariaLabel: `${t('optSubsEnabled')}: ${s.title ?? s.url}` });
    box.addEventListener('change', () => void send({ type: 'subs:toggle', url: s.url, enabled: box.checked }).then(load));
    const refresh = el('button', { textContent: t('optSubsRefresh'), ariaLabel: `${t('optSubsRefresh')}: ${s.title ?? s.url}` });
    refresh.addEventListener('click', () => {
      void send<{ result: string }>({ type: 'subs:refresh', url: s.url }).then(async (r) => {
        $('sub-status').textContent = r.result === 'not-due' ? t('optSubsNotDue', fmtDate(s.nextRefresh)) : r.result === 'error' ? t('optSubsFetchError') : r.result === 'storage' ? t('optSubsStorageFull') : t('optSaved');
        await load();
      });
    });
    const remove = el('button', { textContent: t('optRemove'), ariaLabel: `${t('optRemove')}: ${s.title ?? s.url}` });
    remove.addEventListener('click', () => void send({ type: 'subs:remove', url: s.url }).then(load));
    const lines: (Node | string)[] = [
      el('div', { className: 'head' }, el('label', { className: 'check' }, box, el('strong', { textContent: s.title ?? s.url })), el('span', {}, refresh, ' ', remove)),
      el('div', { className: 'url muted', textContent: s.url }),
      el('div', { className: 'muted', textContent: `${t('optSubsActive', String(s.active.rules))} · ${t('optSubsLastFetch', fmtDate(s.fetchedAt))}` }),
    ];
    if (s.active.truncated > 0) lines.push(el('div', { className: 'warn', role: 'alert', textContent: t('optSubsCapacityExceeded', String(s.active.truncated)) }));
    if (s.active.skipped) lines.push(el('div', { className: 'warn', textContent: t('optSubsSkipped', String(s.active.skipped)) }));
    if (s.error) lines.push(el('div', { className: 'warn', textContent: s.error === STORAGE_FULL ? t('optSubsStorageFull') : `${t('optSubsFetchError')} (${s.error})` }));
    if (s.report) lines.push(subReport(s.report));
    return el('li', {}, ...lines);
  });
  $('sub-items').replaceChildren(...items);
  const status = state.applyStatus;
  $('sub-capacity').textContent = status ? t('optSubsCapacity', [String(Math.max(0, status.dynamicLimit - status.dynamicRules)), String(status.dynamicLimit)]) : '';
}

interface SyncInfo { available: boolean; enabled: boolean; disabledByPolicy: boolean; state: { lastSync: string | null; error: string | null } }

async function renderSync(): Promise<void> {
  const s = await send<SyncInfo>({ type: 'sync:get' });
  const box = $('sync-enabled') as HTMLInputElement;
  box.checked = s.enabled && !s.disabledByPolicy;
  box.disabled = !s.available || s.disabledByPolicy;
  $('sync-status').textContent = !s.available
    ? t('optSyncUnavailable')
    : s.state.error
      ? t('optSyncStatusLocal', s.state.error)
      : s.state.lastSync
        ? t('optSyncStatusOk', new Date(s.state.lastSync).toLocaleString(ext.i18n.getUILanguage()))
        : '';
}

/** Enterprise policy (M19): banner, and read-only controls where the policy decides. */
function applyPolicyUi(): void {
  const p = state.policy;
  const banner = $('managed-banner');
  banner.hidden = !hasPolicy(p);
  banner.textContent = p.lockSettings ? t('optManagedLocked') : t('optManagedPartly');
  for (const h of p.exceptions ?? []) {
    const row = [...document.querySelectorAll<HTMLTableRowElement>('#site-table tbody tr')].find((tr) => tr.cells[0]?.textContent === h);
    row?.querySelectorAll<HTMLSelectElement | HTMLButtonElement>('select, button').forEach((c) => (c.disabled = true));
  }
  if (p.disableQuickfix) $('qf-controls').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button').forEach((c) => (c.disabled = true));
  if (p.disableSubscriptions) document.querySelectorAll<HTMLInputElement | HTMLButtonElement>('#add-sub input, #add-sub button, #sub-items input, #sub-items button').forEach((c) => (c.disabled = true));
  if (p.lockSettings) {
    for (const c of document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement | HTMLTextAreaElement>('main input, main button, main select, main textarea')) {
      if (c.id !== 'export') c.disabled = true;
    }
    document.querySelector('.button-like')?.setAttribute('aria-disabled', 'true');
  }
}

async function load(): Promise<void> {
  state = await send<SettingsResponse>({ type: 'settings:get' });
  await renderGeneral();
  await renderLists();
  await renderSubscriptions();
  renderSites();
  renderDomainRules();
  await renderSync();
  await renderDiagnostics();
  showApplyStatus(state.applyStatus);
  applyPolicyUi();
}

// ---------------------------------------------------------------------------------------------

localize();

for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="defaultMode"]')) {
  radio.addEventListener('change', () => {
    const mode = radio.value as Settings['defaultMode'];
    const gate = modeAtLeast(mode, 'optimal') ? ext.permissions.request(ALL_URLS).catch(() => false) : Promise.resolve(true);
    void gate.then(() => update({ defaultMode: mode }));
  });
}

$('enable-optimal').addEventListener('click', () => {
  void ext.permissions.request(ALL_URLS).catch(() => false).then(() => update({ defaultMode: 'optimal' }));
});

$('validate').addEventListener('click', () => {
  void send<ValidationIssue[]>({ type: 'filters:validate', text: ($('custom-filters') as HTMLTextAreaElement).value }).then(renderIssues);
});

$('save-custom').addEventListener('click', () => {
  const text = ($('custom-filters') as HTMLTextAreaElement).value;
  void (async () => {
    renderIssues(await send<ValidationIssue[]>({ type: 'filters:validate', text }));
    await update({ customFilters: text });
    $('custom-result').prepend(el('p', { textContent: t('optSaved') }));
  })();
});

$('add-exception').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('exception-host') as HTMLInputElement;
  let value = input.value.trim();
  try {
    if (/^[a-z]+:\/\//i.test(value)) value = new URL(value).hostname;
  } catch {
    /* fall through to validation */
  }
  const host = normalizeHostname(value)?.replace(/^www\./, '');
  if (!host || !host.includes('.')) {
    $('exception-error').textContent = t('optInvalidHost');
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  $('exception-error').textContent = '';
  input.removeAttribute('aria-invalid');
  input.value = '';
  void setSiteMode(host, 'off');
});

$('qf-enabled').addEventListener('change', () => {
  const box = $('qf-enabled') as HTMLInputElement;
  const gate = box.checked ? ext.permissions.request({ origins: [QUICKFIX_ORIGIN] }).catch(() => false) : Promise.resolve(true);
  void gate.then((granted) => update({ quickfixEnabled: box.checked && granted }));
});

$('sync-enabled').addEventListener('change', () => {
  void update({ syncEnabled: ($('sync-enabled') as HTMLInputElement).checked });
});

$('add-sub').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('sub-url') as HTMLInputElement;
  const check = checkListUrl(input.value, FEATURES.allowTestHttpLists);
  if (!check.ok) {
    $('sub-status').textContent = t(check.reason === 'https' ? 'optSubsHttpsOnly' : 'optSubsInvalid');
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  input.removeAttribute('aria-invalid');
  // Host permission for exactly this list's origin, requested inside the user gesture.
  void ext.permissions
    .request({ origins: [check.origin] })
    .catch(() => false)
    .then(async (granted) => {
      if (!granted) {
        $('sub-status').textContent = t('optSubsPermissionDenied');
        return;
      }
      $('sub-status').textContent = t('optSubsLoading');
      const r = await send<{ ok: boolean; reason?: string }>({ type: 'subs:add', url: check.url });
      const msgKey: Record<string, string> = { duplicate: 'optSubsDuplicate', 'too-many': 'optSubsTooMany', fetch: 'optSubsFetchError', permission: 'optSubsPermissionDenied', https: 'optSubsHttpsOnly', storage: 'optSubsStorageFull' };
      $('sub-status').textContent = r.ok ? t('optSubsAdded') : t(msgKey[r.reason ?? ''] ?? 'optSubsInvalid');
      if (r.ok) input.value = '';
      await load();
    });
});

$('qf-check').addEventListener('click', () => {
  void send({ type: 'quickfix:check' }).then(load);
});

$('export').addEventListener('click', () => {
  const data = JSON.stringify({ format: 'syntaxshield-settings', ...state.settings }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = el('a', { href: url, download: 'syntaxshield-settings.json' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('import-file').addEventListener('change', () => {
  const file = ($('import-file') as HTMLInputElement).files?.[0];
  if (!file) return;
  void (async () => {
    try {
      const data = JSON.parse(await file.text()) as Record<string, unknown>;
      if (data.format !== 'syntaxshield-settings') throw new Error('format');
      const status = await send<ApplyStatus>({ type: 'settings:import', data });
      await load();
      showApplyStatus(status);
      $('backup-status').textContent = t('optImportDone');
    } catch {
      $('backup-status').textContent = t('optImportFailed');
    }
  })();
});

void load().then(() => {
  ($('custom-filters') as HTMLTextAreaElement).value = state.settings.customFilters;
});
