// SPDX-License-Identifier: GPL-3.0-or-later
// Platform watcher CLI (M15).
//
//   node tools/run.mjs tools/watcher/cli.ts --state watcher-state/state.json [--weekly auto|yes|no] [--dry-run]
//       Real run (CI daily). Creates GitHub issues when GITHUB_TOKEN and GITHUB_REPOSITORY are set,
//       otherwise prints them (dry run).
//
//   node tools/run.mjs tools/watcher/cli.ts --fixtures [--create-issues]
//       Self-test with stored sample feeds (tests/fixtures/watcher): baseline run, run with news,
//       repeated run (must create 0 issues = no duplicates), unreachable source (warning only).
//       With --create-issues it creates real issues labelled "watcher-test" (acceptance check).

import fs from 'node:fs';
import path from 'node:path';
import type { FetchFn } from './fetchers';
import { GitHubSink, MemorySink, type IssueSink } from './issues';
import { createLlmClassifier } from './llm';
import { emptyState, loadConfig, runWatcher, type WatcherState } from './watcher';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(name);

function makeSink(dryRun: boolean): IssueSink {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!dryRun && token && repo) return new GitHubSink(repo, token);
  const mem = new MemorySink();
  const create = mem.create.bind(mem);
  mem.create = async (issue) => {
    console.log(`[dry-run] issue: ${issue.title}  [${issue.labels.join(', ')}]`);
    return create(issue);
  };
  return mem;
}

/** Fetch that serves tests/fixtures/watcher/<phase>/<sourceId>.* for the configured URLs. */
export function fixtureFetch(dir: string, urlToId: Map<string, string>): FetchFn {
  return async (url) => {
    if (url.endsWith('/robots.txt')) return { ok: true, status: 200, text: async () => 'User-agent: *\nDisallow: /private/\n' };
    const id = urlToId.get(url);
    const file = id && fs.readdirSync(dir).find((f) => f.startsWith(`${id}.`));
    if (!file) return { ok: false, status: 503, text: async () => 'unavailable' };
    return { ok: true, status: 200, text: async () => fs.readFileSync(path.join(dir, file), 'utf8') };
  };
}

async function main(): Promise<void> {
  const config = loadConfig(fs.readFileSync('tools/watcher/sources.yaml', 'utf8'));
  const llm = createLlmClassifier();

  if (flag('--fixtures')) {
    const urlToId = new Map(config.sources.map((s) => [s.url, s.id]));
    const sink = makeSink(!flag('--create-issues'));
    const base = new Date('2026-12-07T06:00:00Z'); // a Monday
    let state: WatcherState = emptyState();
    const phases: [string, number][] = [['v1', 0], ['v2', 1], ['v2', 2]];
    const createdPerRun: number[] = [];
    for (const [phase, day] of phases) {
      const r = await runWatcher({
        config, state, now: new Date(base.getTime() + day * 86_400_000),
        fetchFn: fixtureFetch(path.join('tests/fixtures/watcher', phase), urlToId),
        sink, llm, weekly: day === 2, testLabel: 'watcher-test',
      });
      state = r.state;
      createdPerRun.push(r.created.length);
      console.log(`fixture run ${phase}/day${day}: created ${r.created.length}, warnings ${r.warnings.length}`);
      for (const w of r.warnings) console.log(`  warning: ${w}`);
    }
    if (createdPerRun[0] !== 0) throw new Error('baseline run must not create issues');
    if (flag('--expect-no-new')) {
      // Second invocation against the real tracker: everything already exists -> no duplicates.
      const total = createdPerRun.reduce((a, b) => a + b, 0);
      if (total !== 0) throw new Error(`duplicates created on repeat invocation: ${total}`);
    } else {
      if ((createdPerRun[1] ?? 0) < 1) throw new Error('run with news must create issues');
      // run 3 only adds the weekly summary; everything else must be deduplicated
      if (createdPerRun[2] !== 1) throw new Error(`repeat run must only create the weekly summary (got ${createdPerRun[2]})`);
    }
    console.log('watcher fixture self-test OK (no duplicates, unreachable source handled)');
    return;
  }

  const statePath = arg('--state') ?? 'watcher-state/state.json';
  const state: WatcherState = fs.existsSync(statePath) ? (JSON.parse(fs.readFileSync(statePath, 'utf8')) as WatcherState) : emptyState();
  const now = new Date();
  const weeklyArg = arg('--weekly') ?? 'auto';
  const weekly = weeklyArg === 'yes' || (weeklyArg === 'auto' && now.getUTCDay() === 1);
  const result = await runWatcher({ config, state, now, fetchFn: fetch, sink: makeSink(flag('--dry-run')), llm, weekly });
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(result.state, null, 1) + '\n');
  console.log(`watcher: ${result.created.length} issues created, ${result.skipped.length} skipped, ${result.warnings.length} warnings`);
  for (const w of result.warnings) console.log(`::warning::${w}`);
}

if (process.argv[1]?.endsWith('cli.mjs')) await main();
