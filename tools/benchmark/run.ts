// SPDX-License-Identifier: GPL-3.0-or-later
// Performance benchmark (SPEC "TECHNIK"): 20 fixed local pages, median of 5 runs each, with and
// without the extension in mode "optimal"; idle memory of the extension background; popup
// time-to-interactive. Writes artifacts/benchmark.{json,md}; exits 1 when a threshold is exceeded.
//
//   node tools/run.mjs tools/benchmark/run.ts [--runs 5] [--pages 20]
// Needs dist/chromium-test (host access granted up front). Browser: E2E_CHANNEL / E2E_EXECUTABLE.

import { chromium, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extensionId, launchWithExtension, sendMessage, startProxy } from '../../tests/e2e/fixtures';
import { benchPage, PAGE_COUNT, pageKind } from './pages';

const arg = (n: string, d: number) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? Number(process.argv[i + 1]) : d;
};
const RUNS = arg('--runs', 5);
const PAGES = Math.min(arg('--pages', PAGE_COUNT), PAGE_COUNT);
/** CPU slowdown factor (CDP) to reproduce slow CI runners locally; 1 = off. */
const CPU = arg('--cpu-throttle', 1);
const thresholds = JSON.parse(fs.readFileSync('tools/benchmark/thresholds.json', 'utf8')) as {
  maxLoadOverheadPercent: number;
  maxIdleMemoryMB: number;
  maxPopupInteractiveMs: number;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

async function launchPlain(port: number): Promise<BrowserContext> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-bench-'));
  const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium');
  return chromium.launchPersistentContext(dir, {
    ...(process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel }),
    headless: true,
    proxy: { server: `http://127.0.0.1:${port}`, bypass: '<-loopback>' },
    args: ['--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2'],
  });
}

async function loadTime(context: BrowserContext, url: string): Promise<number> {
  const page = await context.newPage();
  if (CPU > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.goto(url, { waitUntil: 'load' });
  const t = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return nav.loadEventEnd - nav.startTime;
  });
  await page.close();
  return t;
}

async function measurePages(context: BrowserContext): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < PAGES; i++) {
    const url = `http://site${i}.bench.test/bench/${i}.html`;
    await loadTime(context, url); // warm-up (DNS/proxy/connection), not counted
    const runs: number[] = [];
    for (let r = 0; r < RUNS; r++) runs.push(await loadTime(context, url));
    out.push(median(runs));
  }
  return out;
}

async function workerHeapMB(context: BrowserContext, anyPage: Page): Promise<number | null> {
  const cdp = await context.newCDPSession(anyPage);
  const { targetInfos } = (await cdp.send('Target.getTargets')) as { targetInfos: { targetId: string; type: string; url: string }[] };
  const sw = targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'));
  if (!sw) return null;
  const { sessionId } = (await cdp.send('Target.attachToTarget', { targetId: sw.targetId, flatten: false })) as { sessionId: string };
  const result = await new Promise<{ usedSize: number; embedderHeapUsedSize?: number }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('heap timeout')), 10_000);
    cdp.on('Target.receivedMessageFromTarget', (e: { message: string }) => {
      const m = JSON.parse(e.message) as { id?: number; result?: { usedSize: number; embedderHeapUsedSize?: number } };
      if (m.id === 1 && m.result) {
        clearTimeout(timer);
        resolve(m.result);
      }
    });
    void cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 1, method: 'Runtime.getHeapUsage' }) });
  });
  return (result.usedSize + (result.embedderHeapUsedSize ?? 0)) / 1024 / 1024;
}

