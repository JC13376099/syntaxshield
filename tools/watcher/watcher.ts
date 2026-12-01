// SPDX-License-Identifier: GPL-3.0-or-later
// Platform watcher core (M15): fetch -> normalize -> diff against state -> keyword filter ->
// relevance -> issues (no duplicates) -> weekly summary. All I/O is injected (testable).

import crypto from 'node:crypto';
import { parse as parseYaml } from 'yaml';
import { atLeast, classify, type Classification, type Relevance } from './classify';
import { fetchSource, type Browser, type FetchFn, type Item, type Source, type SourceType } from './fetchers';
import type { IssueSink } from './issues';
import type { LlmClassifier } from './llm';

export interface WatcherSettings {
  minIssueRelevance: Relevance;
  keywords: string[];
  maxItemsPerSource: number;
}

export interface WatcherConfig {
  settings: WatcherSettings;
  sources: Source[];
}

export interface LogEntry {
  date: string;
  key: string;
  sourceId: string;
  browser: Browser;
  title: string;
  url: string;
  relevance: Relevance;
  issue: number | null;
}

export interface WatcherState {
  version: 1;
  sources: Record<string, { lastFetch: string; seen: string[]; textHash?: string; text?: string }>;
  issues: Record<string, number>;
  log: LogEntry[];
  failures: { date: string; sourceId: string; error: string }[];
  weekly: Record<string, number>;
}

export const emptyState = (): WatcherState => ({ version: 1, sources: {}, issues: {}, log: [], failures: [], weekly: {} });

const DAY_MS = 86_400_000;
const MIN_INTERVAL_MS = 20 * 3_600_000; // "at most once per source per day" with cron jitter
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

export function loadConfig(yamlText: string): WatcherConfig {
  const raw = parseYaml(yamlText) as {
    settings: Partial<WatcherSettings>;
    sources: Record<string, { id: string; type: SourceType; url: string; enabled?: boolean; policy?: boolean; browser?: Browser; policyRows?: string }[]>;
  };
  const sources: Source[] = [];
  for (const [group, list] of Object.entries(raw.sources)) {
    for (const s of list) {
      const browser = (s.browser ?? group) as Browser;
      sources.push({
        id: s.id,
        group,
        browser,
        type: s.type,
        url: s.url,
        enabled: s.enabled !== false,
        policy: s.policy === true,
        ...(s.policyRows ? { policyRows: s.policyRows } : {}),
      });
    }
  }
  const ids = new Set<string>();
  for (const s of sources) {
    if (ids.has(s.id)) throw new Error(`duplicate source id ${s.id}`);
    ids.add(s.id);
    if (!s.url.startsWith('https://')) throw new Error(`source ${s.id}: only https URLs are allowed`);
  }
  return {
    settings: {
      minIssueRelevance: raw.settings.minIssueRelevance ?? 'mittel',
      keywords: raw.settings.keywords ?? [],
      maxItemsPerSource: raw.settings.maxItemsPerSource ?? 30,
    },
    sources,
  };
}

/** Line diff summary between two normalized texts (added/removed lines). */
export function textDiff(before: string, after: string): { added: string[]; removed: string[] } {
  const a = new Set(before.split('\n'));
  const b = new Set(after.split('\n'));
  return { added: [...b].filter((l) => !a.has(l)), removed: [...a].filter((l) => !b.has(l)) };
}

function browserLabel(b: Browser): string {
  return b === 'lists' ? 'bereich:filterlisten' : `browser:${b}`;
}

