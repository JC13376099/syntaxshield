// SPDX-License-Identifier: GPL-3.0-or-later
// Background entry (MV3 service worker on Chromium/Safari, event page on Firefox).
// Stateless: all listeners are registered synchronously at top level; state lives in storage.

import { BUILD_TARGET, ext, hasFunction } from '../platform/browser';
import { parseFilter } from '../shared/filters/parser';
import type { Diagnostics, Request, SiteInfo, ValidationIssue } from '../shared/messages';
import { inRange } from '../shared/rule-ids';
import { hostPatterns, resolveMode, sanitizeSettings, siteKey, withHostMode, type Mode, type Settings } from '../shared/settings';
import { buildReportUrl } from '../shared/report';
import { applyAll, isRegexAccepted, quickfixRulesExpired } from './apply';
import { injectCosmetic, injectSelector } from './cosmetic';
import { trackerOverview } from './overview';
import { loadSyncState, pullSync, pushSync } from './sync';
import { normalizeHostname } from '../shared/filters/parser';
import { MAX_DOMAIN_RULES, setDomainRule } from '../shared/domain-rules';
import { availableStaticRules, conditionKeys, detectFeatures, runtimeLimits } from './features';
import { checkQuickfix, QUICKFIX_ALARM, QUICKFIX_EXPIRY_ALARM, quickfixConfigured, scheduleQuickfix } from './quickfix';
import { FEATURES } from '../shared/features';
import { checkListUrl, MAX_SUBSCRIPTIONS, nextRefresh } from '../shared/subscriptions';
import {
  loadSubscriptionData, pruneSubscriptionData, refreshDueSubscriptions, refreshSubscription, scheduleSubscriptions, SUBSCRIPTIONS_ALARM,
} from './subscriptions';
import {
  clearTabFlag, getDefaults, getListIndex, getTabFlag, setTabFlag, loadApplyStatus, loadQuickfixState, loadPolicy, loadSettings, loadUserSettings, saveSettings,
} from './state';

const apply = () => applyAll(loadSettings);

async function updateSettings(next: Settings) {
  await saveSettings(next);
  await pushSync();
  await pruneSubscriptionData(next.subscriptions.map((s) => s.url));
  const status = await apply();
  await scheduleQuickfix();
  await scheduleSubscriptions();
  return status;
}

// ------------------------------------------------------------------------------------------
// Lifecycle

ext.runtime.onInstalled.addListener((details) => {
  void (async () => {
    const dnr = ext.declarativeNetRequest;
    if (hasFunction(dnr, 'setExtensionActionOptions')) {
      await dnr.setExtensionActionOptions({ displayActionCountAsBadgeText: true }).catch(() => undefined);
    }
    await saveSettings(await loadUserSettings());
    await pullSync();
    await apply();
    await scheduleQuickfix();
    createMenus();
    if (details.reason === 'install') await ext.runtime.openOptionsPage();
  })();
});

ext.runtime.onStartup.addListener(() => {
  void pullSync().then(() => apply());
  void scheduleQuickfix();
  void scheduleSubscriptions();
});

ext.permissions.onAdded.addListener(() => void apply());

// Policy changes (M19) take effect immediately.
ext.storage.onChanged.addListener((changes, area) => {
  if (area === 'managed' || (area === 'local' && 'test:managedPolicy' in changes)) void apply();
  // Settings changed on another device (M20). Own writes are ignored via the device id.
  if (area === 'sync') {
    void pullSync().then(async (changed) => {
      if (!changed) return;
      await pruneSubscriptionData((await loadUserSettings()).subscriptions.map((x) => x.url));
      await apply();
      await scheduleQuickfix();
      await scheduleSubscriptions();
    });
  }
});
ext.permissions.onRemoved.addListener(() => void apply());

async function onAlarm(name: string): Promise<void> {
  // The expiry alarm drops expired quick-fix rules on time; the periodic alarms re-check it as a
  // safety net.
  const applyIf = async (changed: boolean) => {
    if (changed || (await quickfixRulesExpired())) await apply();
  };
  if (name === QUICKFIX_ALARM) await applyIf(await checkQuickfix());
  if (name === SUBSCRIPTIONS_ALARM) await applyIf(await refreshDueSubscriptions());
  if (name === QUICKFIX_EXPIRY_ALARM) await applyIf(false);
}
ext.alarms.onAlarm.addListener((alarm) => void onAlarm(alarm.name));

