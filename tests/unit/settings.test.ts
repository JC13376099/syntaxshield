// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { defaultSettings, resolveMode, sanitizeSettings, siteKey, withHostMode } from '../../src/shared/settings';
import { buildRegistrations, buildSiteOffRules, compileFilterLines } from '../../src/shared/site-rules';
import { PRIORITY_SITE_OFF, RULE_RANGES } from '../../src/shared/rule-ids';
import limits from '../../tools/compiler/limits.json';

const defaults = defaultSettings(['easylist', 'params']);
const lists = ['easylist', 'params', 'fanboy-annoyance'];

describe('settings storage logic', () => {
  it('sanitizes untrusted input', () => {
    const s = sanitizeSettings(
      { defaultMode: 'off', hostModes: { 'A.Example': 'off', 'x y': 'basic', 'b.example': 'turbo' }, enabledLists: ['easylist', 'evil'], customFilters: 42, quickfixEnabled: 'yes' },
      lists,
      defaults,
    );
    expect(s).toEqual({ ...defaults, hostModes: { 'a.example': 'off' }, enabledLists: ['easylist'] });
  });

  it('falls back to defaults for garbage', () => {
    expect(sanitizeSettings(undefined, lists, defaults)).toEqual(defaults);
    expect(sanitizeSettings('nope', lists, defaults)).toEqual(defaults);
  });

  it('resolves the most specific host mode', () => {
    const s = { ...defaults, hostModes: { 'example.com': 'off' as const, 'shop.example.com': 'complete' as const } };
    expect(resolveMode(s, 'www.example.com')).toBe('off');
    expect(resolveMode(s, 'a.shop.example.com')).toBe('complete');
    expect(resolveMode(s, 'other.org')).toBe('basic');
  });

  it('drops the override when the mode equals the default', () => {
    const s = withHostMode(withHostMode(defaults, 'a.com', 'optimal'), 'a.com', 'basic');
    expect(s.hostModes).toEqual({});
  });

  it('normalizes site keys', () => {
    expect(siteKey('WWW.Example.com')).toBe('example.com');
    expect(siteKey('bücher.de')).toBe('xn--bcher-kva.de');
    expect(siteKey('')).toBeUndefined();
  });
});

describe('site rules (M3/M11)', () => {
  it('creates one allowAllRequests rule for all "off" hosts with carve-outs', () => {
    const s = { ...defaults, hostModes: { 'b.com': 'off' as const, 'a.com': 'off' as const, 'x.a.com': 'optimal' as const } };
    expect(buildSiteOffRules(s)).toEqual([
      {
        id: RULE_RANGES.modes.start,
        priority: PRIORITY_SITE_OFF,
        action: { type: 'allowAllRequests' },
        condition: { requestDomains: ['a.com', 'b.com'], excludedRequestDomains: ['x.a.com'], resourceTypes: ['main_frame', 'sub_frame'] },
      },
    ]);
    expect(buildSiteOffRules(defaults)).toEqual([]);
  });

  it('compiles own filters into the custom ID range with higher priority', () => {
    const r = compileFilterLines(['||ads.example^', 'example.com##.ad', 'bad##div{x}'], 'chromium', {
      conditionKeys: new Set(limits.chromium.conditionKeys),
      maxRegexRules: 10,
      startId: RULE_RANGES.custom.start,
      maxRules: 100,
      priorityOffset: 10,
    });
    expect(r.rules).toEqual([{ id: 1, priority: 11, action: { type: 'block' }, condition: { requestDomains: ['ads.example'] } }]);
    expect(r.cosmetic.specific).toEqual({ 'example.com': ['.ad'] });
    expect(r.issues).toEqual([{ line: 3, text: 'bad##div{x}', reason: 'selector contains braces' }]);
  });

  it('reports capacity overflow instead of failing', () => {
    const lines = Array.from({ length: 5 }, (_, i) => `/ad${i}/`);
    const r = compileFilterLines(lines, 'chromium', { conditionKeys: new Set(limits.chromium.conditionKeys), maxRegexRules: 10, startId: 1, maxRules: 3, priorityOffset: 0 });
    expect(r.rules).toHaveLength(3);
    expect(r.issues.at(-1)!.reason).toContain('capacity');
  });
});

describe('content script registrations', () => {
  const ubo = { id: 'ubo-filters', hosts: ['news.com', 'shop.com', 'basic.com', 'off.com'] };

  it('registers nothing without host access (basic works without permissions)', () => {
    expect(buildRegistrations(defaults, [], [ubo], true)).toEqual([]);
  });

  it('default optimal: scriptlet file only for hosts with scriptlets, minus weaker sites', () => {
    const s = { ...defaults, defaultMode: 'optimal' as const, hostModes: { 'off.com': 'off' as const, 'basic.com': 'basic' as const, 'unrelated.org': 'basic' as const } };
    const regs = buildRegistrations(s, ['<all_urls>'], [ubo], true);
    expect(regs[0]).toMatchObject({ id: 'ss-cosmetic', matches: ['<all_urls>'], excludeMatches: ['*://off.com/*', '*://*.off.com/*'] });
    expect(regs[1]).toMatchObject({
      id: 'ss-scriptlets-ubo-filters',
      world: 'MAIN',
      matches: ['*://basic.com/*', '*://*.basic.com/*', '*://news.com/*', '*://*.news.com/*', '*://off.com/*', '*://*.off.com/*', '*://shop.com/*', '*://*.shop.com/*'],
      excludeMatches: ['*://basic.com/*', '*://*.basic.com/*', '*://off.com/*', '*://*.off.com/*'],
    });
  });

  it('regression: never registers scriptlets for every site (<all_urls>)', () => {
    const s = { ...defaults, defaultMode: 'complete' as const };
    const regs = buildRegistrations(s, ['<all_urls>'], [ubo], true);
    expect(regs.filter((r) => r.world === 'MAIN').every((r) => !r.matches.includes('<all_urls>'))).toBe(true);
  });

  it('default basic: only hosts set to optimal/complete that have scriptlets', () => {
    const s = { ...defaults, hostModes: { 'news.com': 'optimal' as const, 'm.news.com': 'basic' as const, 'other.org': 'optimal' as const } };
    const regs = buildRegistrations(s, ['<all_urls>'], [ubo], true);
    expect(regs[1]).toMatchObject({ matches: ['*://news.com/*', '*://*.news.com/*'], excludeMatches: ['*://m.news.com/*', '*://*.m.news.com/*'] });
  });

  it('omits scriptlets where the MAIN world is unsupported or no host matches', () => {
    const s = { ...defaults, defaultMode: 'optimal' as const };
    expect(buildRegistrations(s, ['<all_urls>'], [ubo], false).map((r) => r.id)).toEqual(['ss-cosmetic']);
    expect(buildRegistrations(defaults, ['<all_urls>'], [ubo], true).map((r) => r.id)).toEqual(['ss-cosmetic']);
  });
});
