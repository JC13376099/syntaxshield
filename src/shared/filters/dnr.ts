// SPDX-License-Identifier: GPL-3.0-or-later
// Common mapping from network-filter IR to declarativeNetRequest rules. Target-specific
// output modules (tools/compiler/outputs/*) configure it through `DnrTargetOptions`.

import type { NetworkFilter, ResourceType, UnsupportedFilter } from './types';

export interface DnrCondition {
  urlFilter?: string;
  regexFilter?: string;
  isUrlFilterCaseSensitive?: boolean;
  initiatorDomains?: string[];
  excludedInitiatorDomains?: string[];
  requestDomains?: string[];
  excludedRequestDomains?: string[];
  topDomains?: string[];
  excludedTopDomains?: string[];
  resourceTypes?: ResourceType[];
  excludedResourceTypes?: ResourceType[];
  requestMethods?: string[];
  excludedRequestMethods?: string[];
  domainType?: 'firstParty' | 'thirdParty';
}

export interface DnrAction {
  type: 'block' | 'allow' | 'allowAllRequests' | 'upgradeScheme' | 'redirect' | 'modifyHeaders';
  redirect?: { transform?: { queryTransform?: { removeParams?: string[] } } };
}

export interface DnrRule {
  id: number;
  priority: number;
  action: DnrAction;
  condition: DnrCondition;
}

export interface DnrTargetOptions {
  /** Condition keys the target understands (from limits.json or RuleConditionKeys at runtime). */
  conditionKeys: ReadonlySet<string>;
  /** Max regex rules for this batch (static: per ruleset, dynamic: total). */
  maxRegexRules: number;
  /**
   * Regexes the target rejects (Chromium: compiled size above 2 KB), as `regexKey()` strings.
   * Static builds read them from tools/compiler/regex-rejected.json (tools/check-regex.ts).
   */
  rejectedRegex?: ReadonlySet<string>;
  /** Max requestDomains entries per merged rule. */
  maxDomainsPerRule?: number;
  /** Condition key renames for targets using other names (e.g. Safari: initiatorDomains -> domains). */
  keyAliases?: Readonly<Record<string, string>>;
  /** First rule ID. */
  startId?: number;
  /** Added to every priority (used for user rules that must outrank list rules). */
  priorityOffset?: number;
}

/** Key of a regex in DnrTargetOptions.rejectedRegex (case sensitivity changes RE2's size). */
export const regexKey = (regex: string, caseSensitive: boolean): string => `${caseSensitive ? 'cs' : 'ci'}:${regex}`;

export interface DnrConversion {
  rules: DnrRule[];
  dropped: UnsupportedFilter[];
  regexCount: number;
}

export const PRIORITY = {
  block: 1,
  allow: 2,
  importantBlock: 3,
  importantAllow: 4,
} as const;

const VALID_METHODS = new Set(['connect', 'delete', 'get', 'head', 'options', 'patch', 'post', 'put', 'other']);

function priorityOf(f: NetworkFilter): number {
  if (f.exception) return f.important ? PRIORITY.importantAllow : PRIORITY.allow;
  return f.important ? PRIORITY.importantBlock : PRIORITY.block;
}

function actionOf(f: NetworkFilter): DnrAction {
  if (f.removeParams) {
    return { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: [...f.removeParams] } } } };
  }
  if (f.exception) return { type: f.document ? 'allowAllRequests' : 'allow' };
  return { type: 'block' };
}

/** Builds the condition without the URL pattern part. */
function baseCondition(f: NetworkFilter): DnrCondition | string {
  const c: DnrCondition = {};
  if (f.initiatorDomains) c.initiatorDomains = [...f.initiatorDomains];
  if (f.excludedInitiatorDomains) c.excludedInitiatorDomains = [...f.excludedInitiatorDomains];
  if (f.requestDomains) c.requestDomains = [...f.requestDomains];
  if (f.excludedRequestDomains) c.excludedRequestDomains = [...f.excludedRequestDomains];
  if (f.thirdParty !== undefined) c.domainType = f.thirdParty ? 'thirdParty' : 'firstParty';
  if (f.requestMethods) {
    if (f.requestMethods.some((m) => !VALID_METHODS.has(m))) return 'unsupported request method';
    c.requestMethods = [...f.requestMethods];
  }
  if (f.excludedRequestMethods) {
    if (f.excludedRequestMethods.some((m) => !VALID_METHODS.has(m))) return 'unsupported request method';
    c.excludedRequestMethods = [...f.excludedRequestMethods];
  }
  if (f.document) {
    c.resourceTypes = ['main_frame', 'sub_frame'];
  } else if (f.removeParams && !f.resourceTypes) {
    c.resourceTypes = ['main_frame', 'sub_frame'];
  } else if (f.resourceTypes) {
    c.resourceTypes = [...f.resourceTypes];
  } else if (f.excludedResourceTypes) {
    c.excludedResourceTypes = [...f.excludedResourceTypes];
  }
  return c;
}

function sortedKeyString(c: DnrCondition): string {
  return JSON.stringify(Object.keys(c).sort().map((k) => [k, (c as Record<string, unknown>)[k]]));
}

