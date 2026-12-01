// SPDX-License-Identifier: GPL-3.0-or-later
// Tracker overview per page (S1) as the entry point for domain rules (M18).
//
// Which domains a page contacted: Resource Timing + DOM references, read from the tab via
// scripting (activeTab after the user opened the popup). Which of them were blocked:
// getMatchedRules (Chromium/Safari; quota-exempt in a user gesture) mapped back to domains via
// the matched rules' requestDomains / "||host" patterns. Resource Timing cannot tell blocked from
// loaded cross-origin requests (both report status 0 – verified in E2E), so it is not used for that.
// Firefox has no getMatchedRules: domains are listed without a blocked status.

import { ext, hasFunction } from '../platform/browser';
import { attributeBlocked, isThirdParty, type DomainRule, type RuleShape } from '../shared/domain-rules';
import type { DnrRule } from '../shared/filters/dnr';
import { siteKey } from '../shared/settings';
import { loadSettings } from './state';

export interface OverviewDomain {
  host: string;
  blocked: boolean | null;
  rule: { scope: 'site' | 'all'; action: DomainRule['action'] } | null;
}

export interface Overview {
  site: string | null;
  available: boolean;
  blockedStatusAvailable: boolean;
  domains: OverviewDomain[];
  /** Blocked requests whose domain could not be attributed (path-only patterns). */
  unattributed: number;
}

const rulesetCache = new Map<string, Promise<Map<number, RuleShape>>>();

function loadRuleset(id: string): Promise<Map<number, RuleShape>> {
  let p = rulesetCache.get(id);
  if (!p) {
    p = fetch(ext.runtime.getURL(`rulesets/${id}.json`))
      .then((r) => r.json() as Promise<DnrRule[]>)
      .then((rules) => new Map(rules.map((r) => [r.id, { requestDomains: r.condition.requestDomains, urlFilter: r.condition.urlFilter, action: r.action.type }])))
      .catch(() => new Map());
    rulesetCache.set(id, p);
  }
  return p;
}

/** Collects request hosts in the page (self-contained: runs in the tab). */
function collectHosts(): string[] {
  const hosts = new Set<string>();
  const add = (u: string | null) => {
    if (!u) return;
    try {
      const h = new URL(u, location.href).hostname;
      if (h) hosts.add(h);
    } catch {
      /* ignore */
    }
  };
  for (const e of performance.getEntriesByType('resource')) add(e.name);
  for (const el of document.querySelectorAll('script[src],img[src],iframe[src],source[src],video[src],audio[src],embed[src],link[rel~="stylesheet"][href]')) {
    add(el.getAttribute('src') ?? el.getAttribute('href'));
  }
  return [...hosts];
}

export async function trackerOverview(tabId: number, url: string): Promise<Overview> {
  let site: string | null = null;
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') site = siteKey(u.hostname) ?? null;
  } catch {
    /* unsupported page */
  }
  const empty: Overview = { site, available: false, blockedStatusAvailable: false, domains: [], unattributed: 0 };
  if (!site) return empty;

  let hosts: string[];
  try {
    const [res] = await ext.scripting.executeScript({ target: { tabId }, func: collectHosts });
    hosts = ((res?.result as string[] | undefined) ?? []).filter((h) => isThirdParty(h, site!));
  } catch {
    return empty; // no access to this tab (no activeTab / host permission)
  }

  const dnr = ext.declarativeNetRequest;
  let blocked: Set<string> | null = null;
  let unattributed = 0;
  if (hasFunction(dnr, 'getMatchedRules')) {
    try {
      const { rulesMatchedInfo } = await dnr.getMatchedRules({ tabId });
      const dynamic = new Map((await dnr.getDynamicRules()).map((r) => [r.id, { requestDomains: r.condition.requestDomains, urlFilter: r.condition.urlFilter, action: r.action.type as string }]));
      const shapes: RuleShape[] = [];
      for (const m of rulesMatchedInfo) {
        const shape = m.rule.rulesetId === '_dynamic' ? dynamic.get(m.rule.ruleId) : (await loadRuleset(m.rule.rulesetId)).get(m.rule.ruleId);
        if (shape) shapes.push(shape);
      }
      const r = attributeBlocked(shapes, hosts);
      blocked = r.blocked;
      unattributed = r.unattributed;
    } catch {
      blocked = null; // quota or permission – show domains without status
    }
  }

  const settings = await loadSettings();
  const domains = hosts.sort().map((host): OverviewDomain => {
    const siteRule = settings.domainRules.find((r) => r.domain === host && r.site === site);
    const globalRule = settings.domainRules.find((r) => r.domain === host && r.site === null);
    const rule = siteRule ? { scope: 'site' as const, action: siteRule.action } : globalRule ? { scope: 'all' as const, action: globalRule.action } : null;
    return { host, blocked: blocked ? blocked.has(host) : null, rule };
  });
  return { site, available: true, blockedStatusAvailable: blocked !== null, domains, unattributed };
}
