// SPDX-License-Identifier: GPL-3.0-or-later
// Per-site domain rules (M18): block or allow a request domain on one website or everywhere.
// Pure logic, unit-tested.

import type { DnrRule } from './filters/dnr';
import { normalizeHostname } from './filters/parser';
import { RULE_RANGES } from './rule-ids';

export interface DomainRule {
  /** Request domain (and its subdomains). */
  domain: string;
  /** Website the rule applies to (site key), or null = everywhere. */
  site: string | null;
  action: 'block' | 'allow';
}

export const MAX_DOMAIN_RULES = 1000;
/** Above own filters (11-14) and lists (1-4), below site "off" (100). */
export const PRIORITY_DOMAIN_RULE = 50;

export function sanitizeDomainRules(input: unknown): DomainRule[] {
  if (!Array.isArray(input)) return [];
  const out: DomainRule[] = [];
  const seen = new Set<string>();
  for (const r of input) {
    if (!r || typeof r !== 'object') continue;
    const { domain, site, action } = r as Record<string, unknown>;
    const d = typeof domain === 'string' ? normalizeHostname(domain) : undefined;
    const s = site === null || site === undefined ? null : typeof site === 'string' ? normalizeHostname(site) ?? undefined : undefined;
    if (!d || !d.includes('.') || s === undefined || (action !== 'block' && action !== 'allow')) continue;
    const key = `${d}|${s ?? '*'}`;
    if (seen.has(key)) continue; // one rule per domain+scope; the latest wins via setDomainRule
    seen.add(key);
    out.push({ domain: d, site: s, action });
    if (out.length >= MAX_DOMAIN_RULES) break;
  }
  return out;
}

/** Replaces (or removes with action null) the rule for domain+site. */
export function setDomainRule(rules: readonly DomainRule[], domain: string, site: string | null, action: DomainRule['action'] | null): DomainRule[] {
  const rest = rules.filter((r) => !(r.domain === domain && r.site === site));
  return action ? [...rest, { domain, site, action }] : rest;
}

/**
 * DNR rules for the domain rules. "Only this website" uses `topDomains` (top-level site, the
 * exact meaning) when the browser reports that condition key (Chrome 145+, M14 automatic use),
 * otherwise `initiatorDomains` as fallback.
 */
export function buildDomainRules(rules: readonly DomainRule[], conditionKeys: ReadonlySet<string>): DnrRule[] {
  const siteKey = conditionKeys.has('topDomains') ? 'topDomains' : 'initiatorDomains';
  return rules.map((r, i) => ({
    id: RULE_RANGES.domainRules.start + i,
    priority: PRIORITY_DOMAIN_RULE,
    action: { type: r.action },
    condition: {
      requestDomains: [r.domain],
      ...(r.site ? { [siteKey]: [r.site] } : {}),
      // also cover sub-documents of the blocked domain; never the top-level page itself
      excludedResourceTypes: ['main_frame'],
    },
  }));
}

/** Rough third-party check without a public-suffix list (good enough for the overview UI). */
export function isThirdParty(host: string, site: string): boolean {
  if (host === site || host.endsWith(`.${site}`) || site.endsWith(`.${host}`)) return false;
  const base = (h: string) => h.split('.').slice(-2).join('.');
  return base(host) !== base(site);
}

/** Minimal view of a matched DNR rule for the tracker overview (S1). */
export type RuleShape = Pick<DnrRule['condition'], 'requestDomains' | 'urlFilter'> & { action: string };

const covers = (domain: string, host: string) => host === domain || host.endsWith(`.${domain}`);

/** Maps matched rules back to the page hosts they blocked. */
export function attributeBlocked(shapes: RuleShape[], hosts: readonly string[]): { blocked: Set<string>; unattributed: number } {
  const blocked = new Set<string>();
  let unattributed = 0;
  for (const s of shapes) {
    if (s.action.startsWith('allow')) continue;
    let hit = false;
    for (const d of s.requestDomains ?? []) {
      for (const h of hosts) if (covers(d, h)) {
        blocked.add(h);
        hit = true;
      }
    }
    const m = s.urlFilter ? /^\|\|([a-z0-9.-]+)/i.exec(s.urlFilter) : null;
    if (m) {
      for (const h of hosts) if (covers(m[1]!.toLowerCase(), h)) {
        blocked.add(h);
        hit = true;
      }
    }
    if (!hit) unattributed++;
  }
  return { blocked, unattributed };
}

