// SPDX-License-Identifier: GPL-3.0-or-later
// Source fetchers for the platform watcher (M15). Pure parsing functions + an injectable fetch.

export type Browser = 'chrome' | 'edge' | 'opera' | 'firefox' | 'safari' | 'w3c' | 'lists';
export type SourceType = 'rss' | 'atom' | 'github-issues' | 'github-commits' | 'github-releases' | 'chromestatus' | 'html';

export interface Source {
  id: string;
  group: string;
  browser: Browser;
  type: SourceType;
  url: string;
  enabled: boolean;
  policy: boolean;
  policyRows?: string;
}

export interface Item {
  id: string;
  title: string;
  url: string;
  summary: string;
  published?: string;
}

export type FetchFn = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export const USER_AGENT = 'SyntaxShield-platform-watcher/1.0 (at most one request per source per day)';

// ---------------------------------------------------------------------------------------------
// Text helpers

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}

export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const clip = (s: string, n = 500) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function tag(block: string, name: string): string | undefined {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  return m ? decodeEntities(m[1]!).trim() : undefined;
}

// ---------------------------------------------------------------------------------------------
// Parsers

export function parseFeed(xml: string): Item[] {
  const items: Item[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  for (const b of blocks) {
    const title = stripHtml(tag(b, 'title') ?? '');
    const atomLink = /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(b) ?? /<link[^>]*href=["']([^"']+)["']/i.exec(b);
    const url = (tag(b, 'link') || atomLink?.[1] || '').trim();
    const id = tag(b, 'guid') ?? tag(b, 'id') ?? url ?? title;
    const summary = stripHtml(tag(b, 'description') ?? tag(b, 'summary') ?? tag(b, 'content') ?? '');
    const published = tag(b, 'pubDate') ?? tag(b, 'updated') ?? tag(b, 'published');
    if (!title && !url) continue;
    items.push({ id, title, url, summary: clip(summary), ...(published ? { published } : {}) });
  }
  return items;
}

interface GhIssue { id: number; number: number; title: string; html_url: string; body?: string | null; updated_at: string; pull_request?: unknown }
interface GhCommit { sha: string; html_url: string; commit: { message: string; author?: { date?: string } } }
interface GhRelease { id: number; name?: string; tag_name: string; html_url: string; body?: string | null; published_at?: string }

export function parseGithub(type: SourceType, json: string): Item[] {
  const data = JSON.parse(json) as unknown[];
  if (!Array.isArray(data)) throw new Error('unexpected GitHub API response');
  switch (type) {
    case 'github-issues':
      return (data as GhIssue[]).map((i) => ({
        // updated issues reappear when their content changes (id includes updated_at)
        id: `${i.number}@${i.updated_at}`,
        title: `#${i.number} ${i.title}`,
        url: i.html_url,
        summary: clip(i.body ?? ''),
        published: i.updated_at,
      }));
    case 'github-commits':
      return (data as GhCommit[]).map((c) => ({
        id: c.sha,
        title: c.commit.message.split('\n')[0] ?? c.sha,
        url: c.html_url,
        summary: clip(c.commit.message),
        ...(c.commit.author?.date ? { published: c.commit.author.date } : {}),
      }));
    case 'github-releases':
      return (data as GhRelease[]).map((r) => ({
        id: String(r.id),
        title: r.name || r.tag_name,
        url: r.html_url,
        summary: clip(r.body ?? ''),
        ...(r.published_at ? { published: r.published_at } : {}),
      }));
    default:
      throw new Error(`not a GitHub type: ${type}`);
  }
}

export function parseChromestatus(text: string): Item[] {
  const json = JSON.parse(text.replace(/^\)\]\}'\s*/, '')) as { features?: { id: number; name: string; summary?: string; updated?: { when?: string } }[] };
  return (json.features ?? []).map((f) => ({
    id: `${f.id}@${f.updated?.when ?? ''}`,
    title: f.name,
    url: `https://chromestatus.com/feature/${f.id}`,
    summary: clip(f.summary ?? ''),
    ...(f.updated?.when ? { published: f.updated.when } : {}),
  }));
}

// ---------------------------------------------------------------------------------------------
// robots.txt (User-agent: * rules only; conservative prefix/wildcard matching)

export function robotsAllows(robotsTxt: string, url: string): boolean {
  const path = (() => {
    const u = new URL(url);
    return u.pathname + u.search;
  })();
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
  let current: { agents: string[]; disallow: string[]; allow: string[] } | null = null;
  let lastWasAgent = false;
  for (const raw of robotsTxt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) groups.push((current = { agents: [], disallow: [], allow: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'disallow' && value) current.disallow.push(value);
    if (key === 'allow' && value) current.allow.push(value);
  }
  const rules = groups.filter((g) => g.agents.includes('*'));
  const toRe = (p: string) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  let best: { len: number; allow: boolean } | null = null;
  for (const g of rules) {
    for (const [list, allow] of [[g.disallow, false], [g.allow, true]] as const) {
      for (const p of list) {
        if (toRe(p).test(path) && (!best || p.length > best.len || (p.length === best.len && allow))) best = { len: p.length, allow };
      }
    }
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------------------------------------

export interface FetchResult {
  items: Item[];
  /** For html sources: normalized page text. */
  text?: string;
}

const robotsCache = new Map<string, Promise<string>>();

export async function fetchSource(source: Source, fetchFn: FetchFn): Promise<FetchResult> {
  const isApi = source.type.startsWith('github') || source.type === 'chromestatus';
  if (!isApi) {
    const origin = new URL(source.url).origin;
    let robots = robotsCache.get(origin);
    if (!robots) {
      robots = fetchFn(`${origin}/robots.txt`, { headers: { 'User-Agent': USER_AGENT } })
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => '');
      robotsCache.set(origin, robots);
    }
    if (!robotsAllows(await robots, source.url)) throw new Error('disallowed by robots.txt');
  }
  // Fixed language: some docs sites negotiate the locale per request, which looked like a change.
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' };
  if (source.type.startsWith('github')) {
    headers.Accept = 'application/vnd.github+json';
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetchFn(source.url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.text();
  switch (source.type) {
    case 'rss':
    case 'atom':
      return { items: parseFeed(body) };
    case 'github-issues':
    case 'github-commits':
    case 'github-releases':
      return { items: parseGithub(source.type, body) };
    case 'chromestatus':
      return { items: parseChromestatus(body) };
    case 'html':
      return { items: [], text: stripHtml(body) };
  }
}

export function resetRobotsCache(): void {
  robotsCache.clear();
}
