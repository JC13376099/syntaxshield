// SPDX-License-Identifier: GPL-3.0-or-later
// M16 acceptance: a test list is loaded via URL, parsed and takes effect; invalid rules and foreign
// scriptlets appear in the list report; the capacity limit is reported cleanly.
import { expect } from '@playwright/test';
import { blockedRequest, makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');
const LIST = 'http://lists.test/test-list.txt';

interface SubView {
  url: string;
  title: string | null;
  error: string | null;
  report: { accepted: number; dropped: number; rejectedScriptlets: string[]; droppedByReason: Record<string, number> } | null;
  active: { rules: number; truncated: number };
}

test('subscribe: list loads, takes effect, report shows dropped rules and foreign scriptlets', async ({ context, mock: proxy, extPage }) => {
  const add = await sendMessage<{ ok: boolean }>(extPage, { type: 'subs:add', url: LIST });
  expect(add.ok).toBe(true);
  const [sub] = await sendMessage<SubView[]>(extPage, { type: 'subs:get' });
  expect(sub).toMatchObject({ url: LIST, title: 'E2E Abo-Liste', error: null, active: { rules: 1, truncated: 0, skipped: 0 } });
  expect(sub!.report!.accepted).toBe(3);
  expect(sub!.report!.rejectedScriptlets).toHaveLength(3);
  expect(sub!.report!.rejectedScriptlets.join('\n')).toContain('+js(acs, eval)');

  // network rule from the list blocks
  const page = await context.newPage();
  await page.goto('http://news.test/news.html');
  await page.evaluate(() => {
    const img = document.createElement('img');
    img.src = 'http://sub-blocked.test/pixel.gif';
    document.body.append(img);
  });
  await page.waitForTimeout(300);
  expect(blockedRequest(proxy.requests, 'sub-blocked.test')).toBe(true);

  // cosmetic rule from the list applies in mode optimal
  await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'optimal' });
  await page.reload();
  await expect.poll(() => page.locator('#specific-ad').evaluate((el) => getComputedStyle(el).display)).toBe('none');

  // settings page shows the subscription and its report
  await extPage.reload();
  await expect(extPage.locator('#sub-items > li')).toHaveCount(1);
  await expect(extPage.locator('#sub-items > li')).toContainText('E2E Abo-Liste');
  await expect(extPage.locator('#sub-capacity')).toContainText('30000');
});

test('refresh is limited to once per day; removing drops rules and data', async ({ extPage }) => {
  await sendMessage(extPage, { type: 'subs:add', url: LIST });
  const r = await sendMessage<{ result: string }>(extPage, { type: 'subs:refresh', url: LIST });
  expect(r.result).toBe('not-due');
  await sendMessage(extPage, { type: 'subs:remove', url: LIST });
  const rules = await extPage.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
  expect(rules.filter((x) => x.id >= 400_000)).toEqual([]);
  const data = await extPage.evaluate(async () => (await chrome.storage.local.get('subscriptionData')).subscriptionData as Record<string, unknown>);
  expect(Object.keys(data)).toEqual([]);
});

test('https only: plain http list URLs on real hosts are rejected', async ({ extPage }) => {
  const r = await sendMessage<{ ok: boolean; reason: string }>(extPage, { type: 'subs:add', url: 'http://example.org/list.txt' });
  expect(r).toEqual({ ok: false, reason: 'https' });
});

test('capacity limit is reported cleanly instead of failing', async ({ extPage }) => {
  const big = 'http://lists.test/generated/big-list.txt?n=31000';
  const add = await sendMessage<{ ok: boolean }>(extPage, { type: 'subs:add', url: big });
  expect(add.ok).toBe(true);
  const [sub] = await sendMessage<SubView[]>(extPage, { type: 'subs:get' });
  expect(sub!.active.truncated).toBeGreaterThan(0);
  expect(sub!.active.rules + sub!.active.truncated).toBe(31000);
  const status = await extPage.evaluate(async () => (await chrome.storage.local.get('applyStatus')).applyStatus as { ok: boolean; dynamicRules: number; dynamicLimit: number });
  expect(status.ok).toBe(true);
  expect(status.dynamicRules).toBeLessThanOrEqual(status.dynamicLimit);
  await extPage.reload();
  await expect(extPage.locator('#sub-items [role="alert"]')).toContainText(String(sub!.active.truncated));
});

test('full extension storage: the list stays subscribed with a clear error, nothing else breaks', async ({ extPage }) => {
  // Chrome allows 10 MB in storage.local; a large real list takes 2–4 MB. Measure what the test list
  // needs, then fill the storage so that only half of that is left.
  await sendMessage(extPage, { type: 'subs:add', url: LIST });
  const need = await extPage.evaluate(() => chrome.storage.local.getBytesInUse('subscriptionData'));
  await sendMessage(extPage, { type: 'subs:remove', url: LIST });
  const free = await extPage.evaluate(async () => chrome.storage.local.QUOTA_BYTES - (await chrome.storage.local.getBytesInUse(null)));
  await extPage.evaluate((n) => chrome.storage.local.set({ 'test:filler': 'x'.repeat(n) }), free - Math.floor(need / 2));
  expect(await sendMessage(extPage, { type: 'subs:add', url: LIST })).toEqual({ ok: false, reason: 'storage' });
  const [sub] = await sendMessage<SubView[]>(extPage, { type: 'subs:get' });
  expect(sub).toMatchObject({ url: LIST, error: 'not enough extension storage for this list' });
  await extPage.reload();
  await expect(extPage.locator('#sub-items')).toContainText(/Speicherplatz|storage/);
  // after freeing space the extension works normally again
  await extPage.evaluate(() => chrome.storage.local.remove('test:filler'));
  const status = await sendMessage<{ ok: boolean }>(extPage, { type: 'settings:update', patch: { customFilters: '||after-full.test^' } });
  expect(status.ok).toBe(true);
});
