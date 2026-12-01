// SPDX-License-Identifier: GPL-3.0-or-later
// Applies settings to the browser: static rulesets, dynamic rules, content scripts.
// Idempotent; called on install/startup/settings change/permission change.

import { BUILD_TARGET, ext } from '../platform/browser';
import type { DnrRule } from '../shared/filters/dnr';
import type { FilterEnv } from '../shared/filters/parser';
import type { ApplyStatus } from '../shared/messages';
import { inRange, PRIORITY_OFFSET_CUSTOM, PRIORITY_OFFSET_QUICKFIX, RULE_RANGES, type RuleRange } from '../shared/rule-ids';
import type { Settings } from '../shared/settings';
import { buildRegistrations, buildSiteOffRules, compileFilterLines, type CompiledFilters } from '../shared/site-rules';
import { conditionKeys, detectFeatures, runtimeLimits } from './features';
import { getListIndex, loadQuickfixState, saveApplyStatus } from './state';

export const filterEnv = (): FilterEnv => (BUILD_TARGET === 'firefox' ? 'firefox' : BUILD_TARGET === 'safari' ? 'safari' : 'chromium');

const splitLines = (text: string) => text.split(/\r?\n/);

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
  const scriptletLists = index.lists.filter((l) => l.hasScriptlets && settings.enabledLists.includes(l.id)).map((l) => l.id);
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
    let status: ApplyStatus;
    do {
      pending = false;
      status = await applyOnce(await settings());
    } while (pending);
    applying = null;
    return status;
  })();
  return applying;
}

async function applyOnce(settings: Settings): Promise<ApplyStatus> {
  const errors: string[] = [];
  const limits = await runtimeLimits();
  await syncStaticRulesets(settings, errors);

  const custom = await compileCustom(settings);
  const quickfix = settings.quickfixEnabled ? await compileQuickfix() : { rules: [] as DnrRule[] };
  const siteRules = buildSiteOffRules(settings);
  const all = [...siteRules, ...custom.rules, ...quickfix.rules];
  let dynamicRules = all.length;
  try {
    if (all.length > limits.maxDynamicRules) throw new Error(`dynamic rule limit ${limits.maxDynamicRules} exceeded (${all.length})`);
    await replaceDynamic(['modes', 'custom', 'quickfix'], all);
  } catch (e) {
    errors.push(`dynamic rules: ${(e as Error).message}`);
    // Keep the most important part working: site exceptions.
    try {
      await replaceDynamic(['modes', 'custom', 'quickfix'], siteRules);
      dynamicRules = siteRules.length;
    } catch (e2) {
      errors.push(`site rules: ${(e2 as Error).message}`);
    }
  }

  await syncContentScripts(settings, errors);
  const status: ApplyStatus = { ok: errors.length === 0, errors, dynamicRules, dynamicLimit: limits.maxDynamicRules };
  await saveApplyStatus(status);
  return status;
}
