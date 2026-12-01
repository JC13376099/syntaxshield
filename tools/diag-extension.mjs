// SPDX-License-Identifier: GPL-3.0-or-later
// Diagnostic: loads an unpacked build in Playwright's Chromium and reports whether the
// extension's service worker starts. Run with DEBUG=pw:browser to see Chromium's own errors.
//   node tools/diag-extension.mjs dist/chromium-test
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = path.resolve(process.argv[2] ?? 'dist/chromium-test');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-diag-'));
const ctx = await chromium.launchPersistentContext(profile, {
  channel: process.env.E2E_CHANNEL ?? 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--enable-logging=stderr', '--v=0'],
});
let worker = ctx.serviceWorkers()[0];
if (!worker) worker = await ctx.waitForEvent('serviceworker', { timeout: 15_000 }).catch(() => undefined);
console.log(`[diag] ${dir}: service worker ${worker ? worker.url() : 'NOT started'}`);
const page = await ctx.newPage();
await page.goto('chrome://extensions');
console.log('[diag] chrome://extensions text:', (await page.locator('body').innerText().catch(() => '')).slice(0, 500));
await ctx.close();
process.exitCode = worker ? 0 : 1;
