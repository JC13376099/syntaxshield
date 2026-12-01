// SPDX-License-Identifier: GPL-3.0-or-later
// M21 anti-adblock hint, S2 cookie banner list (hide only), S3 "page is broken".
import { expect, type Page } from '@playwright/test';
import { makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');
const tabIdOf = (extPage: Page, pattern: string) => extPage.evaluate(async (p) => (await chrome.tabs.query({ url: p }))[0]!.id!, pattern);

test('anti-adblock overlay is detected and the popup offers actions without guarantees (M21)', async ({ context, extId, extPage }) => {
  await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'optimal' });
  const page = await context.newPage();
  await page.goto('http://news.test/antiadblock-overlay.html');
  await expect(page.locator('#aab-wall')).toBeVisible();
  const tabId = await tabIdOf(extPage, 'http://news.test/*');
  const site = (url: string) => sendMessage<{ antiAdblock: boolean }>(extPage, { type: 'site:get', tabId, url });
  await expect.poll(async () => (await site('http://news.test/antiadblock-overlay.html')).antiAdblock).toBe(true);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
  await expect(popup.locator('#anti-adblock')).toBeVisible();
  await expect(popup.locator('#anti-adblock')).toContainText('Garantie');
  await expect(popup.locator('#aab-raise')).toBeVisible();
  // a normal page clears the hint
  await page.goto('http://news.test/news.html');
  await expect.poll(async () => (await site('http://news.test/news.html')).antiAdblock).toBe(false);
  // the own rule group is active
  expect(await extPage.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).toContain('video-antiadblock');
});

test('cookie banner list hides the banner in optimal mode and never clicks (S2)', async ({ context, extPage }) => {
  const { settings } = await sendMessage<{ settings: { enabledLists: string[] } }>(extPage, { type: 'settings:get' });
  await sendMessage(extPage, { type: 'settings:update', patch: { enabledLists: [...settings.enabledLists, 'easylist-cookie'] } });
  await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'optimal' });
  const page = await context.newPage();
  await page.goto('http://news.test/cookie.html');
  await expect.poll(() => page.locator('#CookieConsentContainer').evaluate((el) => getComputedStyle(el).display)).toBe('none');
  await page.waitForTimeout(500);
  expect(await page.locator('body').getAttribute('data-accepted')).toBeNull();
});

test('"page is broken" lowers the mode one step and offers no automatic report (S3)', async ({ context, extId, extPage }) => {
  await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'complete' });
  const page = await context.newPage();
  await page.goto('http://news.test/news.html');
  const tabId = await tabIdOf(extPage, 'http://news.test/*');
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
  await popup.locator('#broken').click();
  await expect(popup.locator('#broken-result')).toContainText('Optimal');
  const { settings } = await sendMessage<{ settings: { hostModes: Record<string, string> } }>(extPage, { type: 'settings:get' });
  expect(settings.hostModes['news.test']).toBe('optimal');
  // pre-filled report link (package.json bugs.url): only offered, nothing is sent automatically
  const link = popup.locator('#report-link');
  await expect(link).toBeVisible();
  const href = new URL((await link.getAttribute('href'))!);
  expect(href.origin + href.pathname).toBe('https://github.com/JC13376099/syntaxshield/issues/new');
  expect(href.searchParams.get('title')).toBe('Seite kaputt: news.test');
  expect(href.searchParams.get('body')).not.toContain('news.html');
  const r = await sendMessage<{ after: string }>(extPage, { type: 'site:broken', tabId, url: 'http://news.test/news.html' });
  expect(r.after).toBe('basic');
});
