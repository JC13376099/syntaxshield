// SPDX-License-Identifier: GPL-3.0-or-later
// Applies settings to the browser: static rulesets, dynamic rules, content scripts.
// Idempotent; called on install/startup/settings change/permission change.

import { BUILD_TARGET, ext } from '../platform/browser';
import { isUnsafeRule, type DnrRule } from '../shared/filters/dnr';
import type { FilterEnv } from '../shared/filters/parser';
import type { ApplyStatus } from '../shared/messages';
import { inRange, PRIORITY_OFFSET_CUSTOM, PRIORITY_OFFSET_QUICKFIX, RULE_RANGES, type RuleRange } from '../shared/rule-ids';
import type { Settings } from '../shared/settings';
import { buildRegistrations, buildSiteOffRules, compileFilterLines, type CompiledFilters } from '../shared/site-rules';
import { conditionKeys, detectFeatures, runtimeLimits } from './features';
import { getListIndex, loadQuickfixState, saveApplyStatus } from './state';
import { loadSubscriptionData } from './subscriptions';
import { buildDomainRules } from '../shared/domain-rules';

export const filterEnv = (): FilterEnv => (BUILD_TARGET === 'firefox' ? 'firefox' : BUILD_TARGET === 'safari' ? 'safari' : 'chromium');

const splitLines = (text: string) => text.split(/\r?\n/);

type RegexCheck = (o: { regex: string; isCaseSensitive?: boolean }) => Promise<{ isSupported: boolean; reason?: string }>;
const regexVerdicts = new Map<string, boolean>();

/** Asks the browser whether it accepts a regex (Chrome: RE2 with a 2 KB compiled-size limit). */
export async function isRegexAccepted(regex: string, caseSensitive: boolean): Promise<boolean> {
  const check = (ext.declarativeNetRequest as unknown as { isRegexSupported?: RegexCheck }).isRegexSupported;
  if (typeof check !== 'function') return true;
  const key = `${caseSensitive ? 1 : 0}${regex}`;
  let ok = regexVerdicts.get(key);
  if (ok === undefined) {
    try {
      // isCaseSensitive defaults to true in the API, while DNR rules default to case-insensitive.
      ok = (await check.call(ext.declarativeNetRequest, { regex, isCaseSensitive: caseSensitive })).isSupported;
    } catch {
      ok = true;
    }
    regexVerdicts.set(key, ok);
  }
  return ok;
}

/**
 * Drops rules whose regexFilter the browser rejects. One such rule makes updateDynamicRules reject
 * the whole batch, which used to discard all own filters, domain rules, quick fixes and
 * subscriptions (found 2026-12-02 with `/(https?:\/\/)104\.154\..{100,}/` from EasyList).
 */
export async function dropUnsupportedRegex(rules: readonly DnrRule[]): Promise<{ kept: DnrRule[]; rejected: number }> {
  const kept: DnrRule[] = [];
  let rejected = 0;
  for (const r of rules) {
    const re = r.condition.regexFilter;
    if (re === undefined || (await isRegexAccepted(re, !!r.condition.isUrlFilterCaseSensitive))) kept.push(r);
    else rejected++;
  }
  return { kept, rejected };
}

export async function compileCustom(settings: Settings): Promise<CompiledFilters> {
  const limits = await runtimeLimits();
  return compileFilterLines(splitLines(settings.customFilters), filterEnv(), {
    conditionKeys: await conditionKeys(),
    maxRegexRules: Math.min(200, limits.maxRegexRules),
    startId: RULE_RANGES.custom.start,
    maxRules: RULE_RANGES.custom.end - RULE_RANGES.custom.start + 1,
    priorityOffset: PRIORITY_OFFSET_CUSTOM,
  });
}

export async function compileQuickfix(): Promise<CompiledFilters> {
  const state = await loadQuickfixState();
  const valid = state.expires !== null && Date.parse(state.expires) > Date.now();
  const limits = await runtimeLimits();
  return compileFilterLines(valid ? state.lines : [], filterEnv(), {
    conditionKeys: await conditionKeys(),
    maxRegexRules: Math.min(200, limits.maxRegexRules),
    startId: RULE_RANGES.quickfix.start,
    maxRules: RULE_RANGES.quickfix.end - RULE_RANGES.quickfix.start + 1,
    priorityOffset: PRIORITY_OFFSET_QUICKFIX,
  });
}

