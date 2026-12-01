// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { PRIORITY, isUnsafeRule, toDnrRules } from '../../src/shared/filters/dnr';
import { parseFilter } from '../../src/shared/filters/parser';
import type { NetworkFilter } from '../../src/shared/filters/types';
import limits from '../../tools/compiler/limits.json';

const parse = (...lines: string[]) => lines.map((l) => parseFilter(l) as NetworkFilter);
const chromium = { conditionKeys: new Set(limits.chromium.conditionKeys), maxRegexRules: 1000 };
const safari = {
  conditionKeys: new Set(limits.safari.conditionKeys),
  maxRegexRules: 1000,
  keyAliases: { initiatorDomains: 'domains', excludedInitiatorDomains: 'excludedDomains' },
};

describe('DNR conversion', () => {
  it('maps block/allow/important priorities', () => {
    const { rules } = toDnrRules(parse('/ads/', '@@/ads/good', '/ads/x$important', '@@/ads/x$important'), chromium);
    expect(rules.map((r) => [r.action.type, r.priority])).toEqual([
      ['block', PRIORITY.block],
      ['allow', PRIORITY.allow],
      ['block', PRIORITY.importantBlock],
      ['allow', PRIORITY.importantAllow],
    ]);
  });

  it('merges plain hostname filters into requestDomains', () => {
    const { rules } = toDnrRules(parse('||a.com^', '||b.com^', '||c.com^$third-party'), chromium);
    expect(rules).toHaveLength(2);
    expect(rules[0]!.condition.requestDomains).toEqual(['a.com', 'b.com']);
    expect(rules[1]!.condition).toMatchObject({ requestDomains: ['c.com'], domainType: 'thirdParty' });
  });

  it('expands hostnames for Safari and renames initiator keys', () => {
    const { rules } = toDnrRules(parse('||a.com^$domain=x.com', '||b.com^'), safari);
    expect(rules.map((r) => r.condition)).toEqual([
      { domains: ['x.com'], urlFilter: '||a.com^' },
      { urlFilter: '||b.com^' },
    ]);
  });

  it('maps $domain, $third-party and types', () => {
    const { rules } = toDnrRules(parse('/track.js$script,third-party,domain=a.com|~b.a.com'), chromium);
    expect(rules[0]!.condition).toEqual({
      urlFilter: '/track.js',
      resourceTypes: ['script'],
      domainType: 'thirdParty',
      initiatorDomains: ['a.com'],
      excludedInitiatorDomains: ['b.a.com'],
    });
  });

  it('maps $document exceptions to allowAllRequests on frames', () => {
    const { rules } = toDnrRules(parse('@@||example.com^$document'), chromium);
    expect(rules[0]!.action.type).toBe('allowAllRequests');
    expect(rules[0]!.condition.resourceTypes).toEqual(['main_frame', 'sub_frame']);
  });

  it('groups $removeparam into a queryTransform redirect (unsafe rule)', () => {
    const { rules } = toDnrRules(parse('$removeparam=utm_source', '$removeparam=fbclid'), chromium);
    // Regression: a single grouped regex exceeded Chrome's 2 KB compiled-regex limit and was skipped.
    expect(rules.map((r) => r.condition.urlFilter)).toEqual(['?fbclid=', '&fbclid=', '?utm_source=', '&utm_source=']);
    expect(rules.every((r) => r.action.redirect?.transform?.queryTransform?.removeParams?.join() === 'fbclid,utm_source')).toBe(true);
    expect(rules.every((r) => r.condition.regexFilter === undefined)).toBe(true);
    expect(isUnsafeRule(rules[0]!)).toBe(true);
  });

  it('enforces the regex limit', () => {
    const { rules, dropped, regexCount } = toDnrRules(parse('/a+/', '/b+/', '/c+/'), { ...chromium, maxRegexRules: 2 });
    expect(rules).toHaveLength(2);
    expect(regexCount).toBe(2);
    expect(dropped[0]!.reason).toContain('regex rule limit');
  });

  it('drops conditions the target does not support', () => {
    const { rules, dropped } = toDnrRules(parse('||a.com^$method=post'), safari);
    expect(rules).toHaveLength(0);
    expect(dropped[0]!.reason).toContain('requestMethods');
  });

  it('assigns sequential ids from startId with priority offset', () => {
    const { rules } = toDnrRules(parse('/a/', '/b/'), { ...chromium, startId: 500, priorityOffset: 10 });
    expect(rules.map((r) => [r.id, r.priority])).toEqual([[500, 11], [501, 11]]);
  });

  it('is deterministic', () => {
    const input = parse('||z.com^', '||a.com^', '/x/', '$removeparam=b', '$removeparam=a');
    expect(JSON.stringify(toDnrRules(input, chromium))).toBe(JSON.stringify(toDnrRules([...input], chromium)));
  });
});
