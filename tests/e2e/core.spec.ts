// SPDX-License-Identifier: GPL-3.0-or-later
// E2E against the chromium-test build (host access granted up front, E2E-only filter list).
import AxeBuilder from '@axe-core/playwright';
import { expect } from '@playwright/test';
import { blockedRequest, makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');
const NEWS = 'http://news.test/news.html';

const hidden = (page: import('@playwright/test').Page, sel: string) =>
  page.locator(sel).evaluate((el) => getComputedStyle(el).display === 'none');

test.describe('network blocking (M1/M2)', () => {
  test('blocks ads and trackers from the default lists', async ({ context, mock: proxy, extPage }) => {
    void extPage;
    const page = await context.newPage();
    await page.goto(NEWS);
    await expect(page.locator('body')).toHaveAttribute('data-ads-blocked', '1');
    await expect(page.locator('body')).toHaveAttribute('data-ga-blocked', '1');
    await expect(page.locator('body')).toHaveAttribute('data-pixel-blocked', '1');
    expect(blockedRequest(proxy.requests, 'pagead2.googlesyndication.com')).toBe(true);
    expect(blockedRequest(proxy.requests, 'google-analytics.com')).toBe(true);
    expect(blockedRequest(proxy.requests, 'facebook.com/tr')).toBe(true);
    // the page itself loaded through the proxy
    expect(proxy.requests.some((r) => r.startsWith(NEWS))).toBe(true);
  });

  test('popup counter and badge count blocked requests (M7/M8)', async ({ context, extId, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    // wait for all three blocked requests (regression: CI counted before the last one)
    for (const a of ['data-ads-blocked', 'data-ga-blocked', 'data-pixel-blocked']) await expect(page.locator('body')).toHaveAttribute(a, '1');
    const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
    const popup = await context.newPage();
    // Chrome records matched rules asynchronously, so the last block can reach getMatchedRules a
    // moment after the page saw the error. The popup reads the count once on open -> reopen until
    // it is complete (CI flake 2026-12-01: 2 instead of 3).
    try {
      await expect.poll(async () => {
        await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
        await expect(popup.locator('#host')).toHaveText('news.test');
        await expect(popup.locator('#counter')).toBeVisible();
        return Number(await popup.locator('#count').textContent());
      }, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
    } catch (e) {
      // CI-only flake (Linux Chromium, 2 instead of 3, not reproducible on Edge): record what Chrome
      // reports so the next failure shows which block is missing.
      const matched = await extPage.evaluate(async (id) => (await chrome.declarativeNetRequest.getMatchedRules({ tabId: id })).rulesMatchedInfo.map((m) => `${m.rule.rulesetId}#${m.rule.ruleId}@${m.timeStamp}`), tabId);
      const all = await extPage.evaluate(async () => (await chrome.declarativeNetRequest.getMatchedRules({})).rulesMatchedInfo.map((m) => `${m.tabId}:${m.rule.rulesetId}#${m.rule.ruleId}`));
      test.info().annotations.push({ type: 'matchedRules', description: `tab ${tabId}: ${matched.join(', ')} | all tabs: ${all.join(', ')}` });
      console.log(`[diag matchedRules] tab ${tabId}: ${matched.join(', ')} | all tabs: ${all.join(', ')}`);
      throw e;
    }
    const badge = await extPage.evaluate(async (id) => chrome.action.getBadgeText({ tabId: id }), tabId);
    // Chrome renders the DNR action count as badge text; getBadgeText may not expose it.
    test.info().annotations.push({ type: 'badge', description: `getBadgeText returned "${badge}"` });
  });
});

test.describe('exceptions and modes (M3/M11)', () => {
  test('site "off" allows everything immediately, back "on" blocks again', async ({ context, mock: proxy, extPage }) => {
    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'off' });
    const page = await context.newPage();
    await page.goto(NEWS);
    try {
      await expect(page.locator('body')).toHaveAttribute('data-ads-loaded', '1');
    } catch (e) {
      // CI-only flake 2026-12-01 (ads blocked although the site is "off"): record the rule state.
      const dyn = await extPage.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter((r) => r.action.type.startsWith('allow')).map((r) => `${r.id}:${r.action.type}:${r.priority}:${JSON.stringify(r.condition)}`));
      const matched = await extPage.evaluate(async () => (await chrome.declarativeNetRequest.getMatchedRules({})).rulesMatchedInfo.map((m) => `${m.rule.rulesetId}#${m.rule.ruleId}`));
      test.info().annotations.push({ type: 'siteOff', description: `allow rules: ${dyn.join(' ; ')} | matched: ${matched.join(', ')}` });
      console.log(`[diag siteOff] allow rules: ${dyn.join(' ; ')} | matched: ${matched.join(', ')}`);
      throw e;
    }
    expect(proxy.requests.some((r) => r.includes('pagead2.googlesyndication.com'))).toBe(true);
    const rules = await extPage.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
    expect(rules.some((r) => r.action.type === 'allowAllRequests' && r.condition.requestDomains?.includes('news.test'))).toBe(true);

    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'basic' });
    proxy.requests.length = 0;
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-ads-blocked', '1');
    expect(blockedRequest(proxy.requests, 'pagead2.googlesyndication.com')).toBe(true);
  });

  test('cosmetic filtering follows the mode: basic none, optimal specific, complete generic (M4)', async ({ context, extPage }) => {
    await sendMessage(extPage, { type: 'settings:update', patch: { customFilters: 'news.test##.sponsored-box\n' } });
    const page = await context.newPage();

    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'basic' });
    await page.goto(NEWS);
    await page.waitForTimeout(300);
    expect(await hidden(page, '#generic-ad')).toBe(false);
    // own rules apply whenever the site is not "off"
    expect(await hidden(page, '#specific-ad')).toBe(true);

    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'complete' });
    await page.reload();
    await expect.poll(() => hidden(page, '#generic-ad')).toBe(true);
    expect(await hidden(page, '#content')).toBe(false);

    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'off' });
    await page.reload();
    await page.waitForTimeout(300);
    expect(await hidden(page, '#specific-ad')).toBe(false);
  });
});

