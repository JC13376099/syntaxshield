// SPDX-License-Identifier: GPL-3.0-or-later
// M17 (context menu, eraser, pause), M18 (domain rules per site) and S1 (tracker overview).
// Context menus cannot be clicked by automation; the E2E build exposes the same handler via the
// "test:menu" message (FEATURES.e2eHooks).
import { expect, type Page } from '@playwright/test';
import { blockedRequest, makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');
const NEWS = 'http://news.test/news.html';

async function tabIdOf(extPage: Page, pattern: string): Promise<number> {
  return extPage.evaluate(async (p) => (await chrome.tabs.query({ url: p }))[0]!.id!, pattern);
}

async function loadImage(page: Page, url: string): Promise<void> {
  await page.evaluate((u) => {
    const img = document.createElement('img');
    img.src = u;
    document.body.append(img);
  }, url);
  await page.waitForTimeout(300);
}

test.describe('context menu (M17)', () => {
  test('"Element entfernen" removes until reload, saves no rule', async ({ context, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    await sendMessage(extPage, { type: 'test:menu', menuItemId: 'ss-erase', tabId: await tabIdOf(extPage, 'http://news.test/*') });
    await page.waitForSelector('syntaxshield-picker', { state: 'attached' });
    await page.locator('#specific-ad').click();
    await expect(page.locator('#specific-ad')).toHaveCount(0);
    await page.keyboard.press('Escape');
    const { settings } = await sendMessage<{ settings: { customFilters: string } }>(extPage, { type: 'settings:get' });
    expect(settings.customFilters).toBe('');
    await page.reload();
    await expect(page.locator('#specific-ad')).toHaveCount(1);
  });

  test('"Element blockieren" starts the picker', async ({ context, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    await sendMessage(extPage, { type: 'test:menu', menuItemId: 'ss-block', tabId: await tabIdOf(extPage, 'http://news.test/*') });
    await page.waitForSelector('syntaxshield-picker', { state: 'attached' });
  });

  test('"Diese Website pausieren" turns protection off for the site and reloads', async ({ context, mock: proxy, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    proxy.requests.length = 0;
    await sendMessage(extPage, { type: 'test:menu', menuItemId: 'ss-pause', tabId: await tabIdOf(extPage, 'http://news.test/*') });
    await expect.poll(() => proxy.requests.some((r) => r.includes('pagead2.googlesyndication.com'))).toBe(true);
    const { settings } = await sendMessage<{ settings: { hostModes: Record<string, string> } }>(extPage, { type: 'settings:get' });
    expect(settings.hostModes['news.test']).toBe('off');
  });
});

test.describe('domain rules (M18) and tracker overview (S1)', () => {
  test('block on this site only vs. everywhere; allow overrides lists', async ({ context, mock: proxy, extPage }) => {
    await sendMessage(extPage, { type: 'domainrule:choose', domain: 'cdn-x.test', site: 'news.test', choice: 'block-site' });
    const news = await context.newPage();
    await news.goto(NEWS);
    await loadImage(news, 'http://cdn-x.test/a.gif');
    const other = await context.newPage();
    await other.goto('http://other.test/news.html');
    await loadImage(other, 'http://cdn-x.test/b.gif');
    expect(blockedRequest(proxy.requests, 'cdn-x.test/a.gif')).toBe(true);
    expect(proxy.requests.some((r) => r.includes('cdn-x.test/b.gif'))).toBe(true);

    await sendMessage(extPage, { type: 'domainrule:choose', domain: 'cdn-x.test', site: 'news.test', choice: 'block-all' });
    await loadImage(other, 'http://cdn-x.test/c.gif');
    expect(blockedRequest(proxy.requests, 'cdn-x.test/c.gif')).toBe(true);

    // allow a domain the lists block, on this site only
    await sendMessage(extPage, { type: 'domainrule:choose', domain: 'pagead2.googlesyndication.com', site: 'news.test', choice: 'allow-site' });
    await news.reload();
    await expect(news.locator('body')).toHaveAttribute('data-ads-loaded', '1');

    // settings page lists both rules; each is deletable
    await extPage.reload();
    await expect(extPage.locator('#domainrule-table tbody tr')).toHaveCount(2);
    await sendMessage(extPage, { type: 'domainrule:remove', domain: 'pagead2.googlesyndication.com', site: 'news.test' });
    await extPage.reload();
    await expect(extPage.locator('#domainrule-table tbody tr')).toHaveCount(1);
    await news.reload();
    await expect(news.locator('body')).toHaveAttribute('data-ads-blocked', '1');
  });

  test('popup overview lists third-party domains with blocked status and sets a rule', async ({ context, extId, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    await expect(page.locator('body')).toHaveAttribute('data-ads-blocked', '1');
    const tabId = await tabIdOf(extPage, 'http://news.test/*');
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
    await popup.locator('#overview summary').click();
    const row = popup.locator('#overview-list li', { hasText: 'pagead2.googlesyndication.com' });
    await expect(row).toContainText('blockiert');
    await expect(popup.locator('#overview-list li', { hasText: 'www.google-analytics.com' })).toContainText('blockiert');
    await row.locator('select').selectOption('allow-site');
    await expect.poll(async () => (await sendMessage<{ settings: { domainRules: unknown[] } }>(extPage, { type: 'settings:get' })).settings.domainRules).toEqual([
      { domain: 'pagead2.googlesyndication.com', site: 'news.test', action: 'allow' },
    ]);
  });
});