// ------------------------------------------------------------------------------------------
// Context menu (M17)

function createMenus(): void {
  if (!ext.contextMenus) return;
  ext.contextMenus.removeAll(() => {
    type Ctx = [chrome.contextMenus.ContextType, ...chrome.contextMenus.ContextType[]];
    const contexts = ['page', 'image', 'link', 'frame', 'video', 'audio'] as unknown as Ctx;
    ext.contextMenus.create({ id: 'ss-block', title: ext.i18n.getMessage('menuBlockElement'), contexts });
    ext.contextMenus.create({ id: 'ss-erase', title: ext.i18n.getMessage('menuRemoveElement'), contexts });
    ext.contextMenus.create({ id: 'ss-pause', title: ext.i18n.getMessage('menuPauseSite'), contexts: ['page', 'frame'] as unknown as Ctx });
  });
}

/** Context-menu actions. Separate function so the E2E build can trigger it (menus cannot be clicked by automation). */
async function handleMenuClick(menuItemId: string | number, tab: { id?: number; url?: string } | undefined): Promise<void> {
  if (!tab?.id || !tab.url) return;
  const tabId = tab.id;
  // Pausing and saving rules change settings: not allowed under a locking policy (M19).
  if ((menuItemId === 'ss-pause' || menuItemId === 'ss-block') && (await loadPolicy()).lockSettings) return;
  if (menuItemId === 'ss-block') await startPicker(tabId, false);
  else if (menuItemId === 'ss-erase') await startPicker(tabId, true);
  else if (menuItemId === 'ss-pause') {
    const host = siteKey(new URL(tab.url).hostname);
    if (!host) return;
    await updateSettings(withHostMode(await loadUserSettings(), host, 'off'));
    await ext.tabs.reload(tabId);
  }
}

ext.contextMenus?.onClicked.addListener((info, tab) => void handleMenuClick(info.menuItemId, tab));

async function startPicker(tabId: number, eraser: boolean): Promise<void> {
  await ext.scripting.executeScript({
    target: { tabId },
    func: (mode: boolean) => {
      (window as unknown as Record<string, unknown>).__syntaxshieldPickerEraser = mode;
    },
    args: [eraser],
  });
  await ext.scripting.executeScript({ target: { tabId }, files: ['picker/picker.js'] });
}

// ------------------------------------------------------------------------------------------
// Popup helpers

const allowIdCache = new Map<string, Promise<Set<number>>>();
function allowIds(rulesetId: string): Promise<Set<number>> {
  let p = allowIdCache.get(rulesetId);
  if (!p) {
    p = fetch(ext.runtime.getURL(`rulesets/${rulesetId}.allow.json`))
      .then((r) => r.json() as Promise<number[]>)
      .then((ids) => new Set(ids))
      .catch(() => new Set<number>());
    allowIdCache.set(rulesetId, p);
  }
  return p;
}

async function blockedCount(tabId: number): Promise<number | null> {
  const dnr = ext.declarativeNetRequest;
  if (!hasFunction(dnr, 'getMatchedRules')) return null;
  try {
    const { rulesMatchedInfo } = await dnr.getMatchedRules({ tabId });
    const dynamic = await dnr.getDynamicRules();
    const dynamicAllow = new Set(dynamic.filter((r) => r.action.type.startsWith('allow')).map((r) => r.id));
    let n = 0;
    for (const m of rulesMatchedInfo) {
      if (m.rule.rulesetId === '_dynamic' || m.rule.rulesetId === '_session') {
        if (!dynamicAllow.has(m.rule.ruleId) && !inRange(m.rule.ruleId, 'modes')) n++;
      } else if (!(await allowIds(m.rule.rulesetId)).has(m.rule.ruleId)) n++;
    }
    return n;
  } catch {
    return null;
  }
}

