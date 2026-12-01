// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { classify, matchKeywords } from '../../tools/watcher/classify';
import { fixtureFetch } from '../../tools/watcher/cli';
import { parseChromestatus, parseFeed, parseGithub, resetRobotsCache, robotsAllows, stripHtml, type Source } from '../../tools/watcher/fetchers';
import { MemorySink } from '../../tools/watcher/issues';
import { createLlmClassifier } from '../../tools/watcher/llm';
import { emptyState, isoWeek, loadConfig, runWatcher, textDiff, type WatcherState } from '../../tools/watcher/watcher';

const FIX = 'tests/fixtures/watcher';
const config = loadConfig(fs.readFileSync('tools/watcher/sources.yaml', 'utf8'));
const urlToId = new Map(config.sources.map((s) => [s.url, s.id]));
const MONDAY = new Date('2026-12-07T06:00:00Z');
const day = (n: number) => new Date(MONDAY.getTime() + n * 86_400_000);
const src = (over: Partial<Source> = {}): Source => ({ id: 's', group: 'chrome', browser: 'chrome', type: 'rss', url: 'https://x.test/feed', enabled: true, policy: false, ...over });

async function run(phase: string, n: number, state: WatcherState, sink: MemorySink, weekly = false) {
  return runWatcher({ config, state, now: day(n), fetchFn: fixtureFetch(path.join(FIX, phase), urlToId), sink, weekly });
}

beforeEach(() => resetRobotsCache());

describe('watcher config (sources.yaml)', () => {
  it('loads all browser groups, https only, unique ids', () => {
    const groups = new Set(config.sources.map((s) => s.group));
    expect([...groups].sort()).toEqual(['chrome', 'edge', 'firefox', 'lists', 'opera', 'safari', 'stores', 'w3c']);
    expect(config.sources.filter((s) => s.policy).map((s) => s.browser).sort()).toEqual(['chrome', 'edge', 'firefox', 'opera', 'safari']);
    expect(config.settings.keywords).toContain('declarativeNetRequest');
    expect(() => loadConfig('settings: {}\nsources:\n  chrome:\n    - {id: a, type: rss, url: "http://x"}')).toThrow('https');
  });
});

describe('parsers', () => {
  it('parses RSS with CDATA and entities, and Atom', () => {
    const rss = parseFeed(fs.readFileSync(`${FIX}/v2/chrome-developers-blog.xml`, 'utf8'));
    expect(rss[0]).toMatchObject({ id: 'dnr-deprecation', url: 'https://developer.chrome.com/blog/dnr-deprecation' });
    expect(rss[0]!.summary).toBe('The extension platform will no longer support & remove the old matching mode.');
    const atom = parseFeed(fs.readFileSync(`${FIX}/v2/chrome-releases-blog.xml`, 'utf8'));
    expect(atom[0]).toMatchObject({ id: 'tag:release-2', url: 'https://chromereleases.googleblog.com/2' });
  });

  it('parses GitHub issues/commits/releases and chromestatus', () => {
    const issues = parseGithub('github-issues', fs.readFileSync(`${FIX}/v2/w3c-webextensions-issues.json`, 'utf8'));
    expect(issues[0]).toMatchObject({ id: '11@2026-12-08T00:00:00Z', title: '#11 Proposal: userScripts world configuration' });
    expect(parseGithub('github-commits', JSON.stringify([{ sha: 'abc', html_url: 'u', commit: { message: 'Fix x\n\nbody' } }]))[0]!.title).toBe('Fix x');
    expect(parseGithub('github-releases', JSON.stringify([{ id: 1, tag_name: '1.2.3', html_url: 'u' }]))[0]!.title).toBe('1.2.3');
    const cs = parseChromestatus(fs.readFileSync(`${FIX}/v2/chromestatus-extensions.json`, 'utf8'));
    expect(cs[0]!.url).toBe('https://chromestatus.com/feature/2');
  });

  it('normalizes HTML and diffs text', () => {
    expect(stripHtml('<p>a <b>b</b></p><script>x()</script><p>c</p>')).toBe('a b\nc');
    expect(textDiff('a\nb', 'a\nc')).toEqual({ added: ['c'], removed: ['b'] });
  });

  it('honours robots.txt for User-agent *', () => {
    const robots = 'User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\nAllow: /private/ok\nDisallow: /*?s=';
    expect(robotsAllows(robots, 'https://x.test/docs')).toBe(true);
    expect(robotsAllows(robots, 'https://x.test/private/a')).toBe(false);
    expect(robotsAllows(robots, 'https://x.test/private/ok')).toBe(true);
    expect(robotsAllows(robots, 'https://x.test/search?s=1')).toBe(false);
    expect(robotsAllows('', 'https://x.test/a')).toBe(true);
  });
});

describe('classification', () => {
  it('filters by keywords (whole-word for DNR)', () => {
    expect(matchKeywords('New DNR API', ['DNR'])).toEqual(['DNR']);
    expect(matchKeywords('SIDNRX', ['DNR'])).toEqual([]);
    expect(matchKeywords('userScripts API', ['userScripts', 'scripting'])).toEqual(['userScripts']);
  });

  it('rates breaking/deprecation high, new features medium, rest low; ignores unrelated items', () => {
    const k = config.settings.keywords;
    expect(classify({ id: '1', title: 'Deprecating the old extension API', url: '', summary: '' }, src(), k)!.relevance).toBe('hoch');
    expect(classify({ id: '2', title: 'New declarativeNetRequest condition', url: '', summary: '' }, src(), k)!.relevance).toBe('mittel');
    expect(classify({ id: '3', title: 'Meeting notes on permissions', url: '', summary: '' }, src(), k)!.relevance).toBe('niedrig');
    expect(classify({ id: '4', title: 'Stable channel update', url: '', summary: 'security' }, src(), k)).toBeNull();
    const p = classify({ id: '5', title: 'x', url: '', summary: 'diff' }, src({ policy: true, policyRows: 'Spalte Chrome' }), k)!;
    expect(p.relevance).toBe('hoch');
    expect(p.action).toContain('Spalte Chrome');
  });
});

