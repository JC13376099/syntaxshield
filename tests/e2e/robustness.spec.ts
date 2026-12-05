// SPDX-License-Identifier: GPL-3.0-or-later
// Regression tests from the code review of 2026-12-05:
// - expired quick-fix network rules are removed by the alarm, not only at the next settings change;
// - a settings lock (M19) also blocks settings arriving via sync (M20);
// - the settings page changes only the site it is asked to, not a stale copy of all sites;
// - a domain rule beyond the limit is refused with a message instead of being dropped.
import { expect } from '@playwright/test';
import { makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');

const quickfixRules = (page: import('@playwright/test').Page) =>
  page.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter((r) => r.id >= 200_000 && r.id <= 249_999).map((r) => JSON.stringify(r.condition)));

test('expired quick-fix rules are dropped by the alarm (M12)', async ({ extPage }) => {
  // A valid, already downloaded fix (lastCheck now, so the alarm does not fetch).
  const now = Date.now();
  await extPage.evaluate((t) => chrome.storage.local.set({
    quickfix: { version: 5, expires: new Date(t + 3_600_000).toISOString(), lines: ['||qf-expire.test^'], lastCheck: new Date(t).toISOString(), lastError: null },
  }), now);
  await sendMessage(extPage, { type: 'settings:update', patch: { quickfixEnabled: true } });
  await expect.poll(() => quickfixRules(extPage)).toEqual([expect.stringContaining('qf-expire.test')]);

  // The file expires; the server publishes nothing newer. The next alarm must remove the rules.
  await extPage.evaluate((t) => chrome.storage.local.get('quickfix').then((r) =>
    chrome.storage.local.set({ quickfix: { ...(r.quickfix as object), expires: new Date(t - 1000).toISOString() } })), Date.now());
  expect(await sendMessage(extPage, { type: 'test:alarm', name: 'quickfix' })).toEqual({ ok: true });
  await expect.poll(() => quickfixRules(extPage)).toEqual([]);
});

test('a settings lock also blocks settings from another device via sync (M19/M20)', async ({ extPage }) => {
  await sendMessage(extPage, { type: 'settings:update', patch: { hostModes: { 'mine.test': 'off' } } });
  await extPage.evaluate(() => chrome.storage.local.set({ 'test:managedPolicy': { lockSettings: true } }));
  await extPage.evaluate(() =>
    chrome.storage.sync.set({
      'ss:0': JSON.stringify({ defaultMode: 'basic', hostModes: { 'remote.test': 'off' }, enabledLists: ['easylist'], subscriptions: [], domainRules: [], quickfixEnabled: false }),
      'ss:meta': { v: 1, rev: Date.now() + 60_000, device: 'other-device', chunks: 1 },
    }),
  );
  // Give the sync listener time to run; the local settings must stay as they are.
  await extPage.waitForTimeout(1500);
  const { settings } = await sendMessage<{ settings: { hostModes: Record<string, string> } }>(extPage, { type: 'settings:get' });
  expect(settings.hostModes).toEqual({ 'mine.test': 'off' });
});

test('settings page: adding an exception keeps a site mode set elsewhere meanwhile', async ({ extPage }) => {
  // The page is open; another view (popup/context menu) pauses a site afterwards.
  await sendMessage(extPage, { type: 'site:setMode', host: 'elsewhere.test', mode: 'off' });
  await extPage.locator('#exception-host').fill('here.test');
  await extPage.locator('#exception-host').press('Enter');
  await expect.poll(async () => (await sendMessage<{ settings: { hostModes: Record<string, string> } }>(extPage, { type: 'settings:get' })).settings.hostModes)
    .toEqual({ 'elsewhere.test': 'off', 'here.test': 'off' });
});

test('domain rules: a new rule beyond the limit is refused, not dropped silently (M18)', async ({ extPage }) => {
  const domainRules = Array.from({ length: 1000 }, (_, i) => ({ domain: `d${i}.example`, site: null, action: 'block' }));
  await sendMessage(extPage, { type: 'settings:update', patch: { domainRules } });
  const count = async () => (await sendMessage<{ settings: { domainRules: unknown[] } }>(extPage, { type: 'settings:get' })).settings.domainRules.length;
  expect(await count()).toBe(1000);
  expect(await sendMessage(extPage, { type: 'domainrule:choose', domain: 'new.example', site: 'news.test', choice: 'block-all' }))
    .toEqual({ ok: false, reason: 'limit' });
  expect(await count()).toBe(1000);
  // Changing an existing rule stays possible at the limit.
  const r = await sendMessage<{ ok: boolean }>(extPage, { type: 'domainrule:choose', domain: 'd5.example', site: 'news.test', choice: 'allow-all' });
  expect(r.ok).toBe(true);
  expect(await count()).toBe(1000);
});
