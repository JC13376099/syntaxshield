// SPDX-License-Identifier: GPL-3.0-or-later
// Real-website check (manual checklist step 9, automated part). Loads 10 well-known sites three
// times – without the extension, with the store build (Basis, no site access) and with full site
// access in modes "Optimal" and "Complete" (generic hiding rules) – and compares: page loaded, visible text, page script errors, requests
// blocked by the extension, visible ad slots. Screenshots go to test-results/realsites/ for a human look.
// Consent banners: with --consent reject (default) the tool clicks the banner's "reject all" / "only
// necessary" button – the privacy-preserving choice – in every variant, so the sites show their
// post-consent state (non-personalised ads). It never accepts, logs in or submits anything else.
// "Pay or accept" walls without a reject option stay as they are. --consent none skips this.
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
// --only news,shop restricts the run to some sites (debugging); DEBUG_REALSITES=1 logs each step.
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1]!.split(',') : null;
const step = (msg: string) => { if (process.env.DEBUG_REALSITES) console.error(`[${new Date().toISOString().slice(11, 19)}] ${msg}`); };

type Variant = 'none' | 'basis' | 'optimal' | 'complete';
interface Result { loaded: boolean; status?: number; text: number; errors: number; blocked: number; ads: number; consent: string; note?: string }

const CONSENT_MODE = process.argv.includes('--consent') ? process.argv[process.argv.indexOf('--consent') + 1] : 'reject';
// Reject / necessary-only labels (DE, EN). Accept labels are deliberately absent.
const REJECT = /^\s*(alle ablehnen|ablehnen|nur (technisch )?(notwendige|erforderliche)( cookies)?( akzeptieren| zulassen| verwenden)?|alle cookies ablehnen|optionale cookies ablehnen|reject all|reject|decline( all)?|only necessary|necessary cookies only)\s*$/i;

