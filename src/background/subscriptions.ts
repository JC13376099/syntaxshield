// SPDX-License-Identifier: GPL-3.0-or-later
// Filter list subscriptions (M16): download (https only, at most once per day per list, only with
// the host permission for exactly that list's origin), on-device parsing, storage.

import { ext } from '../platform/browser';
import { buildCosmeticData, buildScriptletData, type CosmeticData, type ScriptletData } from '../shared/filters/cosmetic';
import { parseFilter } from '../shared/filters/parser';
import type { CosmeticFilter, ScriptletFilter } from '../shared/filters/types';
import { FEATURES } from '../shared/features';
import {
  analyzeList, checkListUrl, MAX_LIST_BYTES, needsRefresh, type SubscriptionData,
} from '../shared/subscriptions';
import { filterEnv } from './apply';
import { loadSettings } from './state';

export const SUBSCRIPTIONS_ALARM = 'subscriptions';
const DATA_KEY = 'subscriptionData';

export interface StoredSubscription extends SubscriptionData {
  cosmetic: CosmeticData | null;
  scriptlets: ScriptletData | null;
}

export async function loadSubscriptionData(): Promise<Record<string, StoredSubscription>> {
  const r = await ext.storage.local.get(DATA_KEY);
  return (r[DATA_KEY] as Record<string, StoredSubscription> | undefined) ?? {};
}

async function saveSubscriptionData(all: Record<string, StoredSubscription>): Promise<void> {
  await ext.storage.local.set({ [DATA_KEY]: all });
}

export async function removeSubscriptionData(url: string): Promise<void> {
  const all = await loadSubscriptionData();
  delete all[url];
  await saveSubscriptionData(all);
}

/** Drops stored data of lists that are no longer subscribed. */
export async function pruneSubscriptionData(urls: readonly string[]): Promise<void> {
  const all = await loadSubscriptionData();
  let changed = false;
  for (const u of Object.keys(all)) {
    if (!urls.includes(u)) {
      delete all[u];
      changed = true;
    }
  }
  if (changed) await saveSubscriptionData(all);
}

async function download(url: string): Promise<string> {
  const check = checkListUrl(url, FEATURES.allowTestHttpLists);
  if (!check.ok) throw new Error(check.reason === 'https' ? 'only https URLs are allowed' : 'invalid URL');
  if (!(await ext.permissions.contains({ origins: [check.origin] }))) throw new Error('host permission not granted');
  const res = await fetch(check.url, {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'follow',
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (res.url && !checkListUrl(res.url, FEATURES.allowTestHttpLists).ok) throw new Error('redirected to a non-https URL');
  const length = Number(res.headers.get('content-length') ?? '0');
  if (length > MAX_LIST_BYTES) throw new Error('list too large');
  const type = res.headers.get('content-type') ?? '';
  if (/html|javascript|octet-stream|image|video|audio/i.test(type)) throw new Error(`unexpected content type ${type}`);
  const text = await res.text();
  if (text.length > MAX_LIST_BYTES) throw new Error('list too large');
  return text;
}

function buildData(url: string, text: string, now: Date): StoredSubscription {
  const { lines, report } = analyzeList(text, filterEnv(), FEATURES.subscriptionScriptlets);
  const cosmetic: CosmeticFilter[] = [];
  const scriptlets: ScriptletFilter[] = [];
  for (const l of lines) {
    const r = parseFilter(l);
    if (r?.kind === 'cosmetic') cosmetic.push(r);
    else if (r?.kind === 'scriptlet') scriptlets.push(r);
  }
  return {
    url, fetchedAt: now.toISOString(), lines, report, error: null,
    cosmetic: buildCosmeticData(cosmetic), scriptlets: buildScriptletData(scriptlets),
  };
}

/**
 * Fetches one list now if allowed (never fetched, or last fetch ≥ 24 h ago).
 * Returns 'updated', 'not-due' or 'error'.
 */
export async function refreshSubscription(url: string, now = new Date()): Promise<'updated' | 'not-due' | 'error'> {
  const all = await loadSubscriptionData();
  const prev = all[url];
  if (!needsRefresh(prev, now.getTime())) return 'not-due';
  try {
    all[url] = buildData(url, await download(url), now);
    await saveSubscriptionData(all);
    return 'updated';
  } catch (e) {
    // Keep the previous rules; record the attempt so the daily limit also holds for failures.
    all[url] = {
      url, fetchedAt: now.toISOString(), lines: prev?.lines ?? [], report: prev?.report ?? null,
      cosmetic: prev?.cosmetic ?? null, scriptlets: prev?.scriptlets ?? null, error: (e as Error).message,
    };
    await saveSubscriptionData(all);
    return 'error';
  }
}

/** Alarm handler: refresh every enabled subscription that is due. */
export async function refreshDueSubscriptions(): Promise<boolean> {
  const settings = await loadSettings();
  let changed = false;
  for (const sub of settings.subscriptions.filter((s) => s.enabled)) {
    if ((await refreshSubscription(sub.url)) === 'updated') changed = true;
  }
  return changed;
}

export async function scheduleSubscriptions(): Promise<void> {
  const settings = await loadSettings();
  if (settings.subscriptions.length === 0) {
    await ext.alarms.clear(SUBSCRIPTIONS_ALARM);
    return;
  }
  if (!(await ext.alarms.get(SUBSCRIPTIONS_ALARM))) {
    // Checks every 6 h; each list itself is fetched at most once per 24 h (needsRefresh).
    ext.alarms.create(SUBSCRIPTIONS_ALARM, { delayInMinutes: 5, periodInMinutes: 360 });
  }
}
