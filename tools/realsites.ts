// SPDX-License-Identifier: GPL-3.0-or-later
// Real-website check (manual checklist step 9, automated part). Loads 10 well-known sites three
// times – without the extension, with the store build (Basis, no site access) and with full site
// access in mode "Optimal" – and compares: page loaded, visible text, page script errors, requests
// blocked by the extension. Screenshots go to test-results/realsites/ for a human look.
// Does not click consent banners, log in or submit anything.
//
//   node tools/run.mjs tools/realsites.ts      (needs dist/chromium and dist/chromium-test)

import { chromium, type BrowserContext } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extensionId, sendMessage } from '../tests/e2e/fixtures';

const SITES: [string, string][] = [
  ['news', 'https://www.tagesschau.de/'],
  ['shop', 'https://www.otto.de/'],
  ['video', 'https://www.youtube.com/'],
  ['search', 'https://duckduckgo.com/?q=wetter+berlin'],
  ['social', 'https://www.reddit.com/r/de/'],
  ['weather', 'https://www.wetter.com/'],
  ['recipes', 'https://www.chefkoch.de/'],
  ['wiki', 'https://de.wikipedia.org/wiki/Werbeblocker'],
  ['mail', 'https://web.de/'],
  ['maps', 'https://www.openstreetmap.org/'],
];
const OUT = 'test-results/realsites';

type Variant = 'none' | 'basis' | 'optimal';
interface Result { loaded: boolean; status?: number; text: number; errors: number; blocked: number; note?: string }

async function launch(variant: Variant): Promise<BrowserContext> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-real-'));
  const ext = path.resolve(variant === 'basis' ? 'dist/chromium' : 'dist/chromium-test');
  const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium');
  const ctx = await chromium.launchPersistentContext(dir, {
    ...(process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel }),
    headless: true,
    locale: 'de-DE',
    viewport: { width: 1280, height: 900 },
    args: variant === 'none' ? [] : [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  if (variant !== 'none') {
    const id = await extensionId(ctx);
    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${id}/options/options.html`);
    for (let i = 0; i < 100 && !(await page.evaluate(async () => !!(await chrome.storage.local.get('applyStatus')).applyStatus)); i++) await page.waitForTimeout(100);
    if (variant === 'optimal') await sendMessage(page, { type: 'settings:update', patch: { defaultMode: 'optimal' } });
    await page.close();
  }
  return ctx;
}

async function visit(ctx: BrowserContext, variant: Variant, name: string, url: string): Promise<Result> {
  const page = await ctx.newPage();
  let errors = 0;
  let blocked = 0;
  page.on('pageerror', () => errors++);
  page.on('requestfailed', (r) => { if (r.failure()?.errorText.includes('ERR_BLOCKED_BY_CLIENT')) blocked++; });
  try {
    const res = await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
    await page.waitForTimeout(4000);
    await page.mouse.wheel(0, 2000); // trigger lazy content
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => document.body?.innerText.length ?? 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/${name}-${variant}.png` });
    return { loaded: true, status: res?.status(), text, errors, blocked };
  } catch (e) {
    return { loaded: false, text: 0, errors, blocked, note: (e as Error).message.split('\n')[0] };
  } finally {
    await page.close();
  }
}

fs.mkdirSync(OUT, { recursive: true });
const results: Record<string, Partial<Record<Variant, Result>>> = {};
for (const variant of ['none', 'basis', 'optimal'] as const) {
  const ctx = await launch(variant);
  for (const [name, url] of SITES) {
    (results[name] ??= {})[variant] = await visit(ctx, variant, name, url);
    console.log(variant, name, JSON.stringify(results[name]![variant]));
  }
  await ctx.close();
}

const lines = [
  `# Real-website check – ${new Date().toISOString().slice(0, 10)}`,
  '',
  `Browser: ${process.env.E2E_EXECUTABLE ?? process.env.E2E_CHANNEL ?? 'msedge'} (headless, de-DE). Consent banners were not clicked.`,
  'Text = visible characters (innerText); a large drop compared with "none" hints at breakage. Blocked = requests blocked by the extension.',
  '',
  '| Site | none: text / errors | Basis: text / errors / blocked | Optimal: text / errors / blocked | Verdict |',
  '|---|---|---|---|---|',
];
for (const [name, url] of SITES) {
  const r = results[name]!;
  const cell = (x?: Result, b = true) => (!x ? '–' : !x.loaded ? `not loaded (${x.note})` : `${x.text} / ${x.errors}${b ? ` / ${x.blocked}` : ''}`);
  const base = r.none?.text ?? 0;
  const suspicious = (['basis', 'optimal'] as const).filter((v) => {
    const x = r[v];
    return !x?.loaded || (base > 500 && x.text < base * 0.5) || (x.errors > (r.none?.errors ?? 0) + 2);
  });
  const verdict = !r.none?.loaded ? 'site not reachable' : suspicious.length ? `check screenshots (${suspicious.join(', ')})` : 'OK';
  lines.push(`| ${name}: ${url} | ${cell(r.none, false)} | ${cell(r.basis)} | ${cell(r.optimal)} | ${verdict} |`);
}
fs.writeFileSync(`${OUT}/report.md`, lines.join('\n') + '\n');
console.log('\n' + lines.join('\n'));
