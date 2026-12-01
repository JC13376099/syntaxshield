// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultSettings, sanitizeSettings } from '../../src/shared/settings';
import { analyzeList, checkListUrl, needsRefresh, nextRefresh, REFRESH_INTERVAL_MS } from '../../src/shared/subscriptions';

const LIST = fs.readFileSync('tests/pages/test-list.txt', 'utf8');

describe('subscription URL policy (M16)', () => {
  it('accepts https only and returns the exact origin for the permission request', () => {
    expect(checkListUrl('https://lists.example.org/a/list.txt#frag')).toEqual({
      ok: true, url: 'https://lists.example.org/a/list.txt', origin: 'https://lists.example.org/*',
    });
    expect(checkListUrl('http://lists.example.org/list.txt')).toEqual({ ok: false, reason: 'https' });
    expect(checkListUrl('ftp://x/y')).toEqual({ ok: false, reason: 'https' });
    expect(checkListUrl('not a url')).toEqual({ ok: false, reason: 'invalid' });
    expect(checkListUrl('https://user:pw@x.org/l.txt')).toEqual({ ok: false, reason: 'credentials' });
  });

  it('allows http only for *.test hosts and only when the E2E flag is set', () => {
    expect(checkListUrl('http://news.test/l.txt', true).ok).toBe(true);
    expect(checkListUrl('http://news.test/l.txt', false).ok).toBe(false);
    expect(checkListUrl('http://example.org/l.txt', true).ok).toBe(false);
  });
});

describe('list analysis', () => {
  it('accepts valid rules and reports invalid ones and foreign scriptlets', () => {
    const { lines, report } = analyzeList(LIST, 'chromium', true);
    expect(lines).toEqual(['||sub-blocked.test^', 'news.test##.sponsored-box', 'news.test##+js(set, canRunAds, true)']);
    expect(report).toMatchObject({ title: 'E2E Abo-Liste', totalFilters: 7, accepted: 3, network: 1, cosmetic: 1, scriptlets: 1, dropped: 4 });
    expect(report.rejectedScriptlets.map((s) => s.split(' – ')[0])).toEqual([
      'news.test##+js(acs, eval)',
      'news.test#%#alert(1)',
      'news.test##+js(set, x)',
    ]);
    expect(report.droppedByReason).toMatchObject({ 'scriptlet not in catalog': 1, 'unsupported option $<option>': 1 });
  });

  it('rejects catalog scriptlets too when the build flag disables them (decision D2 option b)', () => {
    const { lines, report } = analyzeList(LIST, 'chromium', false);
    expect(lines).not.toContain('news.test##+js(set, canRunAds, true)');
    expect(report.rejectedScriptlets.some((s) => s.includes('disabled in this build'))).toBe(true);
  });
});

describe('refresh policy: at most once per day', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  it('fetches never-fetched lists and lists older than 24 h only', () => {
    expect(needsRefresh(undefined, now)).toBe(true);
    const base = { url: 'u', lines: [], report: null, error: null };
    expect(needsRefresh({ ...base, fetchedAt: new Date(now - 3_600_000).toISOString() }, now)).toBe(false);
    expect(needsRefresh({ ...base, fetchedAt: new Date(now - REFRESH_INTERVAL_MS).toISOString() }, now)).toBe(true);
    expect(nextRefresh({ ...base, fetchedAt: new Date(now).toISOString() })).toBe(now + REFRESH_INTERVAL_MS);
  });
});

describe('subscriptions in settings', () => {
  it('sanitizes subscription entries (https, dedupe, max 20)', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ url: `https://l${i}.org/list.txt` }));
    const s = sanitizeSettings(
      { subscriptions: [{ url: 'https://a.org/l.txt', enabled: false }, { url: 'https://a.org/l.txt' }, { url: 'http://evil.org/x' }, 42, ...many] },
      [],
      defaultSettings([]),
    );
    expect(s.subscriptions[0]).toEqual({ url: 'https://a.org/l.txt', enabled: false });
    expect(s.subscriptions.some((x) => x.url.startsWith('http:'))).toBe(false);
    expect(s.subscriptions).toHaveLength(20);
  });
});
