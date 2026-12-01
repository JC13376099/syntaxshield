// SPDX-License-Identifier: GPL-3.0-or-later
// E2E against the real store build (dist/chromium): no host permissions granted.
// Acceptance: "Basis-Modus funktioniert ohne Host-Berechtigungen" and missing rights never
// cause background errors.
import { expect } from '@playwright/test';
import { blockedRequest, makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium');

test('store build: manifest permissions match docs/permissions.md exactly', async ({ extPage }) => {
  const m = await extPage.evaluate(() => chrome.runtime.getManifest());
  expect([...(m.permissions ?? [])].sort()).toEqual(['activeTab', 'alarms', 'contextMenus', 'declarativeNetRequest', 'scripting', 'storage']);
  expect(m.optional_host_permissions).toEqual(['<all_urls>']);
  expect((m as { optional_permissions?: string[] }).optional_permissions).toBeUndefined();
  expect(m.host_permissions ?? []).toEqual([]);
  const enabled = await extPage.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets());
  expect(enabled).not.toContain('e2e-test');
});

test('basic mode blocks without host permissions; no apply errors', async ({ context, mock: proxy, extPage }) => {
  const page = await context.newPage();
  await page.goto('http://news.test/news.html');
  await expect(page.locator('body')).toHaveAttribute('data-ads-blocked', '1');
  expect(blockedRequest(proxy.requests, 'pagead2.googlesyndication.com')).toBe(true);
  const status = await extPage.evaluate(async () => (await chrome.storage.local.get('applyStatus')).applyStatus as { ok: boolean; errors: string[] });
  expect(status.errors).toEqual([]);
  const scripts = await extPage.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  expect(scripts).toEqual([]);
});

test('optimal without granted access degrades to basic and reports missing access', async ({ context, extPage }) => {
  await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'optimal' });
  const page = await context.newPage();
  await page.goto('http://news.test/news.html');
  // Without host permission or activeTab the extension cannot see tab URLs (by design), so the
  // popup's data source is queried directly with the URL the popup would get via activeTab.
  const info = await sendMessage<{ mode: string; hasHostAccess: boolean }>(extPage, { type: 'site:get', tabId: -1, url: 'http://news.test/news.html' });
  expect(info).toMatchObject({ mode: 'optimal', hasHostAccess: false });
  // cosmetic filtering cannot run without access: the generic ad slot stays visible
  expect(await page.locator('#specific-ad').evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
  const status = await extPage.evaluate(async () => (await chrome.storage.local.get('applyStatus')).applyStatus as { ok: boolean });
  expect(status.ok).toBe(true);
  // M6 needs host access – parameters stay in the URL here (documented limitation, A11).
  await page.goto('http://news.test/landing.html?utm_source=x&id=1');
  await expect(page.locator('#url')).toContainText('utm_source=x');
});

test('settings page shows the welcome card; quick-fix channel is configured but off by default (opt-in)', async ({ extPage }) => {
  await extPage.reload();
  await expect(extPage.locator('#welcome')).toBeVisible();
  await expect(extPage.locator('#qf-unavailable')).toBeHidden();
  await expect(extPage.locator('#qf-controls')).toBeVisible();
  await expect(extPage.locator('#qf-enabled')).not.toBeChecked();
  expect(await extPage.evaluate(async () => (await chrome.permissions.getAll()).origins ?? [])).toEqual([]);
});
