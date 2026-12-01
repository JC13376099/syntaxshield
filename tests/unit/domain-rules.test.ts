// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { attributeBlocked, buildDomainRules, isThirdParty, PRIORITY_DOMAIN_RULE, sanitizeDomainRules, setDomainRule } from '../../src/shared/domain-rules';
import { RULE_RANGES } from '../../src/shared/rule-ids';

describe('domain rules (M18)', () => {
  it('sanitizes input', () => {
    expect(
      sanitizeDomainRules([
        { domain: 'Tracker.Example', site: 'news.test', action: 'block' },
        { domain: 'tracker.example', site: 'news.test', action: 'allow' }, // duplicate scope
        { domain: 'x', site: null, action: 'block' }, // no dot
        { domain: 'cdn.example', site: null, action: 'allow' },
        { domain: 'a.example', site: 'bad host!', action: 'block' },
        { domain: 'b.example', action: 'nuke' },
        'junk',
      ]),
    ).toEqual([
      { domain: 'tracker.example', site: 'news.test', action: 'block' },
      { domain: 'cdn.example', site: null, action: 'allow' },
    ]);
  });

  it('sets and removes one rule per domain and scope', () => {
    let r = setDomainRule([], 't.example', 'a.test', 'block');
    r = setDomainRule(r, 't.example', null, 'allow');
    r = setDomainRule(r, 't.example', 'a.test', 'allow');
    expect(r).toEqual([
      { domain: 't.example', site: null, action: 'allow' },
      { domain: 't.example', site: 'a.test', action: 'allow' },
    ]);
    expect(setDomainRule(r, 't.example', null, null)).toEqual([{ domain: 't.example', site: 'a.test', action: 'allow' }]);
  });

  it('builds DNR rules: site scope via topDomains when reported, else initiatorDomains', () => {
    const rules = [
      { domain: 't.example', site: 'a.test', action: 'block' as const },
      { domain: 'c.example', site: null, action: 'allow' as const },
    ];
    expect(buildDomainRules(rules, new Set(['requestDomains', 'initiatorDomains']))).toEqual([
      { id: RULE_RANGES.domainRules.start, priority: PRIORITY_DOMAIN_RULE, action: { type: 'block' }, condition: { requestDomains: ['t.example'], initiatorDomains: ['a.test'], excludedResourceTypes: ['main_frame'] } },
      { id: RULE_RANGES.domainRules.start + 1, priority: PRIORITY_DOMAIN_RULE, action: { type: 'allow' }, condition: { requestDomains: ['c.example'], excludedResourceTypes: ['main_frame'] } },
    ]);
    expect(buildDomainRules(rules, new Set(['topDomains']))[0]!.condition).toMatchObject({ topDomains: ['a.test'] });
  });

  it('detects third parties without a public suffix list (approximation)', () => {
    expect(isThirdParty('cdn.news.test', 'news.test')).toBe(false);
    expect(isThirdParty('static.example.com', 'www.example.com')).toBe(false);
    expect(isThirdParty('tracker.example', 'news.test')).toBe(true);
  });
});

describe('tracker overview attribution (S1)', () => {
  const hosts = ['pagead2.googlesyndication.com', 'www.google-analytics.com', 'cdn.example'];
  it('maps matched rules to page hosts via requestDomains and ||host patterns; ignores allow rules', () => {
    const r = attributeBlocked(
      [
        { action: 'block', requestDomains: ['googlesyndication.com', 'unrelated.org'] },
        { action: 'block', urlFilter: '||google-analytics.com^' },
        { action: 'block', urlFilter: '/ads/banner' },
        { action: 'allow', requestDomains: ['cdn.example'] },
      ],
      hosts,
    );
    expect([...r.blocked].sort()).toEqual(['pagead2.googlesyndication.com', 'www.google-analytics.com']);
    expect(r.unattributed).toBe(1);
  });
});
