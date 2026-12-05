// SPDX-License-Identifier: GPL-3.0-or-later
// Settings sync (M20) via storage.sync. Local storage stays authoritative: any sync error
// (quota, no account, API missing) leaves the local settings untouched and is only reported.

import { ext } from '../platform/browser';
import type { Settings } from '../shared/settings';
import { decodeSync, encodeSync, mergeRemote, staleChunkKeys, SYNC_PREFIX } from '../shared/sync';
import { loadPolicy, loadUserSettings, saveSettings } from './state';

export interface SyncState {
  device: string;
  rev: number;
  lastSync: string | null;
  error: string | null;
}

const STATE_KEY = 'syncState';

export async function loadSyncState(): Promise<SyncState> {
  const r = await ext.storage.local.get(STATE_KEY);
  const s = r[STATE_KEY] as SyncState | undefined;
  if (s?.device) return s;
  const fresh: SyncState = { device: crypto.randomUUID(), rev: 0, lastSync: null, error: null };
  await ext.storage.local.set({ [STATE_KEY]: fresh });
  return fresh;
}

async function saveSyncState(s: SyncState): Promise<void> {
  await ext.storage.local.set({ [STATE_KEY]: s });
}

async function syncAllowed(settings: Settings): Promise<boolean> {
  return !!ext.storage.sync && settings.syncEnabled && !(await loadPolicy()).disableSync;
}

let queue: Promise<void> = Promise.resolve();

/**
 * Writes the small settings to storage.sync (one set() call = one change event remotely).
 * Pushes are serialized and always encode the CURRENT user settings, so an older snapshot can
 * never overwrite a newer one (race found in E2E: install-time push vs. an early change).
 */
export function pushSync(): Promise<void> {
  queue = queue.then(pushNow, pushNow);
  return queue;
}

async function pushNow(): Promise<void> {
  const settings = await loadUserSettings();
  if (!(await syncAllowed(settings))) return;
  const state = await loadSyncState();
  const rev = Math.max(Date.now(), state.rev + 1);
  try {
    const items = encodeSync(settings, rev, state.device);
    await ext.storage.sync.set(items);
    const existing = Object.keys(await ext.storage.sync.get(null));
    const stale = staleChunkKeys(existing, Object.keys(items).length - 1);
    if (stale.length) await ext.storage.sync.remove(stale);
    await saveSyncState({ ...state, rev, lastSync: new Date().toISOString(), error: null });
  } catch (e) {
    // Quota exceeded / sync unavailable: fall back to local storage only (SPEC M20).
    await saveSyncState({ ...state, error: (e as Error).message });
  }
}

/**
 * Reads the remote copy and applies it when it is newer and written by another device.
 * Returns true when local settings changed.
 */
export async function pullSync(): Promise<boolean> {
  const local = await loadUserSettings();
  if (!(await syncAllowed(local))) return false;
  // Locked by policy (M19): settings from other devices must not change this one either.
  if ((await loadPolicy()).lockSettings) return false;
  const state = await loadSyncState();
  try {
    const items = await ext.storage.sync.get(null);
    const remote = decodeSync(items);
    if (!remote) {
      // Nothing synced yet (or incomplete): publish ours.
      if (!Object.keys(items).some((k) => k.startsWith(SYNC_PREFIX))) await pushSync();
      return false;
    }
    if (remote.meta.device === state.device || remote.meta.rev <= state.rev) return false;
    await saveSettings(mergeRemote(local, remote.part));
    await saveSyncState({ ...state, rev: remote.meta.rev, lastSync: new Date().toISOString(), error: null });
    return true;
  } catch (e) {
    await saveSyncState({ ...state, error: (e as Error).message });
    return false;
  }
}
