// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { evalPreprocessor, parseFilter, parseList, splitScriptletArgs } from '../../src/shared/filters/parser';
import type { CosmeticFilter, NetworkFilter, ScriptletFilter, UnsupportedFilter } from '../../src/shared/filters/types';

const net = (s: string) => parseFilter(s) as NetworkFilter;
const unsup = (s: string) => parseFilter(s) as UnsupportedFilter;

describe('parser: comments and headers', () => {
  it('ignores comments, headers, empty lines', () => {
    expect(parseFilter('')).toBeNull();
    expect(parseFilter('! comment')).toBeNull();
    expect(parseFilter('[Adblock Plus 2.0]')).toBeNull();
    expect(parseFilter('# hosts comment')).toBeNull();
  });
});

describe('parser: network filters', () => {
  it('parses ||host^ as hostname pattern', () => {
    const f = net('||ads.example.com^');
    expect(f.kind).toBe('network');
    expect(f.pattern).toEqual({ type: 'hostname', value: 'ads.example.com' });
    expect(f.exception).toBe(false);
  });

  it('parses exceptions (@@)', () => {
    const f = net('@@||example.com/ads.js$script');
    expect(f.exception).toBe(true);
    expect(f.pattern).toEqual({ type: 'urlFilter', value: '||example.com/ads.js' });
    expect(f.resourceTypes).toEqual(['script']);
  });

  it('parses $domain with includes and excludes', () => {
    const f = net('/banner/$domain=a.com|~b.a.com|c.org');
    expect(f.initiatorDomains).toEqual(['a.com', 'c.org']);
    expect(f.excludedInitiatorDomains).toEqual(['b.a.com']);
  });

  it('drops entity domains but keeps the rest', () => {
    expect(net('/x/$domain=google.*|a.com').initiatorDomains).toEqual(['a.com']);
    expect(unsup('/x/$domain=google.*').kind).toBe('unsupported');
  });

  it('parses $third-party / $1p', () => {
    expect(net('||t.com^$third-party').thirdParty).toBe(true);
    expect(net('||t.com^$3p').thirdParty).toBe(true);
    expect(net('||t.com^$~third-party').thirdParty).toBe(false);
    expect(net('||t.com^$1p').thirdParty).toBe(false);
  });

  it('parses $important', () => {
    expect(net('||t.com^$important').important).toBe(true);
  });

  it('parses resource types and negated types', () => {
    expect(net('||t.com^$image,script').resourceTypes).toEqual(['image', 'script']);
    expect(net('||t.com^$~image').excludedResourceTypes).toEqual(['image']);
    expect(net('||t.com^$subdocument,xhr').resourceTypes).toEqual(['sub_frame', 'xmlhttprequest']);
  });

  it('parses $document exception as allowAllRequests marker', () => {
    expect(net('@@||example.com^$document').document).toBe(true);
  });

  it('parses $removeparam with plain names only', () => {
    expect(net('$removeparam=utm_source').removeParams).toEqual(['utm_source']);
    expect(unsup('$removeparam=/^utm_/').kind).toBe('unsupported');
    expect(unsup('@@||a.com^$removeparam=x').reason).toContain('exception');
  });

  it('parses regex filters and rejects lookarounds and backreferences', () => {
    expect(net('/ads[0-9]+\\.js/$script').pattern).toEqual({ type: 'regex', value: 'ads[0-9]+\\.js' });
    expect(unsup('/foo(?=bar)/').reason).toContain('lookaround');
    expect(unsup('/(a)\\1/').reason).toContain('backreference');
  });

  it('keeps case only with $match-case', () => {
    expect(net('/AdBanner.js').pattern).toEqual({ type: 'urlFilter', value: '/adbanner.js' });
    expect(net('/AdBanner.js$match-case').pattern).toEqual({ type: 'urlFilter', value: '/AdBanner.js' });
  });

  it('parses hosts-file and bare hostname lines as full blocks', () => {
    const a = net('0.0.0.0 evil.example');
    expect(a.pattern).toEqual({ type: 'hostname', value: 'evil.example' });
    expect(a.resourceTypes).toContain('main_frame');
    expect(net('malware.example.net').pattern).toEqual({ type: 'hostname', value: 'malware.example.net' });
  });

  it('rejects unsupported options with a reason', () => {
    expect(unsup('||a.com^$popup').reason).toContain('popup');
    expect(unsup('||a.com^$redirect=noop.js').reason).toContain('redirect');
    expect(unsup('||a.com^$foo').reason).toContain('unknown option');
  });

  it('rejects filters that would match everything', () => {
    expect(unsup('*$script').reason).toContain('every request');
  });

  it('rejects non-ASCII patterns', () => {
    expect(unsup('wërbung.js').reason).toContain('non-ASCII');
  });
});

