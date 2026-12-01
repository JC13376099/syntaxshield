// SPDX-License-Identifier: GPL-3.0-or-later
// Cosmetic filtering (M4) and dynamic scriptlets (M5) for a frame that announced itself.

import { ext } from '../platform/browser';
import { buildHideCss, scriptletsFor, selectorsFor, type CosmeticData } from '../shared/filters/cosmetic';
import { modeAtLeast, resolveMode, type Settings } from '../shared/settings';
import { runScriptletCalls } from '../scriptlets/runtime';
import { compileCustom, compileQuickfix } from './apply';
import { getListIndex } from './state';
import { loadSubscriptionData } from './subscriptions';

/** Cosmetic/scriptlet data of enabled subscriptions (M16), precomputed at download time. */
async function subscriptionDatas(settings: Settings) {
  const data = await loadSubscriptionData();
  const enabled = settings.subscriptions.filter((s) => s.enabled).map((s) => data[s.url]).filter((d) => d !== undefined);
  return {
    cosmetic: enabled.map((d) => d.cosmetic).filter((c): c is CosmeticData => c !== null),
    scriptlets: enabled.map((d) => d.scriptlets).filter((s): s is NonNullable<typeof s> => s !== null),
  };
}

const cache = new Map<string, Promise<CosmeticData>>();

function loadCosmetic(listId: string): Promise<CosmeticData> {
  let p = cache.get(listId);
  if (!p) {
    p = fetch(ext.runtime.getURL(`rulesets/${listId}.cosmetic.json`)).then((r) => r.json() as Promise<CosmeticData>);
    cache.set(listId, p);
  }
  return p;
}

/** Selectors for a hostname under the given settings (lists by mode; own rules whenever not "off"). */
export async function selectorsForHost(settings: Settings, hostname: string): Promise<string[]> {
  const mode = resolveMode(settings, hostname);
  if (mode === 'off') return [];
  const custom = await compileCustom(settings);
  const datas: CosmeticData[] = [custom.cosmetic];
  /** Opt-in hiding lists (cookie notices S2, annoyances): the user enabled them explicitly, and
   * they consist mostly of generic selectors, so those apply from mode "optimal" (A31). */
  const optInGeneric: CosmeticData[] = [];
  const lists = modeAtLeast(mode, 'optimal');
  if (lists) {
    const index = await getListIndex();
    const enabled = index.lists.filter((l) => l.hasCosmetic && settings.enabledLists.includes(l.id));
    const loaded = await Promise.all(enabled.map(async (l) => ({ l, data: await loadCosmetic(l.id) })));
    for (const { l, data } of loaded) (l.category === 'cookies' || l.category === 'annoyances' ? optInGeneric : datas).push(data);
    if (settings.quickfixEnabled) datas.push((await compileQuickfix()).cosmetic);
    datas.push(...(await subscriptionDatas(settings)).cosmetic);
  }
  // Own rules are always specific; generic selectors of the default lists only in "complete".
  const own = selectorsFor([custom.cosmetic], hostname, true);
  const listSelectors = lists ? selectorsFor([...datas.slice(1), ...optInGeneric], hostname, mode === 'complete') : [];
  const optIn = lists && optInGeneric.length ? selectorsFor(optInGeneric, hostname, true) : [];
  return [...new Set([...own, ...listSelectors, ...optIn])];
}

export async function injectCosmetic(settings: Settings, tabId: number, frameId: number, url: string): Promise<void> {
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return;
  }
  if (!hostname) return;
  const mode = resolveMode(settings, hostname);
  if (mode === 'off') return;

  const selectors = await selectorsForHost(settings, hostname);
  if (selectors.length) {
    await ext.scripting
      .insertCSS({ target: { tabId, frameIds: [frameId] }, css: buildHideCss(selectors), origin: 'USER' })
      .catch(() => undefined);
  }

  // Scriptlets from own filters / quick fixes (static list scriptlets are registered files).
  if (modeAtLeast(mode, 'optimal')) {
    const custom = await compileCustom(settings);
    const datas = [custom.scriptlets];
    if (settings.quickfixEnabled) datas.push((await compileQuickfix()).scriptlets);
    datas.push(...(await subscriptionDatas(settings)).scriptlets);
    const calls = scriptletsFor(datas, hostname);
    if (calls.length) {
      await ext.scripting
        .executeScript({
          target: { tabId, frameIds: [frameId] },
          world: 'MAIN',
          injectImmediately: true,
          func: runScriptletCalls,
          args: [calls],
        } as chrome.scripting.ScriptInjection<[typeof calls], void>)
        .catch(() => undefined);
    }
  }
}

/** Injects one additional selector immediately (picker save). */
export async function injectSelector(tabId: number, selector: string): Promise<void> {
  await ext.scripting
    .insertCSS({ target: { tabId, allFrames: true }, css: buildHideCss([selector]), origin: 'USER' })
    .catch(() => undefined);
}