/**
 * Converts network filters to DNR rules. Pure `||host^` filters with identical options are
 * merged into one rule with `requestDomains` (one rule instead of thousands).
 * Output is deterministic for identical input.
 */
export function toDnrRules(filters: readonly NetworkFilter[], opts: DnrTargetOptions): DnrConversion {
  const dropped: UnsupportedFilter[] = [];
  const out: Omit<DnrRule, 'id'>[] = [];
  const maxDomains = opts.maxDomainsPerRule ?? 1000;
  const priorityOffset = opts.priorityOffset ?? 0;
  let regexCount = 0;

  // groups: key -> { template, domains }
  const hostGroups = new Map<string, { priority: number; action: DnrAction; condition: DnrCondition; domains: Set<string> }>();
  const paramGroups = new Map<string, { priority: number; condition: DnrCondition; params: Set<string> }>();

  for (const f of filters) {
    const base = baseCondition(f);
    if (typeof base === 'string') {
      dropped.push({ kind: 'unsupported', raw: f.raw, reason: base });
      continue;
    }
    const priority = priorityOf(f) + priorityOffset;
    const action = actionOf(f);

    // Merge pure removeparam filters (no URL pattern) into grouped rules.
    if (f.removeParams && f.pattern.type === 'any') {
      const key = sortedKeyString(base) + priority;
      let g = paramGroups.get(key);
      if (!g) paramGroups.set(key, (g = { priority, condition: base, params: new Set() }));
      for (const p of f.removeParams) g.params.add(p);
      continue;
    }

    if (
      f.pattern.type === 'hostname' &&
      opts.conditionKeys.has('requestDomains') &&
      !base.requestDomains &&
      !base.excludedRequestDomains
    ) {
      const key = `${sortedKeyString(base)}|${JSON.stringify(action)}|${priority}`;
      let g = hostGroups.get(key);
      if (!g) hostGroups.set(key, (g = { priority, action, condition: base, domains: new Set() }));
      g.domains.add(f.pattern.value);
      continue;
    }

    const condition: DnrCondition = { ...base };
    switch (f.pattern.type) {
      case 'hostname':
        condition.urlFilter = `||${f.pattern.value}^`;
        break;
      case 'urlFilter':
        condition.urlFilter = f.pattern.value;
        if (f.matchCase) condition.isUrlFilterCaseSensitive = true;
        break;
      case 'regex':
        if (opts.rejectedRegex?.has(regexKey(f.pattern.value, f.matchCase))) {
          dropped.push({ kind: 'unsupported', raw: f.raw, reason: 'regex exceeds the browser regex memory limit' });
          continue;
        }
        if (regexCount >= opts.maxRegexRules) {
          dropped.push({ kind: 'unsupported', raw: f.raw, reason: 'regex rule limit reached' });
          continue;
        }
        regexCount++;
        condition.regexFilter = f.pattern.value;
        if (f.matchCase) condition.isUrlFilterCaseSensitive = true;
        break;
      case 'any':
        break;
    }
    out.push({ priority, action, condition });
  }

  for (const g of hostGroups.values()) {
    const domains = [...g.domains].sort();
    for (let i = 0; i < domains.length; i += maxDomains) {
      out.push({
        priority: g.priority,
        action: g.action,
        condition: { ...g.condition, requestDomains: domains.slice(i, i + maxDomains) },
      });
    }
  }

  // Grouped $removeparam: two plain urlFilter rules per parameter ("?p=" and "&p="), each removing
  // the whole group in one redirect. No regex: Chrome skips regexes > 2 KB compiled (found in E2E,
  // see tests/e2e/core.spec.ts "tracking parameters"), and regex rules are a scarce budget.
  for (const g of paramGroups.values()) {
    const params = [...g.params].sort();
    for (const p of params) {
      if (!/^[\x21-\x7e]+$/.test(p) || /[*^|]/.test(p)) {
        dropped.push({ kind: 'unsupported', raw: `$removeparam=${p}`, reason: 'parameter name not usable in urlFilter' });
        continue;
      }
      for (const sep of ['?', '&']) {
        out.push({
          priority: g.priority,
          action: { type: 'redirect', redirect: { transform: { queryTransform: { removeParams: params } } } },
          condition: { ...g.condition, urlFilter: `${sep}${p}=` },
        });
      }
    }
  }

  // Drop condition keys the target does not support.
  const rules: DnrRule[] = [];
  let id = opts.startId ?? 1;
  for (const r of out) {
    if (opts.keyAliases) {
      const renamed: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(r.condition)) renamed[opts.keyAliases[k] ?? k] = v;
      r.condition = renamed as DnrCondition;
    }
    const unsupportedKey = Object.keys(r.condition).find((k) => !opts.conditionKeys.has(k));
    if (unsupportedKey) {
      dropped.push({ kind: 'unsupported', raw: JSON.stringify(r.condition).slice(0, 200), reason: `condition ${unsupportedKey} not supported by target` });
      continue;
    }
    rules.push({ id: id++, priority: r.priority, action: r.action, condition: r.condition });
  }
  return { rules, dropped, regexCount };
}

export function isUnsafeRule(rule: DnrRule): boolean {
  return !['block', 'allow', 'allowAllRequests', 'upgradeScheme'].includes(rule.action.type);
}