describe('parser: cosmetic filters', () => {
  it('parses generic and specific hiding', () => {
    expect(parseFilter('##.ad-banner')).toMatchObject({ kind: 'cosmetic', selector: '.ad-banner', domains: [], exception: false });
    const s = parseFilter('example.com,~sub.example.com##div[id^="ad"]') as CosmeticFilter;
    expect(s.domains).toEqual(['example.com']);
    expect(s.excludedDomains).toEqual(['sub.example.com']);
  });

  it('parses cosmetic exceptions', () => {
    expect((parseFilter('example.com#@#.ad') as CosmeticFilter).exception).toBe(true);
  });

  it('rejects CSS injection and procedural operators', () => {
    expect(unsup('example.com##div{background:red}').reason).toContain('braces');
    expect(unsup('example.com##div:has-text(Ad)').reason).toContain('procedural');
    expect(unsup('example.com#?#div:-abp-has(.ad)').kind).toBe('unsupported');
    expect(unsup('example.com#$#abort-on-property-read x').kind).toBe('unsupported');
    expect(unsup('example.com#%#window.x=1').reason).toContain('not allowed');
    expect(unsup('example.com##^script:has-text(x)').kind).toBe('unsupported');
  });

  it('accepts :has() (standard CSS)', () => {
    expect((parseFilter('example.com##div:has(> .ad)') as CosmeticFilter).selector).toBe('div:has(> .ad)');
  });
});

describe('parser: scriptlets', () => {
  it('parses catalog scriptlets and aliases', () => {
    expect(parseFilter('example.com##+js(set, canRunAds, true)')).toMatchObject({
      kind: 'scriptlet', name: 'set-constant', args: ['canRunAds', 'true'], domains: ['example.com'],
    });
    expect((parseFilter('a.com##+js(aopr, adblockDetector)') as ScriptletFilter).name).toBe('abort-on-property-read');
    expect((parseFilter('a.com##+js(nostif, adblock, 10)') as ScriptletFilter).name).toBe('no-setTimeout-if');
    expect((parseFilter('a.com##+js(no-fetch-if, ads)') as ScriptletFilter).name).toBe('prevent-fetch');
    expect((parseFilter('a.com##+js(json-prune, adPlacements)') as ScriptletFilter).args).toEqual(['adPlacements']);
  });

  it('rejects scriptlets outside the catalog and generic scriptlets', () => {
    expect(unsup('a.com##+js(acs, eval)').reason).toContain('not in catalog');
    expect(unsup('##+js(set, x, 1)').reason).toContain('generic');
    expect(unsup('a.com##+js(trusted-replace-xhr-response, a, b)').reason).toContain('not in catalog');
  });

  it('parses scriptlet exceptions including "all"', () => {
    expect(parseFilter('a.com#@#+js()')).toMatchObject({ exception: true, name: '' });
  });

  it('splits arguments with escapes and quotes', () => {
    expect(splitScriptletArgs('set, a.b, "x, y"')).toEqual(['set', 'a.b', 'x, y']);
    expect(splitScriptletArgs('json-prune, a\\,b')).toEqual(['json-prune', 'a,b']);
  });
});

describe('parser: lists', () => {
  it('applies $badfilter', () => {
    const list = parseList('||a.com^$script\n||a.com^$script,badfilter\n||b.com^');
    expect(list.rules).toHaveLength(1);
    expect((list.rules[0] as NetworkFilter).pattern).toEqual({ type: 'hostname', value: 'b.com' });
  });

  it('evaluates !#if preprocessor per environment', () => {
    const text = '!#if env_firefox\n||ff.com^\n!#else\n||other.com^\n!#endif\n!#if !env_safari\n||notsafari.com^\n!#endif';
    const hosts = (env: 'chromium' | 'firefox' | 'safari') =>
      parseList(text, env).rules.map((r) => ((r as NetworkFilter).pattern as { value: string }).value);
    expect(hosts('firefox')).toEqual(['ff.com', 'notsafari.com']);
    expect(hosts('chromium')).toEqual(['other.com', 'notsafari.com']);
    expect(hosts('safari')).toEqual(['other.com']);
    expect(evalPreprocessor('env_chromium || env_firefox', 'firefox')).toBe(true);
    expect(evalPreprocessor('cap_html_filtering', 'chromium')).toBe(false);
  });
});
