// SPDX-License-Identifier: GPL-3.0-or-later
// Automated Firefox check of the local test pages (SPEC "TESTS": Firefox, automated where
// reasonable). Playwright cannot load extensions in Firefox; WebDriver BiDi can
// (webExtension.install), driven by puppeteer-core. Uses the Firefox binary from FIREFOX_BIN.
//
//   FIREFOX_BIN=/path/to/firefox node tools/run.mjs tests/firefox/smoke.ts
//
// Store build (dist/firefox): no host permissions granted -> mode "Basis". Checks: the
// extension installs, network blocking works, no host-permission feature runs (M6 needs access).

import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { startProxy } from '../e2e/fixtures';

const bin = process.env.FIREFOX_BIN;
if (!bin) {
  console.error('FIREFOX_BIN is not set');
  process.exit(2);
}

const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
};

const proxy = await startProxy();
const browser = await puppeteer.launch({
  browser: 'firefox',
  executablePath: bin,
  headless: true,
  extraPrefsFirefox: {
    'network.proxy.type': 1,
    'network.proxy.http': '127.0.0.1',
    'network.proxy.http_port': proxy.port,
    'network.proxy.no_proxies_on': '',
    'network.proxy.allow_hijacking_localhost': true,
    'dom.security.https_first': false,
    'dom.security.https_only_mode': false,
    'intl.locale.requested': 'de',
  },
});

try {
  const id = await browser.installExtension(path.resolve('dist/firefox'));
  check('extension installs (webExtension.install)', !!id, id);
  await new Promise((r) => setTimeout(r, 3000)); // background applies rulesets on install

  const page = await browser.newPage();
  await page.goto('http://news.test/news.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.dataset.adsBlocked === '1' || document.body.dataset.adsLoaded === '1', { timeout: 10_000 });
  const ds = await page.evaluate(() => ({ ...document.body.dataset }));
  check('ad script blocked (EasyList)', ds.adsBlocked === '1', JSON.stringify(ds));
  check('analytics blocked (EasyPrivacy)', ds.gaBlocked === '1');
  check('tracking pixel blocked', ds.pixelBlocked === '1');
  check('blocked requests never reached the network', !proxy.requests.some((r) => /pagead2\.googlesyndication|google-analytics|facebook\.com\/tr/.test(r)));
  check('page itself loaded', proxy.requests.some((r) => r.startsWith('http://news.test/news.html')));

  await page.goto('http://news.test/landing.html?utm_source=x&id=1', { waitUntil: 'load' });
  const url = await page.evaluate(() => document.getElementById('url')?.textContent ?? '');
  check('M6 inactive without host access (documented, A11)', url.includes('utm_source=x'), url);
} catch (e) {
  check('run', false, (e as Error).message);
} finally {
  await browser.close();
  await proxy.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nFirefox smoke: ${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
