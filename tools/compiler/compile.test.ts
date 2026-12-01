// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { compileAll } from './compile';
import { OUTPUT_MODULES } from './outputs';
import limitsJson from './limits.json';
import type { TargetLimits } from './outputs/types';

const limits = limitsJson as unknown as Record<string, TargetLimits>;

describe('compiler report and limits', () => {
  const sources = [
    { id: 'a', text: '||ads.com^\n##.ad\nx.com##+js(acs, y)\n||a.com^$popup', defaultEnabled: true, priority: 1 },
    { id: 'b', text: '/b+/\n/c+/', defaultEnabled: true, priority: 2 },
  ];

  it('reports converted and dropped filters with reasons', () => {
    const { report } = compileAll(sources, OUTPUT_MODULES.chromium, limits.chromium!);
    const a = report.lists.find((l) => l.id === 'a')!;
    expect(a.totalFilters).toBe(4);
    expect(a.converted).toEqual({ network: 1, cosmetic: 1, scriptlet: 0 });
    expect(a.dropped).toBe(2);
    expect(Object.keys(a.droppedByReason).sort()).toEqual(['scriptlet not in catalog', 'unsupported option $<option>']);
    expect(report.totals.regexRules).toBe(2);
    expect(report.limitsOk).toBe(true);
  });

  it('fails hard limits for Firefox but only warns for the Chromium global pool', () => {
    const tiny = { ...limits.firefox!, maxEnabledStaticRulesBudget: 1 };
    expect(compileAll(sources, OUTPUT_MODULES.firefox, tiny).report.limitsOk).toBe(false);
    const tinyChrome = { ...limits.chromium!, maxEnabledStaticRulesBudget: 1 };
    const r = compileAll(sources, OUTPUT_MODULES.chromium, tinyChrome).report;
    expect(r.limitsOk).toBe(true);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('drops regex rules beyond the per-ruleset limit and reports them', () => {
    const tiny = { ...limits.chromium!, maxRegexRules: 1 };
    const b = compileAll(sources, OUTPUT_MODULES.chromium, tiny).report.lists.find((l) => l.id === 'b')!;
    expect(b.regexRules).toBe(1);
    expect(b.droppedByReason['regex rule limit reached']).toBe(1);
  });

  it('shares one parser across all output modules', () => {
    const counts = (['chromium', 'firefox', 'safari'] as const).map(
      (t) => compileAll(sources, OUTPUT_MODULES[t], limits[t]!).report.lists[0]!.converted.cosmetic,
    );
    expect(counts).toEqual([1, 1, 1]);
  });
});