describe('watcher runs with fixtures (M15 acceptance)', () => {
  it('baseline creates nothing; news creates issues with labels; repeat creates no duplicates', async () => {
    const sink = new MemorySink();
    const r1 = await run('v1', 0, emptyState(), sink);
    expect(r1.created).toEqual([]);

    const r2 = await run('v2', 1, r1.state, sink);
    const titles = sink.issues.map((i) => i.title).sort();
    expect(titles).toEqual([
      '[chrome] Deprecating legacy declarativeNetRequest behaviour',
      '[chrome] New RuleCondition key for declarativeNetRequest',
      "[chrome] Richtlinienseite geändert: policy-chrome-web-store",
      "[chrome] Seite geändert: chrome-extensions-whats-new",
    ]);
    const dep = sink.issues.find((i) => i.title.includes('Deprecating'))!;
    expect(dep.labels).toEqual(['browser:chrome', 'relevanz:hoch', 'watcher']);
    expect(dep.body).toContain('https://developer.chrome.com/blog/dnr-deprecation');
    expect(dep.body).toContain('Vorgeschlagene Maßnahme');
    const policy = sink.issues.find((i) => i.title.includes('Richtlinienseite'))!;
    expect(policy.labels).toContain('relevanz:hoch');
    expect(policy.body).toContain('+ New: ad blockers must disclose filter list sources.');
    // low relevance (w3c proposal) is logged for the weekly summary, not an issue
    expect(r2.state.log.some((l) => l.relevance === 'niedrig' && l.issue === null)).toBe(true);

    const before = sink.issues.length;
    const r3 = await run('v2', 2, r2.state, sink);
    expect(r3.created).toEqual([]);
    expect(sink.issues.length).toBe(before);
  });

  it('deduplicates via the issue tracker even when state was lost', async () => {
    const sink = new MemorySink();
    const r1 = await run('v1', 0, emptyState(), sink);
    await run('v2', 1, r1.state, sink);
    const n = sink.issues.length;
    // lost issue map, same seen-state reset for the changed items -> tracker lookup prevents duplicates
    const s = structuredClone(r1.state);
    await run('v2', 1, s, sink);
    expect(sink.issues.length).toBe(n);
  });

  it('fetches each source at most once per day', async () => {
    const sink = new MemorySink();
    const r1 = await run('v1', 0, emptyState(), sink);
    const again = await runWatcher({ config, state: r1.state, now: new Date(day(0).getTime() + 3_600_000), fetchFn: fixtureFetch(`${FIX}/v2`, urlToId), sink });
    expect(again.skipped.filter((s) => s.includes('< 24h')).length).toBeGreaterThan(0);
    expect(again.created).toEqual([]);
  });

  it('unreachable sources produce warnings (no abort) and appear in the weekly summary', async () => {
    const sink = new MemorySink();
    const r1 = await run('v1', 0, emptyState(), sink);
    expect(r1.warnings.some((w) => w.startsWith('edge-dev-blog: HTTP 503'))).toBe(true);
    const r2 = await run('v2', 1, r1.state, sink, true);
    const weekly = sink.issues.find((i) => i.title.startsWith('Watcher: Wochenübersicht'))!;
    expect(weekly.title).toBe(`Watcher: Wochenübersicht ${isoWeek(day(1))}`);
    expect(weekly.body).toContain('### Warnungen (Quellen nicht erreichbar)');
    expect(weekly.body).toContain('edge-dev-blog: HTTP 503');
    expect(weekly.body).toContain('Proposal: userScripts world configuration');
    // only one weekly summary per week
    const r3 = await run('v2', 2, r2.state, sink, true);
    expect(r3.created).toEqual([]);
  });

  it('ignores pages whose lines only change order (regression from live run)', async () => {
    const sink = new MemorySink();
    let body = '<p>a</p><p>b declarativeNetRequest new</p>';
    const fetchFn = async (url: string) => ({ ok: true, status: 200, text: async () => (url.endsWith('/robots.txt') ? '' : body) });
    const one = { ...config, sources: config.sources.filter((s) => s.id === 'chrome-extensions-whats-new') };
    const r1 = await runWatcher({ config: one, state: emptyState(), now: day(0), fetchFn, sink });
    body = '<p>b declarativeNetRequest new</p><p>a</p>';
    const r2 = await runWatcher({ config: one, state: r1.state, now: day(1), fetchFn, sink });
    expect(r2.created).toEqual([]);
  });

  it('robots.txt disallow is reported as a warning', async () => {
    const sink = new MemorySink();
    const fetchFn = async (url: string) =>
      url.endsWith('/robots.txt') ? { ok: true, status: 200, text: async () => 'User-agent: *\nDisallow: /' } : { ok: true, status: 200, text: async () => '' };
    const one = { ...config, sources: config.sources.filter((s) => s.id === 'webkit-blog') };
    const r = await runWatcher({ config: one, state: emptyState(), now: day(0), fetchFn, sink });
    expect(r.warnings).toEqual(['webkit-blog: disallowed by robots.txt']);
  });
});

describe('optional LLM classification', () => {
  it('is off by default and without a key', () => {
    expect(createLlmClassifier({})).toBeNull();
    expect(createLlmClassifier({ WATCHER_LLM: '1' })).toBeNull();
    expect(createLlmClassifier({ ANTHROPIC_API_KEY: 'x' })).toBeNull();
  });
});