async function siteInfo(tabId: number, url: string): Promise<SiteInfo> {
  const settings = await loadSettings();
  let host: string | null = null;
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') host = siteKey(u.hostname) ?? null;
  } catch {
    /* unsupported page */
  }
  const mode = host ? resolveMode(settings, host) : settings.defaultMode;
  const hasHostAccess = host ? await ext.permissions.contains({ origins: hostPatterns(host) }).catch(() => false) : false;
  return {
    host,
    supported: host !== null,
    mode,
    defaultMode: settings.defaultMode,
    hasHostAccess,
    blockedCount: host ? await blockedCount(tabId) : null,
    antiAdblock: await getTabFlag(tabId, 'antiAdblock'),
    locked: (await loadPolicy()).lockSettings === true,
  };
}

// ------------------------------------------------------------------------------------------
// Diagnostics (M14)

async function diagnostics(): Promise<Diagnostics> {
  const [features, keys, limits, available, settings, qf, lastApply] = await Promise.all([
    detectFeatures(), conditionKeys(), runtimeLimits(), availableStaticRules(), loadSettings(), loadQuickfixState(), loadApplyStatus(),
  ]);
  return {
    target: BUILD_TARGET,
    browserInfo: navigator.userAgent,
    features: features as unknown as Record<string, boolean>,
    conditionKeys: [...keys].sort(),
    limits: limits as unknown as Record<string, number>,
    availableStaticRules: available,
    enabledRulesets: await ext.declarativeNetRequest.getEnabledRulesets(),
    dynamicRules: (await ext.declarativeNetRequest.getDynamicRules()).length,
    lastApply,
    quickfix: {
      configured: quickfixConfigured(),
      supported: features.ed25519,
      enabled: settings.quickfixEnabled,
      version: qf.version,
      lastCheck: qf.lastCheck,
      lastError: qf.lastError,
    },
  };
}

async function validateFilters(text: string): Promise<ValidationIssue[]> {
  const issues: ValidationIssue[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const r = parseFilter(line);
    if (r?.kind === 'unsupported') issues.push({ line: i + 1, text: line.trim(), reason: r.reason });
    else if (r?.kind === 'network' && r.pattern.type === 'regex' && !(await isRegexAccepted(r.pattern.value, r.matchCase))) {
      issues.push({ line: i + 1, text: line.trim(), reason: 'regex too complex for this browser (regex memory limit); the rule is skipped' });
    }
  }
  return issues;
}

// ------------------------------------------------------------------------------------------
// Messages

/** Messages that change settings; rejected while an enterprise policy locks settings (M19). */
const WRITE_MESSAGES = new Set<Request['type']>([
  'settings:update', 'settings:import', 'site:setMode', 'site:clearMode', 'picker:save', 'subs:add', 'subs:remove', 'subs:toggle',
  'domainrule:choose', 'domainrule:remove',
]);

const CONTENT_SCRIPT_MESSAGES = new Set<Request['type']>(['cosmetic:ready', 'antiadblock:detected', 'picker:save']);

