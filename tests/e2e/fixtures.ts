// SPDX-License-Identifier: GPL-3.0-or-later
// Playwright fixtures: Chromium with the unpacked extension loaded, and a local forward proxy
// that serves the test pages for any http:// host. Requests blocked by DNR never reach the
// proxy, so `requests` is the ground truth for "was it blocked?".

import { test as base, chromium, expect, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const PAGES = path.resolve('tests/pages');
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export interface ProxyServer {
  port: number;
  requests: string[];
  close: () => Promise<void>;
}

export interface ProxyOptions {
  /** Artificial response delay (benchmark: simulates network latency). */
  latencyMs?: number;
  /** Extra handler; return true when it answered the request. */
  handler?: (url: URL, res: http.ServerResponse) => boolean;
}

export async function startProxy(opts: ProxyOptions = {}): Promise<ProxyServer> {
  const requests: string[] = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (opts.latencyMs) await new Promise((r) => setTimeout(r, opts.latencyMs));
    if (opts.handler?.(url, res)) {
      requests.push(url.href);
      return;
    }
    requests.push(url.href);
    // Generated large filter list for the M16 capacity test: n distinct (non-mergeable) rules.
    if (url.pathname === '/generated/big-list.txt') {
      const n = Number(url.searchParams.get('n') ?? '100');
      const lines = ['! Title: Big generated list'];
      for (let i = 0; i < n; i++) lines.push(`/sub-bigpath-${i}.js`); // not /…/ (that would be a regex filter)
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(lines.join('\n'));
      return;
    }
    // Replicas of real sites for site-fix tests: tests/pages/sites/<hostname>/<path>.
    const siteFile = path.join(PAGES, 'sites', url.hostname, path.normalize(url.pathname));
    if (siteFile.startsWith(path.join(PAGES, 'sites')) && fs.existsSync(siteFile) && fs.statSync(siteFile).isFile()) {
      res.writeHead(200, { 'Content-Type': siteFile.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
      res.end(fs.readFileSync(siteFile));
      return;
    }
    if (url.hostname.endsWith('.test') && !url.pathname.startsWith('/ads/')) {
      const file = path.join(PAGES, path.normalize(url.pathname === '/' ? '/news.html' : url.pathname));
      if (file.startsWith(PAGES) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
        res.end(fs.readFileSync(file));
        return;
      }
    }
    if (url.pathname.endsWith('.js')) {
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      res.end(url.pathname.includes('bait') ? 'bait' : 'window.__thirdPartyLoaded = true;');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/gif' });
    res.end(GIF);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    requests,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

export async function launchWithExtension(extDir: string, proxyPort: number): Promise<BrowserContext> {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-e2e-'));
  // Branded Chrome ignores --load-extension (Chrome 137+). Use Playwright's Chromium (CI/Linux)
  // or Microsoft Edge (E2E_CHANNEL=msedge, default on Windows).
  // E2E_EXECUTABLE: a downloaded pre-release browser (Chrome for Testing beta/dev) – M15 early warning.
  const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chromium');
  const browser = process.env.E2E_EXECUTABLE ? { executablePath: process.env.E2E_EXECUTABLE } : { channel };
  return chromium.launchPersistentContext(userDataDir, {
    ...browser,
    // UI language German: --lang works on Windows; Chromium on Linux reads LANGUAGE instead.
    env: { ...process.env, LANGUAGE: 'de', LANG: 'de_DE.UTF-8' } as Record<string, string>,
    headless: true,
    proxy: { server: `http://127.0.0.1:${proxyPort}`, bypass: '<-loopback>' },
    args: [
      `--disable-extensions-except=${extDir}`,
      `--load-extension=${extDir}`,
      '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,HttpsFirstModeV2',
      '--lang=de',
    ],
  });
}

export async function extensionId(context: BrowserContext): Promise<string> {
  let [worker] = context.serviceWorkers();
  // Fail fast with a clear message instead of hitting the 60 s test timeout (CI lesson).
  worker ??= await context.waitForEvent('serviceworker', { timeout: 20_000 }).catch(() => {
    throw new Error('extension service worker did not start (extension not loaded?)');
  });
  return new URL(worker.url()).host;
}

/** Sends a message to the background from an extension page (same as the UI does). */
export async function sendMessage<T = unknown>(page: Page, message: unknown): Promise<T> {
  return page.evaluate((m) => chrome.runtime.sendMessage(m), message) as Promise<T>;
}

type Fixtures = {
  mock: ProxyServer;
  context: BrowserContext;
  extId: string;
  extPage: Page;
};

export function makeTest(extDir: string) {
  return base.extend<Fixtures>({
    // eslint-disable-next-line no-empty-pattern
    mock: async ({}, use) => {
      const p = await startProxy();
      await use(p);
      await p.close();
    },
    context: async ({ mock }, use) => {
      const ctx = await launchWithExtension(path.resolve(extDir), mock.port);
      await use(ctx);
      await ctx.close();
    },
    extId: async ({ context }, use) => {
      await use(await extensionId(context));
    },
    extPage: async ({ context, extId }, use) => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extId}/options/options.html`);
      // Wait until the background has applied the initial settings (onInstalled).
      // Regression: waitForFunction(async fn) resolved immediately (a Promise is truthy), which
      // made early tests race the install-time apply/sync.
      await expect
        .poll(() => page.evaluate(async () => !!(await chrome.storage.local.get('applyStatus')).applyStatus), { timeout: 20_000 })
        .toBe(true);
      await use(page);
    },
  });
}

export const blockedRequest = (requests: string[], fragment: string) => !requests.some((r) => r.includes(fragment));