async function main(): Promise<void> {
  const proxy = await startProxy({
    latencyMs: 15,
    handler: (url, res) => {
      const m = /^\/bench\/(\d+)\.html$/.exec(url.pathname);
      if (!m) return false;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(benchPage(Number(m[1])));
      return true;
    },
  });

  // 1) without extension
  const plain = await launchPlain(proxy.port);
  const without = await measurePages(plain);
  await plain.close();

  // 2) with extension, mode "optimal" (host access is granted in the chromium-test build)
  const ctx = await launchWithExtension(path.resolve('dist/chromium-test'), proxy.port);
  const extId = await extensionId(ctx);
  const ext = await ctx.newPage();
  await ext.goto(`chrome-extension://${extId}/options/options.html`);
  for (let i = 0; i < 100 && !(await ext.evaluate(async () => !!(await chrome.storage.local.get('applyStatus')).applyStatus)); i++) await ext.waitForTimeout(100);
  await sendMessage(ext, { type: 'settings:update', patch: { defaultMode: 'optimal' } });
  const withExt = await measurePages(ctx);

  // 3) popup time-to-interactive (performance mark "ss-ready")
  const popupTimes: number[] = [];
  for (let r = 0; r < RUNS; r++) {
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${extId}/popup/popup.html`);
    await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
    popupTimes.push(await p.evaluate(() => performance.getEntriesByName('ss-ready')[0]!.startTime));
    await p.close();
  }

  // 4) idle memory of the background after 5 s
  await ext.waitForTimeout(5000);
  const heap = await workerHeapMB(ctx, ext).catch(() => null);
  await ctx.close();
  await proxy.close();

  const sumWithout = without.reduce((a, b) => a + b, 0);
  const sumWith = withExt.reduce((a, b) => a + b, 0);
  const overhead = ((sumWith - sumWithout) / sumWithout) * 100;
  const popupMedian = median(popupTimes);
  const checks = [
    { name: 'load time overhead (sum of per-page medians)', value: Number(overhead.toFixed(1)), unit: '%', limit: thresholds.maxLoadOverheadPercent, ok: overhead <= thresholds.maxLoadOverheadPercent },
    { name: 'extension idle memory (service worker JS heap)', value: heap === null ? null : Number(heap.toFixed(1)), unit: 'MB', limit: thresholds.maxIdleMemoryMB, ok: heap !== null && heap <= thresholds.maxIdleMemoryMB },
    { name: 'popup interactive (median)', value: Number(popupMedian.toFixed(1)), unit: 'ms', limit: thresholds.maxPopupInteractiveMs, ok: popupMedian <= thresholds.maxPopupInteractiveMs },
  ];
  const report = {
    date: new Date().toISOString(),
    browser: process.env.E2E_EXECUTABLE ?? process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium'),
    runsPerPage: RUNS,
    pages: without.map((w, i) => ({ page: i, kind: pageKind(i), withoutMs: Number(w.toFixed(1)), withMs: Number(withExt[i]!.toFixed(1)), deltaPercent: Number((((withExt[i]! - w) / w) * 100).toFixed(1)) })),
    popupRunsMs: popupTimes.map((x) => Number(x.toFixed(1))),
    checks,
    ok: checks.every((c) => c.ok),
  };
  fs.mkdirSync('artifacts', { recursive: true });
  fs.writeFileSync('artifacts/benchmark.json', JSON.stringify(report, null, 2) + '\n');
  const md = [
    `# Benchmark ${report.date} (${report.browser}, ${RUNS} runs/page, median)`,
    '',
    '| Page | Kind | without ext. (ms) | with ext., optimal (ms) | Δ % |',
    '|---|---|---|---|---|',
    ...report.pages.map((p) => `| ${p.page} | ${p.kind} | ${p.withoutMs} | ${p.withMs} | ${p.deltaPercent} |`),
    '',
    '| Check | Value | Limit | Result |',
    '|---|---|---|---|',
    ...checks.map((c) => `| ${c.name} | ${c.value ?? 'n/a'} ${c.unit} | ${c.limit} ${c.unit} | ${c.ok ? 'OK' : 'FAIL'} |`),
  ].join('\n');
  fs.writeFileSync('artifacts/benchmark.md', md + '\n');
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  // --report-only (CI, decision D8): thresholds are reported, never fail the run.
  if (!report.ok && !process.argv.includes('--report-only')) process.exitCode = 1;
}

await main();
