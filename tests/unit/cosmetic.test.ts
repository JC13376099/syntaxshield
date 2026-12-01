// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  buildCosmeticData, buildHideCss, buildScriptletData, hostnameChain, scriptletsFor, selectorsFor,
} from '../../src/shared/filters/cosmetic';
import { parseList } from '../../src/shared/filters/parser';
import type { CosmeticFilter, ScriptletFilter } from '../../src/shared/filters/types';

function data(text: string) {
  const rules = parseList(text).rules;
  return {
    cosmetic: buildCosmeticData(rules.filter((r): r is CosmeticFilter => r.kind === 'cosmetic')),
    scriptlets: buildScriptletData(rules.filter((r): r is ScriptletFilter => r.kind === 'scriptlet')),
  };
}

describe('cosmetic lookup', () => {
  const d = data(
    ['##.generic-ad', '~safe.com##.generic-ad2', 'news.com##.specific', 'news.com,~m.news.com##.not-mobile', 'news.com#@#.generic-ad'].join('\n'),
  );

  it('builds hostname chains', () => {
    expect(hostnameChain('a.b.example.com')).toEqual(['a.b.example.com', 'b.example.com', 'example.com', 'com']);
  });

  it('applies specific selectors to subdomains', () => {
    expect(selectorsFor([d.cosmetic], 'www.news.com', false).sort()).toEqual(['.not-mobile', '.specific']);
    expect(selectorsFor([d.cosmetic], 'm.news.com', false)).toEqual(['.specific']);
  });

  it('includes generic selectors only when requested, honoring exceptions', () => {
    expect(selectorsFor([d.cosmetic], 'other.org', true).sort()).toEqual(['.generic-ad', '.generic-ad2']);
    expect(selectorsFor([d.cosmetic], 'news.com', true)).not.toContain('.generic-ad');
    expect(selectorsFor([d.cosmetic], 'safe.com', true)).toEqual(['.generic-ad']);
  });

  it('builds one CSS rule per selector', () => {
    expect(buildHideCss(['.a', '#b'])).toBe('.a{display:none!important}\n#b{display:none!important}');
  });
});

describe('scriptlet lookup', () => {
  const d = data(
    ['site.com##+js(set, canRunAds, true)', 'site.com,~beta.site.com##+js(aopr, detector)', 'ok.site.com#@#+js(set-constant)', 'none.site.com#@#+js()'].join('\n'),
  );

  it('resolves calls per host with exclusions and exceptions', () => {
    expect(scriptletsFor([d.scriptlets], 'www.site.com')).toEqual([
      ['set-constant', ['canRunAds', 'true']],
      ['abort-on-property-read', ['detector']],
    ]);
    expect(scriptletsFor([d.scriptlets], 'beta.site.com')).toEqual([['set-constant', ['canRunAds', 'true']]]);
    expect(scriptletsFor([d.scriptlets], 'ok.site.com')).toEqual([['abort-on-property-read', ['detector']]]);
    expect(scriptletsFor([d.scriptlets], 'none.site.com')).toEqual([]);
  });
});