function issueBody(item: Item, source: Source, c: Classification): string {
  return [
    `**Quelle:** ${source.id} (${source.browser})`,
    `**Link:** ${item.url || source.url}`,
    item.published ? `**Datum:** ${item.published}` : '',
    `**Relevanz:** ${c.relevance} – ${c.reason}`,
    c.matched.length ? `**Schlüsselwörter:** ${c.matched.join(', ')}` : '',
    '',
    '### Kurzfassung',
    c.summary || '(keine Zusammenfassung in der Quelle)',
    '',
    '### Vorgeschlagene Maßnahme',
    c.action,
    '',
    '_Automatisch erstellt vom SyntaxShield-Plattform-Watcher (tools/watcher). Der Watcher veröffentlicht nie in Stores und mergt nie._',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

export interface RunOptions {
  config: WatcherConfig;
  state: WatcherState;
  now: Date;
  fetchFn: FetchFn;
  sink: IssueSink;
  llm?: LlmClassifier | null;
  /** Create the weekly summary issue (Mondays in CI). */
  weekly?: boolean;
  /** Extra label for test runs (e.g. "watcher-test") and title prefix. */
  testLabel?: string;
}

export interface RunResult {
  state: WatcherState;
  created: number[];
  skipped: string[];
  warnings: string[];
}

export async function runWatcher(opts: RunOptions): Promise<RunResult> {
  const { config, now, fetchFn, sink } = opts;
  const state: WatcherState = structuredClone(opts.state);
  const created: number[] = [];
  const skipped: string[] = [];
  const warnings: string[] = [];
  const titlePrefix = opts.testLabel ? '[TEST] ' : '';
  const extraLabels = opts.testLabel ? [opts.testLabel] : [];

  for (const source of config.sources) {
    if (!source.enabled) {
      skipped.push(`${source.id} (disabled)`);
      continue;
    }
    const prev = state.sources[source.id];
    if (prev && now.getTime() - Date.parse(prev.lastFetch) < MIN_INTERVAL_MS) {
      skipped.push(`${source.id} (fetched < 24h ago)`);
      continue;
    }

    let result;
    try {
      result = await fetchSource(source, fetchFn);
    } catch (e) {
      // Unreachable source: warning only (weekly summary), never abort the run.
      const error = (e as Error).message;
      warnings.push(`${source.id}: ${error}`);
      state.failures.push({ date: now.toISOString(), sourceId: source.id, error });
      continue;
    }

    const firstRun = !prev;
    const entry = { lastFetch: now.toISOString(), seen: prev?.seen ?? [], ...(prev?.textHash ? { textHash: prev.textHash, text: prev.text } : {}) };

    // Turn HTML pages into at most one "changed" item.
    let items: Item[] = result.items.slice(0, config.settings.maxItemsPerSource);
    if (result.text !== undefined) {
      // Hash over the sorted unique lines: some pages render the same content in varying order
      // (found in a live run against developer.chrome.com); only real line changes count.
      const hash = sha([...new Set(result.text.split('\n'))].sort().join('\n'));
      const diff = prev?.text !== undefined ? textDiff(prev.text, result.text) : { added: [], removed: [] };
      if (!firstRun && prev?.textHash && prev.textHash !== hash && (diff.added.length || diff.removed.length)) {
        const excerpt = [
          ...diff.added.slice(0, 8).map((l) => `+ ${l}`),
          ...diff.removed.slice(0, 5).map((l) => `- ${l}`),
        ].join('\n');
        items = [
          {
            id: `change-${hash}`,
            title: source.policy ? `Richtlinienseite geändert: ${source.id}` : `Seite geändert: ${source.id}`,
            url: source.url,
            summary: `${diff.added.length} Zeilen neu, ${diff.removed.length} entfernt.\n\n\`\`\`diff\n${excerpt.slice(0, 2500)}\n\`\`\``,
          },
        ];
        // keyword filter for non-policy pages works on the added text
        if (!source.policy) items[0]!.summary = `${items[0]!.summary}\n${diff.added.join('\n').slice(0, 4000)}`;
      } else {
        items = [];
      }
      entry.textHash = hash;
      entry.text = result.text.slice(0, 400_000);
    }

    for (const item of items) {
      const key = sha(`${source.id}|${item.id}`);
      if (entry.seen.includes(key)) continue;
      entry.seen.push(key);
      if (firstRun) continue; // baseline: no issues for existing content

      let c = classify(item, source, config.settings.keywords);
      if (!c) continue;
      if (opts.llm) c = await opts.llm(item, source, c);

      let issue: number | null = null;
      if (atLeast(c.relevance, config.settings.minIssueRelevance)) {
        issue = state.issues[key] ?? (await sink.find(key));
        if (issue === null) {
          issue = await sink.create({
            key,
            title: `${titlePrefix}[${source.browser}] ${item.title}`.slice(0, 250),
            body: issueBody(item, source, c),
            labels: [browserLabel(source.browser), `relevanz:${c.relevance}`, 'watcher', ...extraLabels],
          });
          created.push(issue);
        }
        state.issues[key] = issue;
      }
      state.log.push({
        date: now.toISOString(), key, sourceId: source.id, browser: source.browser,
        title: item.title, url: item.url || source.url, relevance: c.relevance, issue,
      });
    }
    entry.seen = entry.seen.slice(-500);
    state.sources[source.id] = entry;
  }

  if (opts.weekly) {
    const week = isoWeek(now);
    const key = `weekly-${week}`;
    if (!state.weekly[key] && (await sink.find(key)) === null) {
      const since = now.getTime() - 7 * DAY_MS;
      const recent = state.log.filter((l) => Date.parse(l.date) >= since);
      const fails = state.failures.filter((f) => Date.parse(f.date) >= since);
      const section = (r: Relevance) => {
        const rows = recent.filter((l) => l.relevance === r);
        return rows.length
          ? rows.map((l) => `- [${l.browser}] [${l.title}](${l.url})${l.issue ? ` – #${l.issue}` : ''}`).join('\n')
          : '- keine';
      };
      const body = [
        `Zeitraum: ${new Date(since).toISOString().slice(0, 10)} bis ${now.toISOString().slice(0, 10)}`,
        '', '### Relevanz hoch', section('hoch'), '', '### Relevanz mittel', section('mittel'), '', '### Relevanz niedrig (nur hier gelistet)', section('niedrig'),
        '', '### Warnungen (Quellen nicht erreichbar)',
        fails.length ? fails.map((f) => `- ${f.date.slice(0, 10)} ${f.sourceId}: ${f.error}`).join('\n') : '- keine',
      ].join('\n');
      const n = await sink.create({ key, title: `${titlePrefix}Watcher: Wochenübersicht ${week}`, body, labels: ['watcher', 'wochenuebersicht', ...extraLabels] });
      state.weekly[key] = n;
      created.push(n);
    }
  }

  // Keep state small.
  const cutoff = now.getTime() - 60 * DAY_MS;
  state.log = state.log.filter((l) => Date.parse(l.date) >= cutoff);
  state.failures = state.failures.filter((f) => Date.parse(f.date) >= cutoff);
  return { state, created, skipped, warnings };
}

export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / DAY_MS + 1) / 7);
  return `${t.getUTCFullYear()}-KW${String(week).padStart(2, '0')}`;
}
