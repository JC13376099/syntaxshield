// SPDX-License-Identifier: GPL-3.0-or-later
// Runtime feature detection (M14). Never browser sniffing – only checks what the API offers.

import { dnrConstant, ext, hasFunction } from '../platform/browser';
import { ed25519Supported } from '../shared/quickfix';
import { getListIndex } from './state';

export interface Features {
  badgeCount: boolean;
  matchedRules: boolean;
  availableStaticRuleCount: boolean;
  registerContentScripts: boolean;
  mainWorld: boolean;
  sessionStorage: boolean;
  syncStorage: boolean;
  managedStorage: boolean;
  contextMenus: boolean;
  ed25519: boolean;
  ruleConditionKeysEnum: boolean;
}

export async function detectFeatures(): Promise<Features> {
  const dnr = ext.declarativeNetRequest as unknown as Record<string, unknown>;
  const scripting = ext.scripting as unknown as Record<string, unknown> | undefined;
  return {
    badgeCount: hasFunction(dnr, 'setExtensionActionOptions'),
    matchedRules: hasFunction(dnr, 'getMatchedRules'),
    availableStaticRuleCount: hasFunction(dnr, 'getAvailableStaticRuleCount'),
    registerContentScripts: hasFunction(scripting, 'registerContentScripts'),
    // The ExecutionWorld enum exists where MAIN world is supported (Chrome 102+, Firefox 128+; we require 140, A26);
    // Safari < 27.2 lacks the enum but accepts the string (see policy-review §2).
    mainWorld: !!(scripting && (scripting.ExecutionWorld as Record<string, string> | undefined)?.MAIN),
    sessionStorage: !!ext.storage.session,
    syncStorage: !!ext.storage.sync,
    managedStorage: !!ext.storage.managed,
    contextMenus: !!ext.contextMenus,
    ed25519: await ed25519Supported(crypto.subtle),
    ruleConditionKeysEnum: !!dnr.RuleConditionKeys,
  };
}

/**
 * Condition keys usable for dynamic rules: from RuleConditionKeys when the browser reports it
 * (Chrome 145+), otherwise the build-time list for this target (fallback).
 */
export async function conditionKeys(): Promise<Set<string>> {
  const reported = (ext.declarativeNetRequest as unknown as Record<string, unknown>).RuleConditionKeys as
    | Record<string, string>
    | undefined;
  if (reported) return new Set(Object.values(reported));
  const index = await getListIndex();
  return new Set((index.limits.conditionKeys as string[] | undefined) ?? []);
}

export interface RuntimeLimits {
  maxDynamicRules: number;
  maxUnsafeDynamicRules: number;
  maxRegexRules: number;
  maxEnabledStaticRulesets: number;
  guaranteedStaticRules: number;
}

export async function runtimeLimits(): Promise<RuntimeLimits> {
  const index = await getListIndex();
  const l = index.limits as Record<string, number>;
  return {
    maxDynamicRules: dnrConstant('MAX_NUMBER_OF_DYNAMIC_RULES', l.maxDynamicRules ?? 5000),
    maxUnsafeDynamicRules: dnrConstant('MAX_NUMBER_OF_UNSAFE_DYNAMIC_RULES', l.maxUnsafeDynamicRules ?? 5000),
    maxRegexRules: dnrConstant('MAX_NUMBER_OF_REGEX_RULES', l.maxRegexRules ?? 1000),
    maxEnabledStaticRulesets: dnrConstant('MAX_NUMBER_OF_ENABLED_STATIC_RULESETS', l.maxEnabledStaticRulesets ?? 20),
    guaranteedStaticRules: dnrConstant('GUARANTEED_MINIMUM_STATIC_RULES', l.guaranteedStaticRules ?? 30000),
  };
}

export async function availableStaticRules(): Promise<number | null> {
  const dnr = ext.declarativeNetRequest;
  if (!hasFunction(dnr, 'getAvailableStaticRuleCount')) return null;
  try {
    return await dnr.getAvailableStaticRuleCount();
  } catch {
    return null;
  }
}