/**
 * Subscribed lists (M16) get the dynamic capacity left after site exceptions, own filters and
 * quick fixes, in subscription order. Rules that do not fit are counted per list ("truncated")
 * and reported in the UI; they never cause an error.
 */
export async function compileSubscriptions(
  settings: Settings,
  capacity: number,
  unsafeCapacity: number,
): Promise<{ rules: DnrRule[]; status: Record<string, { rules: number; truncated: number; skipped: number }> }> {
  const data = await loadSubscriptionData();
  const keys = await conditionKeys();
  const rules: DnrRule[] = [];
  const status: Record<string, { rules: number; truncated: number; skipped: number }> = {};
  let nextId = RULE_RANGES.subscriptions.start;
  let remaining = Math.max(0, Math.min(capacity, RULE_RANGES.subscriptions.end - RULE_RANGES.subscriptions.start + 1));
  let unsafeLeft = Math.max(0, unsafeCapacity);
  let regexLeft = 500;
  for (const sub of settings.subscriptions) {
    const d = data[sub.url];
    if (!sub.enabled || !d?.lines.length) continue;
    const c = compileFilterLines(d.lines, filterEnv(), {
      conditionKeys: keys, maxRegexRules: regexLeft, startId: nextId, maxRules: remaining, priorityOffset: 0,
    });
    let truncated = c.truncated;
    const kept: DnrRule[] = [];
    for (const r of c.rules) {
      if (isUnsafeRule(r)) {
        if (unsafeLeft === 0) {
          truncated++;
          continue;
        }
        unsafeLeft--;
      }
      kept.push(r);
    }
    const accepted = await dropUnsupportedRegex(kept);
    regexLeft -= accepted.kept.filter((r) => r.condition.regexFilter).length;
    rules.push(...accepted.kept);
    nextId += c.rules.length;
    remaining -= accepted.kept.length;
    // Rules that parsed but cannot be applied here (regex budget, unsupported condition keys,
    // regexes the browser rejects).
    const skipped = c.issues.filter((i) => i.line > 0).length + accepted.rejected;
    status[sub.url] = { rules: accepted.kept.length, truncated, skipped };
  }
  return { rules, status };
}

/** Replaces all dynamic rules of the given ranges in one atomic call. */
async function replaceDynamic(ranges: RuleRange[], rules: DnrRule[]): Promise<void> {
  const existing = await ext.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.filter((r) => ranges.some((range) => inRange(r.id, range))).map((r) => r.id);
  await ext.declarativeNetRequest.updateDynamicRules({
    removeRuleIds,
    addRules: rules as unknown as chrome.declarativeNetRequest.Rule[],
  });
}

async function syncStaticRulesets(settings: Settings, errors: string[]): Promise<void> {
  const index = await getListIndex();
  const known = index.lists.map((l) => l.id);
  const enabledNow = await ext.declarativeNetRequest.getEnabledRulesets();
  const wanted = settings.enabledLists.filter((id) => known.includes(id));
  const enableRulesetIds = wanted.filter((id) => !enabledNow.includes(id));
  const disableRulesetIds = enabledNow.filter((id) => !wanted.includes(id));
  if (!enableRulesetIds.length && !disableRulesetIds.length) return;
  try {
    await ext.declarativeNetRequest.updateEnabledRulesets({ enableRulesetIds, disableRulesetIds });
  } catch (e) {
    // Typically: not enough rules left in the shared pool / too many enabled rulesets.
    errors.push(`rulesets: ${(e as Error).message}`);
    if (disableRulesetIds.length) {
      await ext.declarativeNetRequest.updateEnabledRulesets({ disableRulesetIds }).catch(() => undefined);
    }
  }
}

export async function grantedOrigins(): Promise<string[]> {
  try {
    return (await ext.permissions.getAll()).origins ?? [];
  } catch {
    return [];
  }
}

