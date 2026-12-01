// SPDX-License-Identifier: GPL-3.0-or-later
// Settings page (M10, M14 diagnostics, M12 toggle). Plain DOM.

import { ext } from '../platform/browser';
import { normalizeHostname } from '../shared/filters/parser';
import { localize, send, t } from '../shared/i18n';
import type { ApplyStatus, Diagnostics, ValidationIssue } from '../shared/messages';
import { QUICKFIX_ORIGIN } from '../shared/quickfix';
import { MODES, modeAtLeast, type Mode, type Settings } from '../shared/settings';

interface ListEntry { id: string; rules: number; defaultEnabled: boolean; category: string }
interface SettingsResponse { settings: Settings; lists: ListEntry[]; applyStatus: ApplyStatus | null }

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

async function renderGeneral(): Promise<void> {
  const s = state.settings;
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="defaultMode"]')) r.checked = r.value === s.defaultMode;
  const hasAll = await ext.permissions.contains(ALL_URLS).catch(() => false);
  $('welcome').hidden = modeAtLeast(s.defaultMode, 'optimal') && hasAll;
  $('access-missing').hidden = !(modeAtLeast(s.defaultMode, 'optimal') && !hasAll);
}

async function renderLists(): Promise<void> {
  const items = state.lists.map((l) => {
    const id = `list-${l.id}`;
    const box = el('input', { type: 'checkbox', id, checked: state.settings.enabledLists.includes(l.id) });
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
    void gate.then(() => update({ hostModes: { ...state.settings.hostModes, [host]: next } }));
  });
  return select;
}

function renderSites(): void {
  const entries = Object.entries(state.settings.hostModes).sort(([a], [b]) => a.localeCompare(b));
  const rows = entries.map(([host, mode]) => {
    const remove = el('button', { textContent: t('optRemove'), ariaLabel: `${t('optRemove')}: ${host}` });
    remove.addEventListener('click', () => {
      const hostModes = { ...state.settings.hostModes };
      delete hostModes[host];
      void update({ hostModes });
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

async function load(): Promise<void> {
  state = await send<SettingsResponse>({ type: 'settings:get' });
  await renderGeneral();
  await renderLists();
  renderSites();
  await renderDiagnostics();
  showApplyStatus(state.applyStatus);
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
  const host = normalizeHostname(value.replace(/^www\./, ''));
  if (!host || !host.includes('.')) {
    $('exception-error').textContent = t('optInvalidHost');
    input.setAttribute('aria-invalid', 'true');
    return;
  }
  $('exception-error').textContent = '';
  input.removeAttribute('aria-invalid');
  input.value = '';
  void update({ hostModes: { ...state.settings.hostModes, [host]: 'off' } });
});

$('qf-enabled').addEventListener('change', () => {
  const box = $('qf-enabled') as HTMLInputElement;
  const gate = box.checked ? ext.permissions.request({ origins: [QUICKFIX_ORIGIN] }).catch(() => false) : Promise.resolve(true);
  void gate.then((granted) => update({ quickfixEnabled: box.checked && granted }));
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
