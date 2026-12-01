// SPDX-License-Identifier: GPL-3.0-or-later
// Filter compiler core (M1/M13): filter text -> IR -> target output + report.

import { buildCosmeticData, buildScriptletData, type CosmeticData, type ScriptletData } from '../../src/shared/filters/cosmetic';
import { isUnsafeRule, toDnrRules, type DnrRule } from '../../src/shared/filters/dnr';
import { parseList } from '../../src/shared/filters/parser';
import type { CosmeticFilter, NetworkFilter, ScriptletFilter } from '../../src/shared/filters/types';
import type { OutputModule, TargetLimits } from './outputs/types';

export interface ListSource {
  id: string;
  text: string;
  defaultEnabled: boolean;
  priority: number;
}

export interface ListReport {
  id: string;
  defaultEnabled: boolean;
  totalFilters: number;
  converted: { network: number; cosmetic: number; scriptlet: number };
  dnrRules: number;
  unsafeRules: number;
  regexRules: number;
  dropped: number;
  droppedByReason: Record<string, number>;
  droppedSamples: Record<string, string[]>;
}

export interface CompiledList {
  id: string;
  rules: DnrRule[];
  cosmetic: CosmeticData;
  scriptlets: ScriptletData;
  report: ListReport;
}

export interface CompileReport {
  target: string;
  lists: ListReport[];
  totals: {
    totalFilters: number;
    convertedFilters: number;
    droppedFilters: number;
    dnrRules: number;
    enabledByDefaultRules: number;
    regexRules: number;
    rulesets: number;
    enabledRulesets: number;
  };
  limits: { name: string; value: number; limit: number; ok: boolean; hard: boolean }[];
  limitsOk: boolean;
  warnings: string[];
}

function normalizeReason(reason: string): string {
  // Group reasons like "scriptlet not in catalog: aeld" by their stable prefix.
  return reason.replace(/:.*$/, '').replace(/\$[a-z0-9-]+$/i, '$<option>');
}

export function compileList(src: ListSource, module: OutputModule, limits: TargetLimits): CompiledList {
  const parsed = parseList(src.text, module.env);
  const network: NetworkFilter[] = [];
  const cosmetic: CosmeticFilter[] = [];
  const scriptlets: ScriptletFilter[] = [];
  for (const r of parsed.rules) {
    if (r.kind === 'network') network.push(r);
    else if (r.kind === 'cosmetic') cosmetic.push(r);
    else scriptlets.push(r);
  }
  const dnr = toDnrRules(network, { ...module.dnrOptions(limits), startId: 1 });
  const dropped = [...parsed.unsupported, ...dnr.dropped];
  const droppedByReason: Record<string, number> = {};
  const droppedSamples: Record<string, string[]> = {};
  for (const d of dropped) {
    const key = normalizeReason(d.reason);
    droppedByReason[key] = (droppedByReason[key] ?? 0) + 1;
    const samples = (droppedSamples[key] ??= []);
    if (samples.length < 3) samples.push(d.raw.slice(0, 160));
  }
  const report: ListReport = {
    id: src.id,
    defaultEnabled: src.defaultEnabled,
    totalFilters: parsed.rules.length + parsed.unsupported.length,
    converted: { network: network.length - dnr.dropped.length, cosmetic: cosmetic.length, scriptlet: scriptlets.length },
    dnrRules: dnr.rules.length,
    unsafeRules: dnr.rules.filter(isUnsafeRule).length,
    regexRules: dnr.regexCount,
    dropped: dropped.length,
    droppedByReason: Object.fromEntries(Object.entries(droppedByReason).sort((a, b) => b[1] - a[1])),
    droppedSamples,
  };
  return {
    id: src.id,
    rules: dnr.rules,
    cosmetic: buildCosmeticData(cosmetic),
    scriptlets: buildScriptletData(scriptlets),
    report,
  };
}

export function compileAll(sources: readonly ListSource[], module: OutputModule, limits: TargetLimits): { lists: CompiledList[]; report: CompileReport } {
  const ordered = [...sources].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const lists = ordered.map((s) => compileList(s, module, limits));
  const reports = lists.map((l) => l.report);
  const enabled = reports.filter((r) => r.defaultEnabled);
  const enabledRules = enabled.reduce((n, r) => n + r.dnrRules, 0);
  const warnings: string[] = [];

  const limitRows: CompileReport['limits'] = [
    { name: 'static rulesets', value: lists.length, limit: limits.maxStaticRulesets, ok: true, hard: true },
    { name: 'enabled static rulesets (default)', value: enabled.length, limit: limits.maxEnabledStaticRulesets, ok: true, hard: true },
    { name: 'enabled static rules (default)', value: enabledRules, limit: limits.maxEnabledStaticRulesBudget, ok: true, hard: module.budgetIsHardLimit },
    ...reports.map((r) => ({ name: `regex rules in ${r.id}`, value: r.regexRules, limit: limits.maxRegexRules, ok: true, hard: true })),
  ];
  for (const row of limitRows) row.ok = row.value <= row.limit;
  for (const row of limitRows) {
    if (!row.ok && !row.hard) warnings.push(`${row.name}: ${row.value} > ${row.limit} (uses the browser's shared global pool; checked at runtime via getAvailableStaticRuleCount)`);
  }
  const allRules = reports.reduce((n, r) => n + r.dnrRules, 0);
  if (allRules > limits.maxEnabledStaticRulesBudget) {
    warnings.push(`all lists together: ${allRules} rules > ${limits.maxEnabledStaticRulesBudget}; enabling every opt-in list may exceed the budget (UI reports it).`);
  }

  const report: CompileReport = {
    target: module.target,
    lists: reports,
    totals: {
      totalFilters: reports.reduce((n, r) => n + r.totalFilters, 0),
      convertedFilters: reports.reduce((n, r) => n + r.converted.network + r.converted.cosmetic + r.converted.scriptlet, 0),
      droppedFilters: reports.reduce((n, r) => n + r.dropped, 0),
      dnrRules: allRules,
      enabledByDefaultRules: enabledRules,
      regexRules: reports.reduce((n, r) => n + r.regexRules, 0),
      rulesets: lists.length,
      enabledRulesets: enabled.length,
    },
    limits: limitRows,
    limitsOk: limitRows.every((r) => r.ok || !r.hard),
    warnings,
  };
  return { lists, report };
}