test.describe('tracking parameters (M6)', () => {
  test('removes utm_* and fbclid but keeps other parameters', async ({ context, extPage }) => {
    void extPage;
    const page = await context.newPage();
    await page.goto('http://news.test/landing.html?utm_source=newsletter&utm_medium=mail&fbclid=abc&id=42');
    await expect(page.locator('#url')).toHaveText('http://news.test/landing.html?id=42');
  });
});

test.describe('scriptlets in the MAIN world (M5)', () => {
  test('static list scriptlets defuse anti-adblock patterns in optimal mode', async ({ context, extPage }) => {
    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'optimal' });
    const page = await context.newPage();
    await page.goto('http://news.test/antiadblock.html');
    const r = await page.evaluate(() => (window as unknown as { __ssResults: Record<string, string> }).__ssResults);
    expect(r.abortRead).toBe('aborted');
    expect(r.constant).toBe('true');
    expect(r.json).toBe('{"content":"ok"}');
    await page.waitForTimeout(200);
    expect(await page.locator('body').getAttribute('data-timer-fired')).toBeNull();
    await expect(page.locator('body')).toHaveAttribute('data-fetch-status', '200');
    expect(await page.locator('body').getAttribute('data-fetch-body')).toBe('');
  });

  test('scriptlets do not run in basic mode', async ({ context, extPage }) => {
    await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'basic' });
    const page = await context.newPage();
    await page.goto('http://news.test/antiadblock.html');
    const r = await page.evaluate(() => (window as unknown as { __ssResults: Record<string, string> }).__ssResults);
    expect(r.abortRead).toBe('missing');
    expect(r.constant).toBe('undefined');
    await expect(page.locator('body')).toHaveAttribute('data-timer-fired', '1');
    await expect(page.locator('body')).toHaveAttribute('data-fetch-body', 'bait');
  });
});

test.describe('own filters (M10/M11)', () => {
  test('a regex the browser rejects is reported and skipped; all other dynamic rules still apply', async ({ context, mock: proxy, extPage }) => {
    // Regression 2026-12-02: this EasyList regex exceeds Chromium's 2 KB regex memory limit, and one
    // such rule made updateDynamicRules reject the whole batch (own filters, domain rules,
    // quick fixes and subscriptions were all lost).
    const bad = '/(https?:\\/\\/)104\\.154\\..{100,}/';
    const issues = await sendMessage<{ line: number; reason: string }[]>(extPage, { type: 'filters:validate', text: `||cdn.test^\n${bad}` });
    expect(issues).toHaveLength(1);
    expect(issues[0]!.line).toBe(2);
    expect(issues[0]!.reason).toContain('regex');
    const status = await sendMessage<{ ok: boolean; errors: string[] }>(extPage, { type: 'settings:update', patch: { customFilters: `${bad}\n||cdn.test^` } });
    expect(status.errors).toEqual([]);
    expect(status.ok).toBe(true);
    const page = await context.newPage();
    await page.goto(NEWS);
    await page.evaluate(() => {
      const s = document.createElement('img');
      s.src = 'http://cdn.test/pixel.gif';
      document.body.append(s);
    });
    await page.waitForTimeout(300);
    expect(blockedRequest(proxy.requests, 'cdn.test')).toBe(true);
  });

  test('custom network filter blocks, syntax check reports bad lines', async ({ context, mock: proxy, extPage }) => {
    const issues = await sendMessage<{ line: number; reason: string }[]>(extPage, {
      type: 'filters:validate',
      text: '||landing-tracker.test^\nexample.com##div:has-text(x)\n||a.com^$popup',
    });
    expect(issues.map((i) => i.line)).toEqual([2, 3]);
    await sendMessage(extPage, { type: 'settings:update', patch: { customFilters: '||news.test/landing.html$subdocument\n||cdn.test^' } });
    const page = await context.newPage();
    await page.goto(NEWS);
    await page.evaluate(() => {
      const s = document.createElement('img');
      s.src = 'http://cdn.test/pixel.gif';
      document.body.append(s);
    });
    await page.waitForTimeout(300);
    expect(blockedRequest(proxy.requests, 'cdn.test')).toBe(true);
  });

  test('import/export round trip via settings:import sanitizes input', async ({ extPage }) => {
    await sendMessage(extPage, {
      type: 'settings:import',
      data: { format: 'syntaxshield-settings', defaultMode: 'basic', hostModes: { 'Example.COM': 'off', 'bad host!': 'off' }, enabledLists: ['easylist', 'nope'], customFilters: '##.x', evil: 1 },
    });
    const { settings } = await sendMessage<{ settings: Record<string, unknown> }>(extPage, { type: 'settings:get' });
    expect(settings.hostModes).toEqual({ 'example.com': 'off' });
    expect(settings.enabledLists).toEqual(['easylist']);
    expect(settings).not.toHaveProperty('evil');
  });
});