async function handle(msg: Request, sender: chrome.runtime.MessageSender): Promise<unknown> {
  if (WRITE_MESSAGES.has(msg.type) && (await loadPolicy()).lockSettings) return { ok: false, error: 'locked' };
  switch (msg.type) {
    case 'settings:get': {
      const index = await getListIndex();
      return { settings: await loadUserSettings(), effective: await loadSettings(), policy: await loadPolicy(), lists: index.lists, applyStatus: await loadApplyStatus() };
    }
    case 'settings:update': {
      const current = await loadUserSettings();
      const index = await getListIndex();
      const next = sanitizeSettings({ ...current, ...msg.patch }, index.lists.map((l) => l.id), await getDefaults());
      return updateSettings(next);
    }
    case 'settings:import': {
      const index = await getListIndex();
      const next = sanitizeSettings(msg.data, index.lists.map((l) => l.id), await getDefaults());
      return updateSettings(next);
    }
    case 'site:get':
      return siteInfo(msg.tabId, msg.url);
    case 'site:setMode': {
      const settings = withHostMode(await loadUserSettings(), msg.host, msg.mode);
      const status = await updateSettings(settings);
      if (msg.tabId !== undefined) await ext.tabs.reload(msg.tabId).catch(() => undefined);
      return status;
    }
    case 'site:clearMode': {
      const settings = await loadUserSettings();
      const hostModes = { ...settings.hostModes };
      delete hostModes[msg.host];
      return updateSettings({ ...settings, hostModes });
    }
    case 'cosmetic:ready': {
      if (sender.tab?.id === undefined || sender.frameId === undefined || !sender.url) return null;
      // New top-level document: forget the anti-adblock hint of the previous page (M21).
      if (sender.frameId === 0) await clearTabFlag(sender.tab.id, 'antiAdblock');
      await injectCosmetic(await loadSettings(), sender.tab.id, sender.frameId, sender.url);
      return null;
    }
    case 'picker:start':
      await startPicker(msg.tabId, msg.eraser ?? false);
      return null;
    case 'picker:save': {
      if (!sender.tab?.id || !sender.url) return { ok: false };
      const host = siteKey(new URL(sender.url).hostname);
      const selector = msg.selector.trim();
      const filter = `${host}##${selector}`;
      const parsed = parseFilter(filter);
      if (!host || !parsed || parsed.kind !== 'cosmetic') return { ok: false, reason: parsed && parsed.kind === 'unsupported' ? parsed.reason : 'invalid' };
      const settings = await loadUserSettings();
      const lines = settings.customFilters.split(/\r?\n/).filter((l) => l.trim() !== '');
      if (!lines.includes(filter)) lines.push(filter);
      await updateSettings({ ...settings, customFilters: lines.join('\n') + '\n' });
      await injectSelector(sender.tab.id, selector);
      return { ok: true };
    }
    case 'filters:validate':
      return validateFilters(msg.text);
    case 'diag:get':
      return diagnostics();
    case 'site:overview':
      return trackerOverview(msg.tabId, msg.url);
    case 'domainrule:choose': {
      const domain = normalizeHostname(msg.domain);
      const site = siteKey(msg.site);
      if (!domain || !site) return { ok: false };
      const settings = await loadUserSettings();
      // One effective choice per domain for this site: clear the site rule and (for "all"
      // choices and "default") the global rule, then set the chosen one.
      let rules = setDomainRule(settings.domainRules, domain, site, null);
      if (msg.choice !== 'block-site' && msg.choice !== 'allow-site') rules = setDomainRule(rules, domain, null, null);
      if (msg.choice !== 'default') {
        const [action, scope] = msg.choice.split('-') as ['block' | 'allow', 'site' | 'all'];
        rules = setDomainRule(rules, domain, scope === 'site' ? site : null, action);
      }
      // Settings keep at most MAX_DOMAIN_RULES; a new rule beyond that would be dropped silently.
      if (rules.length > MAX_DOMAIN_RULES) return { ok: false, reason: 'limit' };
      return updateSettings({ ...settings, domainRules: rules });
    }
    case 'domainrule:remove': {
      const settings = await loadUserSettings();
      return updateSettings({ ...settings, domainRules: setDomainRule(settings.domainRules, msg.domain, msg.site, null) });
    }
    case 'test:menu': {
      // E2E build only (FEATURES.allowTestHttpLists marks the test build).
      if (!FEATURES.e2eHooks) return null;
      await handleMenuClick(msg.menuItemId, await ext.tabs.get(msg.tabId));
      return { ok: true };
    }
    case 'test:alarm': {
      if (!FEATURES.e2eHooks) return null;
      await onAlarm(msg.name);
      return { ok: true };
    }
    case 'antiadblock:detected':
      if (sender.tab?.id !== undefined) await setTabFlag(sender.tab.id, 'antiAdblock');
      return null;
    case 'site:broken': {
      // S3: lower the mode by one step and offer a pre-filled report link (nothing is sent).
      if ((await loadPolicy()).lockSettings) return { ok: false, error: 'locked' };
      const host = (() => {
        try {
          return siteKey(new URL(msg.url).hostname) ?? null;
        } catch {
          return null;
        }
      })();
      if (!host) return { ok: false };
      const before = resolveMode(await loadSettings(), host);
      const order: Mode[] = ['off', 'basic', 'optimal', 'complete'];
      const after = order[Math.max(0, order.indexOf(before) - 1)]!;
      await updateSettings(withHostMode(await loadUserSettings(), host, after));
      await ext.tabs.reload(msg.tabId).catch(() => undefined);
      return { ok: true, before, after, reportUrl: buildReportUrl(host, before, after, ext.runtime.getManifest().version, BUILD_TARGET) };
    }
    case 'sync:get': {
      const settings = await loadUserSettings();
      return { available: !!ext.storage.sync, enabled: settings.syncEnabled, disabledByPolicy: (await loadPolicy()).disableSync === true, state: await loadSyncState() };
    }
    case 'subs:get': {
      const settings = await loadUserSettings();
      const data = await loadSubscriptionData();
      const status = (await loadApplyStatus())?.subscriptions ?? {};
      return settings.subscriptions.map((sub) => {
        const d = data[sub.url];
        const next = nextRefresh(d);
        return {
          ...sub,
          title: d?.report?.title ?? null,
          fetchedAt: d?.fetchedAt ?? null,
          nextRefresh: next ? new Date(next).toISOString() : null,
          error: d?.error ?? null,
          report: d?.report ?? null,
          active: status[sub.url] ?? { rules: 0, truncated: 0 },
        };
      });
    }
    case 'subs:add': {
      if ((await loadPolicy()).disableSubscriptions) return { ok: false, reason: 'disabled' };
      const check = checkListUrl(msg.url, FEATURES.allowTestHttpLists);
      if (!check.ok) return { ok: false, reason: check.reason };
      const settings = await loadUserSettings();
      if (settings.subscriptions.some((s) => s.url === check.url)) return { ok: false, reason: 'duplicate' };
      if (settings.subscriptions.length >= MAX_SUBSCRIPTIONS) return { ok: false, reason: 'too-many' };
      // The options page requested the host permission for exactly this origin (user gesture).
      if (!(await ext.permissions.contains({ origins: [check.origin] }))) return { ok: false, reason: 'permission' };
      await saveSettings({ ...settings, subscriptions: [...settings.subscriptions, { url: check.url, enabled: true }] });
      const result = await refreshSubscription(check.url);
      await updateSettings(await loadUserSettings());
      return { ok: result === 'updated', reason: result === 'error' ? 'fetch' : result === 'storage' ? 'storage' : undefined };
    }
    case 'subs:remove': {
      const settings = await loadUserSettings();
      await updateSettings({ ...settings, subscriptions: settings.subscriptions.filter((s) => s.url !== msg.url) });
      return { ok: true };
    }
    case 'subs:toggle': {
      const settings = await loadUserSettings();
      await updateSettings({ ...settings, subscriptions: settings.subscriptions.map((s) => (s.url === msg.url ? { ...s, enabled: msg.enabled } : s)) });
      return { ok: true };
    }
    case 'subs:refresh': {
      // Manual refresh still obeys the at-most-once-per-day rule (SPEC M16), and only for a list that
      // is subscribed and allowed by policy.
      if (!(await loadSettings()).subscriptions.some((s) => s.url === msg.url)) return { result: 'error' };
      const result = await refreshSubscription(msg.url);
      if (result === 'updated') await apply();
      return { result };
    }
    case 'quickfix:check': {
      const changed = await checkQuickfix(true);
      if (changed) await apply();
      return loadQuickfixState();
    }
    default:
      return null;
  }
}

ext.runtime.onMessage.addListener((msg: Request, sender, sendResponse) => {
  // Only accept messages from our own extension contexts.
  if (sender.id !== ext.runtime.id) return false;
  // Content scripts run inside web pages and may only send their own few messages; everything
  // else (settings, imports, subscriptions) must come from an extension page (hardening).
  const fromExtensionPage = !sender.tab || (sender.url ?? '').startsWith(ext.runtime.getURL(''));
  if (!fromExtensionPage && !CONTENT_SCRIPT_MESSAGES.has(msg.type)) return false;
  handle(msg, sender).then(sendResponse, (e: Error) => sendResponse({ error: e.message }));
  return true;
});
