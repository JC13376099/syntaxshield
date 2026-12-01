// SPDX-License-Identifier: GPL-3.0-or-later
// Store screenshots (1280x800, DE + EN) from the local test pages – no third-party sites or
// brand logos. Output: docs/store/screenshots/<lang>-<n>-<name>.png
//
//   node tools/run.mjs tools/screenshots.ts        (needs dist/chromium-test)

import { chromium, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extensionId, sendMessage, startProxy } from '../tests/e2e/fixtures';

const OUT = 'docs/store/screenshots';
const EXT = path.resolve('dist/chromium-test');

const TEXT = {
  de: {
    t1: 'Werbung und Tracker blockieren – schnell und ohne Telemetrie',
    t2: 'Filterlisten und eigene Abos verwalten',
    t3: 'Störende Elemente per Klick ausblenden',
    t4: 'Tracker-Übersicht: Domains pro Website blockieren oder erlauben',
  },
  en: {
    t1: 'Block ads and trackers – fast and without telemetry',
    t2: 'Manage filter lists and your own subscriptions',
    t3: 'Hide annoying elements with a click',
    t4: 'Tracker overview: block or allow domains per website',
  },
} as const;

async function launch(lang: 'de' | 'en', port: number): Promise<BrowserContext> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-shots-'));
  const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium');
  return chromium.launchPersistentContext(dir, {
    ...(process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel }),
    headless: true,
    locale: lang === 'de' ? 'de-DE' : 'en-US',
    env: { ...process.env, LANGUAGE: lang, LANG: lang === 'de' ? 'de_DE.UTF-8' : 'en_US.UTF-8' } as Record<string, string>,
    proxy: { server: `http://127.0.0.1:${port}`, bypass: '<-loopback>' },
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, `--lang=${lang}`, '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2'],
  });
}

/** Composes a 1280x800 slide: caption on top, page shot left, optional popup shot right. */
async function compose(ctx: BrowserContext, file: string, caption: string, main: Buffer, side?: Buffer): Promise<void> {
  const img = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!doctype html><html><body style="margin:0;width:1280px;height:800px;background:#0b5cc4;font-family:Segoe UI,system-ui,sans-serif;overflow:hidden">
    <div style="color:#fff;font-size:34px;font-weight:600;padding:28px 40px 18px">${caption}</div>
    <div style="display:flex;gap:28px;align-items:flex-start;padding:0 40px">
      <img src="${img(main)}" style="width:${side ? 820 : 1200}px;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.35);background:#fff">
      ${side ? `<img src="${img(side)}" style="width:332px;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.35);background:#fff">` : ''}
    </div></body></html>`);
  await page.screenshot({ path: file });
  await page.close();
}

async function popupShot(ctx: BrowserContext, extId: string, tabId: number, openOverview = false): Promise<Buffer> {
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 320, height: 640 });
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
  await popup.waitForFunction(() => document.documentElement.dataset.ready === '1');
  if (openOverview) {
    await popup.locator('#overview summary').click();
    await popup.locator('#overview-list li').first().waitFor();
  }
  const shot = await popup.locator('main').screenshot();
  await popup.close();
  return shot;
}

const tabIdOf = (ext: Page, pattern: string) => ext.evaluate(async (p) => (await chrome.tabs.query({ url: p }))[0]!.id!, pattern);

fs.mkdirSync(OUT, { recursive: true });
const proxy = await startProxy();
for (const lang of ['de', 'en'] as const) {
  const ctx = await launch(lang, proxy.port);
  const extId = await extensionId(ctx);
  const ext = await ctx.newPage();
  await ext.goto(`chrome-extension://${extId}/options/options.html`);
  for (let i = 0; i < 100 && !(await ext.evaluate(async () => !!(await chrome.storage.local.get('applyStatus')).applyStatus)); i++) await ext.waitForTimeout(100);
  await sendMessage(ext, { type: 'settings:update', patch: { defaultMode: 'optimal', customFilters: 'news.test##.sponsored-box\nnews.test##ins.adsbygoogle\n' } });

  // 1) news page + popup
  const news = await ctx.newPage();
  await news.setViewportSize({ width: 1280, height: 700 }); // fits the 1280x800 slide below the caption
  await news.goto(`http://news.test/showcase-${lang}.html`);
  await news.waitForTimeout(800);
  const tabId = await tabIdOf(ext, 'http://news.test/*');
  await compose(ctx, `${OUT}/${lang}-1-popup.png`, TEXT[lang].t1, await news.screenshot(), await popupShot(ctx, extId, tabId));

  // 2) settings: lists (with one subscription)
  await sendMessage(ext, { type: 'subs:add', url: 'http://lists.test/demo-list.txt' });
  await ext.reload();
  await ext.locator('#lists').scrollIntoViewIfNeeded();
  await ext.waitForTimeout(400);
  await compose(ctx, `${OUT}/${lang}-2-lists.png`, TEXT[lang].t2, await ext.screenshot());

  // 3) element picker
  await sendMessage(ext, { type: 'picker:start', tabId });
  await news.waitForSelector('syntaxshield-picker', { state: 'attached' });
  await news.locator('aside ul').click();
  await news.waitForTimeout(300);
  await compose(ctx, `${OUT}/${lang}-3-picker.png`, TEXT[lang].t3, await news.screenshot());
  await news.keyboard.press('Escape');

  // 4) tracker overview
  await news.reload();
  await news.waitForTimeout(800);
  await compose(ctx, `${OUT}/${lang}-4-overview.png`, TEXT[lang].t4, await news.screenshot(), await popupShot(ctx, extId, tabId, true));
  await ctx.close();
  console.log(`screenshots ${lang} done`);
}
await proxy.close();