async function syncContentScripts(settings: Settings, errors: string[]): Promise<void> {
  const features = await detectFeatures();
  if (!features.registerContentScripts) return;
  const index = await getListIndex();
  const scriptletLists = index.lists
    .filter((l) => l.hasScriptlets && settings.enabledLists.includes(l.id))
    .map((l) => ({ id: l.id, hosts: l.scriptletHosts ?? [] }));
  const regs = buildRegistrations(settings, await grantedOrigins(), scriptletLists, features.mainWorld);
  try {
    const existing = await ext.scripting.getRegisteredContentScripts();
    const ours = existing.filter((s) => s.id.startsWith('ss-')).map((s) => s.id);
    if (ours.length) await ext.scripting.unregisterContentScripts({ ids: ours });
    if (regs.length) {
      await ext.scripting.registerContentScripts(
        regs.map((r) => ({ ...r, persistAcrossSessions: true })) as chrome.scripting.RegisteredContentScript[],
      );
    }
  } catch (e) {
    errors.push(`content scripts: ${(e as Error).message}`);
  }
}

let applying: Promise<ApplyStatus> | null = null;
let pending = false;

/** Serialized apply: concurrent calls coalesce so DNR updates never race. */
export function applyAll(settings: () => Promise<Settings>): Promise<ApplyStatus> {
  if (applying) {
    pending = true;
    return applying;
  }
  applying = (async () => {
    try {
      let status: ApplyStatus | undefined;
      do {
        pending = false;
        try {
          status = await applyOnce(await settings());
        } catch (e) {
          // A change arrived meanwhile: apply it instead of failing (and losing) it.
          if (!pending) throw e;
        }
      } while (pending);
      return status!;
    } finally {
      // Also after an error (e.g. storage quota), so the next call applies again instead of
      // returning this rejected promise forever.
      applying = null;
    }
  })();
  return applying;
}

/**
 * True when quick-fix rules are still installed although the signed file has expired. The daily
 * check only re-applies when a newer file arrives, so without this an expired (or no longer
 * published) fix would keep blocking until the next settings change or browser start.
 */
export async function quickfixRulesExpired(): Promise<boolean> {
  const state = await loadQuickfixState();
  if (state.expires !== null && Date.parse(state.expires) > Date.now()) return false;
  const rules = await ext.declarativeNetRequest.getDynamicRules();
  return rules.some((r) => inRange(r.id, 'quickfix'));
}

async function applyOnce(settings: Settings): Promise<ApplyStatus> {
  const errors: string[] = [];
  const limits = await runtimeLimits();
  await syncStaticRulesets(settings, errors);

  // Own filters and quick fixes: regexes the browser rejects are left out here (the filter syntax
  // check reports them), so all other rules still apply.
  const custom = await dropUnsupportedRegex((await compileCustom(settings)).rules);
  const quickfix = await dropUnsupportedRegex(settings.quickfixEnabled ? (await compileQuickfix()).rules : []);
  const siteRules = buildSiteOffRules(settings);
  const domainRules = buildDomainRules(settings.domainRules, await conditionKeys());
  const own = [...siteRules, ...domainRules, ...custom.kept, ...quickfix.kept];
  const subs = await compileSubscriptions(settings, limits.maxDynamicRules - own.length, limits.maxUnsafeDynamicRules - own.filter(isUnsafeRule).length);
  const all = [...own, ...subs.rules];
  let dynamicRules = all.length;
  const ranges: RuleRange[] = ['modes', 'domainRules', 'custom', 'quickfix', 'subscriptions'];
  try {
    if (all.length > limits.maxDynamicRules) throw new Error(`dynamic rule limit ${limits.maxDynamicRules} exceeded (${all.length})`);
    await replaceDynamic(ranges, all);
  } catch (e) {
    errors.push(`dynamic rules: ${(e as Error).message}`);
    // Keep the most important part working: site exceptions.
    try {
      await replaceDynamic(ranges, siteRules);
      dynamicRules = siteRules.length;
    } catch (e2) {
      errors.push(`site rules: ${(e2 as Error).message}`);
    }
  }

  await syncContentScripts(settings, errors);
  const status: ApplyStatus = {
    ok: errors.length === 0, errors, dynamicRules, dynamicLimit: limits.maxDynamicRules, subscriptions: subs.status,
  };
  await saveApplyStatus(status);
  return status;
}