/** Clicks a reject button in the page or any frame, searching open shadow roots too. */
async function rejectConsent(page: import('@playwright/test').Page): Promise<string> {
  for (let round = 0; round < 3; round++) {
    for (const frame of page.frames()) {
      // Evaluating in URL-less frames crashes headless Edge's renderer (observed 2026-12-01); consent
      // dialogs live in the page or in http(s) iframes anyway.
      if (!/^https?:/.test(frame.url())) continue;
      try {
        const label = await frame.evaluate((src) => {
          const re = new RegExp(src, 'i');
          const roots: (Document | ShadowRoot)[] = [document];
          for (let i = 0; i < roots.length && i < 200; i++) {
            for (const el of roots[i]!.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
          }
          for (const root of roots) {
            for (const el of root.querySelectorAll<HTMLElement>('button, a, [role=button], input[type=button], input[type=submit]')) {
              const text = (el.innerText || (el as HTMLInputElement).value || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
              const r = el.getBoundingClientRect();
              if (text.length < 60 && re.test(text) && r.width > 0 && r.height > 0) { el.click(); return text; }
            }
          }
          return null;
        }, REJECT.source);
        if (label) { await page.waitForTimeout(1500); return `rejected ("${label}")`; }
      } catch { /* frame detached – try the next */ }
    }
    await page.waitForTimeout(1500); // late banners
  }
  return 'no reject button';
}

/** Visible ad slots: elements whose id/class names an ad container, and iframes from ad servers. */
async function countAds(page: import('@playwright/test').Page): Promise<number> {
  return page.evaluate(() => {
    const name = /(^|[-_\s])(ad|ads|adslot|ad-slot|adunit|advert|advertisement|anzeige|sponsored|outbrain|taboola|traffective|banner-ad)([-_\s0-9]|$)/i;
    const host = /doubleclick|googlesyndication|adnxs|criteo|taboola|outbrain|amazon-adsystem|adform|yieldlab|stroeer|adition|smartadserver|rubiconproject|pubmatic|teads|seedtag|ads\./i;
    // Page-sized wrappers (e.g. "desk-page-wrap--ads" on wetter.com) are layout, not ad slots.
    const visible = (e: Element) => { const r = e.getBoundingClientRect(); if (r.height > 1500) return false; const cs = getComputedStyle(e); return r.width > 60 && r.height > 40 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.1; };
    const hits = new Set<Element>();
    // A named container counts if it is an (almost) empty placeholder or labels itself as an ad; long
    // editorial text without such a label is content whose id merely contains "-ad-" (wetter.com newsfeed).
    const adLike = (e: HTMLElement) => { const t = e.innerText.replace(/\s+/g, ' ').trim(); return t.length <= 30 || /(anzeige|werbung|sponsored|advertisement)/i.test(t); };
    for (const e of document.querySelectorAll<HTMLElement>('[id],[class]')) if (name.test(`${e.id} ${typeof e.className === 'string' ? e.className : ''}`) && visible(e) && adLike(e)) hits.add(e);
    for (const f of document.querySelectorAll('iframe')) if (host.test(f.src) && visible(f)) hits.add(f);
    // count only outermost hits so nested wrappers of one slot count once
    const top = [...hits].filter((e) => ![...hits].some((o) => o !== e && o.contains(e)));
    return { n: top.length, what: top.map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${(typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).join('.')} ${Math.round(r.width)}x${Math.round(r.height)} children=${e.children.length}`; }) };
  }).then((r) => { if (r.n) step(`ads: ${r.what.join(' | ')}`); return r.n; });
}

async function launch(variant: Variant): Promise<BrowserContext> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-real-'));
  const ext = path.resolve(variant === 'basis' ? 'dist/chromium' : 'dist/chromium-test');
  const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium');
  const ctx = await chromium.launchPersistentContext(dir, {
    ...(process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel }),
    // --headful: ad-reinsertion services (chefkoch.de, wetter.com) stay silent in headless browsers.
    headless: !process.argv.includes('--headful'),
    locale: 'de-DE',
    viewport: { width: 1280, height: 900 },
    args: variant === 'none' ? [] : [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  if (variant !== 'none') {
    const id = await extensionId(ctx);
    const page = await ctx.newPage();
    await page.goto(`chrome-extension://${id}/options/options.html`);
    for (let i = 0; i < 100 && !(await page.evaluate(async () => !!(await chrome.storage.local.get('applyStatus')).applyStatus)); i++) await page.waitForTimeout(100);
    if (variant === 'optimal' || variant === 'complete') await sendMessage(page, { type: 'settings:update', patch: { defaultMode: variant } });
    await page.close();
  }
  return ctx;
}

async function visit(ctx: BrowserContext, variant: Variant, name: string, url: string): Promise<Result> {
  const page = await ctx.newPage();
  let errors = 0;
  let blocked = 0;
  page.on('pageerror', (e) => { errors++; step(`pageerror: ${e.message.split('\n')[0]!.slice(0, 200)}`); });
  page.on('requestfailed', (r) => { if (r.failure()?.errorText.includes('ERR_BLOCKED_BY_CLIENT')) { blocked++; step(`blocked: ${r.url().slice(0, 120)}`); } });
  try {
    const res = await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
    await page.waitForTimeout(2500);
    step('loaded, consent');
    const consent = CONSENT_MODE === 'reject' ? await rejectConsent(page) : 'not touched';
    await page.waitForTimeout(2500);
    await page.mouse.wheel(0, 2000); // trigger lazy content
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => document.body?.innerText.length ?? 0);
    const ads = await countAds(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/${name}-${variant}.png` });
    return { loaded: true, status: res?.status(), text, errors, blocked, ads, consent };
  } catch (e) {
    return { loaded: false, text: 0, errors, blocked, ads: 0, consent: '–', note: (e as Error).message.split('\n')[0] };
  } finally {
    await page.close();
  }
}

fs.mkdirSync(OUT, { recursive: true });
const results: Record<string, Partial<Record<Variant, Result>>> = {};
for (const variant of ['none', 'basis', 'optimal', 'complete'] as const) {
  step(`launch ${variant}`);
  const ctx = await launch(variant);
  step(`launched ${variant}`);
  for (const [name, url] of SITES) {
    if (ONLY && !ONLY.includes(name)) continue;
    step(`${variant} ${name}`);
    (results[name] ??= {})[variant] = await visit(ctx, variant, name, url);
    console.log(variant, name, JSON.stringify(results[name]![variant]));
  }
  await ctx.close();
}

const lines = [
  `# Real-website check – ${new Date().toISOString().slice(0, 10)}`,
  '',
  `Browser: ${process.env.E2E_EXECUTABLE ?? process.env.E2E_CHANNEL ?? 'msedge'} (${process.argv.includes('--headful') ? 'headful' : 'headless'}, de-DE). Consent: ${CONSENT_MODE === 'reject' ? 'banner rejected ("reject all" / "only necessary") in every variant' : 'not touched'}.`,
  'Text = visible characters (innerText); a large drop compared with "none" hints at breakage. Blocked = requests blocked by the extension. Ads = visible ad slots (heuristic: ad container names, ad-server iframes).',
  '',
  '| Site | Consent | none: text / errors / ads | Basis: text / errors / blocked / ads | Optimal: text / errors / blocked / ads | Complete: text / errors / blocked / ads | Verdict |',
  '|---|---|---|---|---|---|---|',
];
for (const [name, url] of SITES) {
  if (!results[name]) continue;
  const r = results[name]!;
  const cell = (x?: Result, b = true) => (!x ? '–' : !x.loaded ? `not loaded (${x.note})` : `${x.text} / ${x.errors}${b ? ` / ${x.blocked}` : ''} / ${x.ads}`);
  const base = r.none?.text ?? 0;
  const suspicious = (['basis', 'optimal', 'complete'] as const).filter((v) => {
    const x = r[v];
    return !x?.loaded || (base > 500 && x.text < base * 0.5) || (x.errors > (r.none?.errors ?? 0) + 2);
  });
  const adsLeft = (['basis', 'optimal', 'complete'] as const).filter((v) => (r[v]?.ads ?? 0) > 0 && (r[v]?.ads ?? 0) >= (r.none?.ads ?? 0));
  const verdict = !r.none?.loaded ? 'site not reachable' : suspicious.length ? `check screenshots (${suspicious.join(', ')})` : adsLeft.length ? `OK, ads not reduced (${adsLeft.join(', ')})` : 'OK';
  const consent = [...new Set((['none', 'basis', 'optimal', 'complete'] as const).map((v) => r[v]?.consent ?? '–'))].join(' / ');
  lines.push(`| ${name}: ${url} | ${consent} | ${cell(r.none, false)} | ${cell(r.basis)} | ${cell(r.optimal)} | ${cell(r.complete)} | ${verdict} |`);
}
fs.writeFileSync(`${OUT}/report.md`, lines.join('\n') + '\n');
console.log('\n' + lines.join('\n'));
