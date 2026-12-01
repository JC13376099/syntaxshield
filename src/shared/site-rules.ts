// SPDX-License-Identifier: GPL-3.0-or-later
// Pure builders for dynamic rules and content-script registrations derived from settings.

import { buildCosmeticData, buildScriptletData, type CosmeticData, type ScriptletData } from './filters/cosmetic';
import { toDnrRules, type DnrRule } from './filters/dnr';
import { parseFilter, type FilterEnv } from './filters/parser';
import type { CosmeticFilter, NetworkFilter, ScriptletFilter } from './filters/types';
import type { ValidationIssue } from './messages';
import { PRIORITY_SITE_OFF, RULE_RANGES } from './rule-ids';
import { hostPatterns, modeAtLeast, type Mode, type Settings } from './settings';

/** allowAllRequests rules for hosts in mode "off" (exceptions, M11). */
export function buildSiteOffRules(settings: Settings): DnrRule[] {
  const off = Object.entries(settings.hostModes).filter(([, m]) => m === 'off').map(([h]) => h).sort();
  if (off.length === 0) return [];
  // More specific hosts with another mode below an "off" host stay filtered.
  const carveOuts = Object.entries(settings.hostModes)
    .filter(([h, m]) => m !== 'off' && off.some((o) => h.endsWith(`.${o}`)))
    .map(([h]) => h)
    .sort();
  const rules: DnrRule[] = [];
  const chunk = 1000;
  for (let i = 0; i < off.length; i += chunk) {
    rules.push({
      id: RULE_RANGES.modes.start + rules.length,
      priority: PRIORITY_SITE_OFF,
      action: { type: 'allowAllRequests' },
      condition: {
        requestDomains: off.slice(i, i + chunk),
        ...(carveOuts.length ? { excludedRequestDomains: carveOuts } : {}),
        resourceTypes: ['main_frame', 'sub_frame'],
      },
    });
  }
  return rules;
}

export interface CompiledFilters {
  rules: DnrRule[];
  cosmetic: CosmeticData;
  scriptlets: ScriptletData;
  issues: ValidationIssue[];
  /** Rules dropped because the capacity (maxRules) was exhausted. */
  truncated: number;
}

/** Parses user/quick-fix filter text into dynamic rules + cosmetic/scriptlet data. */
export function compileFilterLines(
  lines: readonly string[],
  env: FilterEnv,
  opts: { conditionKeys: ReadonlySet<string>; maxRegexRules: number; startId: number; maxRules: number; priorityOffset: number },
): CompiledFilters {
  const network: NetworkFilter[] = [];
  const cosmetic: CosmeticFilter[] = [];
  const scriptlets: ScriptletFilter[] = [];
  const issues: ValidationIssue[] = [];
  lines.forEach((text, i) => {
    const r = parseFilter(text);
    if (!r) return;
    if (r.kind === 'unsupported') issues.push({ line: i + 1, text: text.trim(), reason: r.reason });
    else if (r.kind === 'network') network.push(r);
    else if (r.kind === 'cosmetic') cosmetic.push(r);
    else scriptlets.push(r);
  });
  const dnr = toDnrRules(network, {
    conditionKeys: opts.conditionKeys,
    maxRegexRules: opts.maxRegexRules,
    startId: opts.startId,
    priorityOffset: opts.priorityOffset,
  });
  for (const d of dnr.dropped) {
    const idx = lines.findIndex((l) => l.trim() === d.raw);
    issues.push({ line: idx + 1, text: d.raw, reason: d.reason });
  }
  let rules = dnr.rules;
  let truncated = 0;
  if (rules.length > opts.maxRules) {
    truncated = rules.length - opts.maxRules;
    issues.push({ line: 0, text: '', reason: `rule capacity exceeded: ${rules.length} > ${opts.maxRules}` });
    rules = rules.slice(0, opts.maxRules);
  }
  return { rules, cosmetic: buildCosmeticData(cosmetic), scriptlets: buildScriptletData(scriptlets), issues, truncated };
}

export interface ScriptRegistration {
  id: string;
  js: string[];
  matches: string[];
  excludeMatches?: string[];
  runAt: 'document_start';
  allFrames: boolean;
  world?: 'MAIN' | 'ISOLATED';
}

/**
 * Content-script registrations (M3/M4/M5):
 * - cosmetic content script on every granted origin except sites in mode "off"
 * - per-list MAIN-world scriptlets only on sites in mode optimal/complete
 * `grantedOrigins` are the host permissions the user granted (optional permissions).
 */
export function buildRegistrations(
  settings: Settings,
  grantedOrigins: readonly string[],
  scriptletLists: readonly { id: string; hosts: readonly string[] }[],
  supportsMainWorld: boolean,
): ScriptRegistration[] {
  const allUrls = grantedOrigins.some((o) => o === '<all_urls>' || o === '*://*/*');
  const granted = allUrls ? ['<all_urls>'] : grantedOrigins.filter((o) => /^(\*|https?):\/\//.test(o));
  if (granted.length === 0) return [];

  const hostsWith = (pred: (m: string) => boolean) =>
    Object.entries(settings.hostModes).filter(([, m]) => pred(m)).map(([h]) => h).sort();
  const offPatterns = hostsWith((m) => m === 'off').flatMap(hostPatterns);
  const regs: ScriptRegistration[] = [
    {
      id: 'ss-cosmetic',
      js: ['content/cosmetic.js'],
      matches: granted,
      ...(offPatterns.length ? { excludeMatches: offPatterns } : {}),
      runAt: 'document_start',
      allFrames: true,
    },
  ];

  if (!supportsMainWorld || scriptletLists.length === 0) return regs;
  const strong = hostsWith((m) => modeAtLeast(m as Mode, 'optimal'));
  const weak = hostsWith((m) => !modeAtLeast(m as Mode, 'optimal'));
  const within = (h: string, parent: string) => h === parent || h.endsWith(`.${parent}`);
  const defaultStrong = modeAtLeast(settings.defaultMode, 'optimal');

  // Register each list's MAIN-world file only for the hosts that list has scriptlets for.
  // Injecting it into every frame cost up to +38 % load time on iframe-heavy pages in CI.
  for (const list of scriptletLists) {
    let hosts: string[];
    if (defaultStrong) {
      hosts = [...list.hosts];
    } else {
      const set = new Set<string>();
      for (const h of list.hosts) {
        for (const s of strong) {
          if (within(h, s)) set.add(h);
          else if (within(s, h)) set.add(s);
        }
      }
      hosts = [...set];
    }
    // Weaker overrides that overlap a registered host must be excluded explicitly.
    const excluded = weak.filter((w) => hosts.some((h) => within(w, h) || within(h, w)));
    if (hosts.length === 0) continue;
    regs.push({
      id: `ss-scriptlets-${list.id}`,
      js: [`scriptlets/${list.id}.js`],
      matches: hosts.sort().flatMap(hostPatterns),
      ...(excluded.length ? { excludeMatches: excluded.flatMap(hostPatterns) } : {}),
      runAt: 'document_start',
      allFrames: true,
      world: 'MAIN',
    });
  }
  return regs;
}