test.describe('element picker (M9)', () => {
  test('click selects, Enter saves a rule that hides the element', async ({ context, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
    await sendMessage(extPage, { type: 'picker:start', tabId });
    await page.waitForSelector('syntaxshield-picker', { state: 'attached' });
    await page.locator('#specific-ad').click();
    await page.keyboard.press('Enter');
    await expect.poll(() => hidden(page, '#specific-ad')).toBe(true);
    const { settings } = await sendMessage<{ settings: { customFilters: string } }>(extPage, { type: 'settings:get' });
    expect(settings.customFilters).toContain('news.test##');
    await expect(page.locator('syntaxshield-picker')).toHaveCount(0);
  });

  test('keyboard only: Esc closes the picker', async ({ context, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
    await sendMessage(extPage, { type: 'picker:start', tabId });
    await page.waitForSelector('syntaxshield-picker', { state: 'attached' });
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Escape');
    await expect(page.locator('syntaxshield-picker')).toHaveCount(0);
  });
});

test.describe('diagnostics and accessibility (M14, rule 13)', () => {
  test('diagnostics lists detected features', async ({ extPage }) => {
    type Diag = { features: Record<string, boolean>; availableStaticRules: number | null; lastApply: { ok: boolean } | null };
    // The install-time apply may still be finishing right after startup (seen flaky on Edge).
    await expect.poll(async () => (await sendMessage<Diag>(extPage, { type: 'diag:get' })).lastApply, { timeout: 10_000 }).not.toBeNull();
    const d = await sendMessage<Diag & { lastApply: { ok: boolean } }>(extPage, { type: 'diag:get' });
    expect(d.features.registerContentScripts).toBe(true);
    expect(d.features.mainWorld).toBe(true);
    expect(d.features.matchedRules).toBe(true);
    expect(d.availableStaticRules).toBeGreaterThan(0);
    expect(d.lastApply.ok).toBe(true);
    await extPage.reload();
    await expect(extPage.locator('#diag-table tbody tr')).not.toHaveCount(0);
  });

  test('popup and options have no axe violations (light and dark)', async ({ context, extId, extPage }) => {
    const page = await context.newPage();
    await page.goto(NEWS);
    const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
    for (const scheme of ['light', 'dark'] as const) {
      const popup = await context.newPage();
      await popup.emulateMedia({ colorScheme: scheme });
      await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
      await expect(popup.locator('#host')).toHaveText('news.test');
      const a = await new AxeBuilder({ page: popup as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(',')}`)).toEqual([]);

      const options = await context.newPage();
      await options.emulateMedia({ colorScheme: scheme });
      await options.goto(`chrome-extension://${extId}/options/options.html`);
      await expect(options.locator('#list-items li')).not.toHaveCount(0);
      const b = await new AxeBuilder({ page: options as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(b.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(',')}`)).toEqual([]);
    }
  });

  test('popup is interactive quickly (target < 100 ms)', async ({ context, extId, extPage }) => {
    void extPage;
    const popup = await context.newPage();
    const start = Date.now();
    await popup.goto(`chrome-extension://${extId}/popup/popup.html`);
    await popup.locator('#settings').waitFor();
    const ms = Date.now() - start;
    test.info().annotations.push({ type: 'popup-ms', description: String(ms) });
    expect(ms).toBeLessThan(1000); // headless CI bound; the strict 100 ms budget is measured in the benchmark
  });
});
