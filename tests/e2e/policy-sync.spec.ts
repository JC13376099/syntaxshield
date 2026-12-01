// SPDX-License-Identifier: GPL-3.0-or-later
// M19 acceptance: a test policy locks the settings verifiably.
// M20: settings are written to storage.sync, a newer copy from another device is applied,
//      quota errors fall back to local storage without breaking anything.
// The E2E build injects the policy via storage.local "test:managedPolicy" (same code path as
// storage.managed after reading); a real managed-storage check is in docs/admin.md.
import { expect } from '@playwright/test';
import { makeTest, sendMessage } from './fixtures';

const test = makeTest('dist/chromium-test');

test('test policy locks settings, enforces lists/exceptions/mode, and can be lifted', async ({ context, extId, extPage }) => {
  await extPage.evaluate(() =>
    chrome.storage.local.set({ 'test:managedPolicy': { lockSettings: true, exceptions: ['locked.test'], enforcedLists: ['fanboy-annoyance'], defaultMode: 'optimal', disableSubscriptions: true } }),
  );
  await expect.poll(() => extPage.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).toContain('fanboy-annoyance');
  const dyn = await extPage.evaluate(() => chrome.declarativeNetRequest.getDynamicRules());
  expect(dyn.some((r) => r.action.type === 'allowAllRequests' && r.condition.requestDomains?.includes('locked.test'))).toBe(true);

  // every write is rejected
  expect(await sendMessage(extPage, { type: 'settings:update', patch: { customFilters: '||x.example^' } })).toEqual({ ok: false, error: 'locked' });
  expect(await sendMessage(extPage, { type: 'site:setMode', host: 'news.test', mode: 'off' })).toEqual({ ok: false, error: 'locked' });
  expect(await sendMessage(extPage, { type: 'subs:add', url: 'http://lists.test/test-list.txt' })).toEqual({ ok: false, error: 'locked' });

  // settings page is read-only except export
  await extPage.reload();
  await expect(extPage.locator('#managed-banner')).toBeVisible();
  await expect(extPage.locator('#custom-filters')).toBeDisabled();
  await expect(extPage.locator('input[name="defaultMode"][value="optimal"]')).toBeChecked();
  await expect(extPage.locator('#list-fanboy-annoyance')).toBeChecked();
  await expect(extPage.locator('#export')).toBeEnabled();

  // popup is read-only
  const page = await context.newPage();
  await page.goto('http://news.test/news.html');
  const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
  await expect(popup.locator('#managed')).toBeVisible();
  await expect(popup.locator('#toggle')).toBeDisabled();

  // lifting the policy restores the user's settings
  await extPage.evaluate(() => chrome.storage.local.remove('test:managedPolicy'));
  await expect.poll(() => extPage.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).not.toContain('fanboy-annoyance');
  const r = await sendMessage<{ ok: boolean }>(extPage, { type: 'settings:update', patch: { customFilters: '||x.example^' } });
  expect((r as unknown as { ok?: boolean }).ok).not.toBe(false);
});

test('sync: changes are pushed; a newer copy from another device is applied, own filters stay local', async ({ extPage }) => {
  await sendMessage(extPage, { type: 'settings:update', patch: { customFilters: '||mine.test^', hostModes: { 'a.test': 'off' } } });
  const pushed = await extPage.evaluate(() => chrome.storage.sync.get(null));
  expect(pushed['ss:meta']).toBeTruthy();
  expect(String(pushed['ss:0'])).toContain('a.test');
  expect(JSON.stringify(pushed)).not.toContain('mine.test');

  // another device writes a newer revision
  await extPage.evaluate(() =>
    chrome.storage.sync.set({
      'ss:0': JSON.stringify({ defaultMode: 'basic', hostModes: { 'remote.test': 'off' }, enabledLists: ['easylist'], subscriptions: [], domainRules: [], quickfixEnabled: false }),
      'ss:meta': { v: 1, rev: Date.now() + 60_000, device: 'other-device', chunks: 1 },
    }),
  );
  await expect.poll(async () => (await sendMessage<{ settings: { hostModes: Record<string, string> } }>(extPage, { type: 'settings:get' })).settings.hostModes).toEqual({ 'remote.test': 'off' });
  const { settings } = await sendMessage<{ settings: { customFilters: string; enabledLists: string[] } }>(extPage, { type: 'settings:get' });
  expect(settings.customFilters).toBe('||mine.test^');
  expect(settings.enabledLists).toEqual(['easylist']);
  await expect.poll(() => extPage.evaluate(() => chrome.declarativeNetRequest.getEnabledRulesets())).toEqual(['easylist']);
});

test('sync quota error falls back to local storage without failing', async ({ extPage }) => {
  const domainRules = Array.from({ length: 1000 }, (_, i) => ({ domain: `${'x'.repeat(80)}${i}.example`, site: null, action: 'block' }));
  const status = await sendMessage<{ ok: boolean; errors: string[] }>(extPage, { type: 'settings:update', patch: { domainRules } });
  expect(status.ok).toBe(true);
  const sync = await sendMessage<{ state: { error: string | null } }>(extPage, { type: 'sync:get' });
  expect(sync.state.error).toContain('too large');
  const { settings } = await sendMessage<{ settings: { domainRules: unknown[] } }>(extPage, { type: 'settings:get' });
  expect(settings.domainRules).toHaveLength(1000);
  await extPage.reload();
  await expect(extPage.locator('#sync-status')).toContainText('lokal');
});
