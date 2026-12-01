// SPDX-License-Identifier: GPL-3.0-or-later
// Keyboard pass and dark mode (manual checklist steps 6 and 7, SPEC rule 13 / WCAG 2.2 AA:
// 2.1.1 keyboard, 2.4.7 focus visible, 2.4.11 focus not obscured is covered by axe + layout).
import { expect, type Page } from '@playwright/test';
import { makeTest } from './fixtures';

const test = makeTest('dist/chromium-test');
const NEWS = 'http://news.test/news.html';

/** Describes the focused element and whether a focus indicator (>= 2px outline) is visible. */
const focusInfo = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const visibleOutline = (e: Element | null) => {
      if (!e) return false;
      const s = getComputedStyle(e);
      return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2;
    };
    // Segmented radios draw the ring on the following <span>.
    const ok = visibleOutline(el) || visibleOutline(el.nextElementSibling) || visibleOutline(el.closest('label'));
    const key = el.id || `${el.tagName.toLowerCase()}${(el as HTMLInputElement).name ? `[name=${(el as HTMLInputElement).name}]` : ''}${el.textContent?.trim() ? `:${el.textContent.trim().slice(0, 30)}` : ''}`;
    return { key, ok };
  });

/** Presses Tab until focus returns to the first element; returns the visited elements. */
async function tabCycle(page: Page, max = 80): Promise<{ key: string; ok: boolean }[]> {
  const seen: { key: string; ok: boolean }[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const f = await focusInfo(page);
    if (!f) continue;
    if (seen.length && f.key === seen[0]!.key) break;
    seen.push(f);
  }
  return seen;
}

/** Visible, enabled, tabbable controls (what a keyboard user must be able to reach). */
const tabbables = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
      .filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null && e.tabIndex >= 0)
      // only one radio per group is tabbable
      .filter((e, _i, all) => !(e instanceof HTMLInputElement && e.type === 'radio') || all.find((o) => o instanceof HTMLInputElement && o.type === 'radio' && o.name === e.name) === e)
      .length,
  );

test('popup: every control is reachable by Tab with a visible focus ring and works with keys', async ({ context, extId, extPage }) => {
  const page = await context.newPage();
  await page.goto(NEWS);
  const tabId = await extPage.evaluate(async () => (await chrome.tabs.query({ url: 'http://news.test/*' }))[0]!.id!);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extId}/popup/popup.html?tabId=${tabId}`);
  await expect(popup.locator('#host')).toHaveText('news.test');

  const cycle = await tabCycle(popup);
  const keys = cycle.map((c) => c.key);
  test.info().annotations.push({ type: 'tab-order', description: keys.join(' > ') });
  for (const id of ['toggle', 'picker', 'settings', 'broken']) expect(keys).toContain(id);
  expect(keys.some((k) => k.startsWith('summary'))).toBe(true); // tracker overview <details>
  expect(keys.some((k) => k.startsWith('input[name=mode]'))).toBe(true);
  expect(cycle.length).toBeGreaterThanOrEqual(await tabbables(popup));
  expect(cycle.filter((c) => !c.ok).map((c) => c.key)).toEqual([]);

  // Arrow keys change the mode; Space toggles the switch.
  await popup.locator('input[name=mode]:checked').focus();
  const before = await popup.locator('input[name=mode]:checked').getAttribute('value');
  await popup.keyboard.press(before === 'complete' ? 'ArrowLeft' : 'ArrowRight');
  await expect(popup.locator('input[name=mode]:checked')).not.toHaveAttribute('value', before!);
  await popup.locator('#toggle').focus();
  await popup.keyboard.press('Space');
  await expect(popup.locator('#toggle')).toHaveAttribute('aria-checked', 'false');
  await popup.keyboard.press('Space');
  await expect(popup.locator('#toggle')).toHaveAttribute('aria-checked', 'true');
});

test('options: every visible control is reachable by Tab with a visible focus ring', async ({ extPage }) => {
  await expect(extPage.locator('#list-items li')).not.toHaveCount(0);
  await extPage.locator('body').click({ position: { x: 1, y: 1 } });
  const cycle = await tabCycle(extPage, 400);
  test.info().annotations.push({ type: 'tab-count', description: String(cycle.length) });
  expect(cycle.length).toBeGreaterThan(20);
  expect(cycle.length).toBeGreaterThanOrEqual(await tabbables(extPage));
  expect(cycle.filter((c) => !c.ok).map((c) => c.key)).toEqual([]);
});

test('dark mode follows the system setting (popup and options)', async ({ context, extId, extPage }) => {
  void extPage;
  const lum = (p: Page) =>
    p.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number) as [number, number, number];
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    });
  for (const path of ['popup/popup.html', 'options/options.html']) {
    const p = await context.newPage();
    await p.emulateMedia({ colorScheme: 'light' });
    await p.goto(`chrome-extension://${extId}/${path}`);
    expect(await lum(p)).toBeGreaterThan(0.8);
    await p.emulateMedia({ colorScheme: 'dark' });
    expect(await lum(p)).toBeLessThan(0.25);
    await p.close();
  }
});
