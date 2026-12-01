// SPDX-License-Identifier: GPL-3.0-or-later
// Settings sync (M20): which settings are synced, chunked encoding within storage.sync quotas,
// merge of a remote copy. Pure logic, unit-tested. Own filters are NOT synced (local only).

import type { Settings } from './settings';

/** Chrome: QUOTA_BYTES 102,400; QUOTA_BYTES_PER_ITEM 8,192; MAX_ITEMS 512 (Firefox similar). */
export const SYNC_TOTAL_BUDGET = 90_000;
export const SYNC_CHUNK_CHARS = 7_000;
export const SYNC_PREFIX = 'ss:';
export const SYNC_META_KEY = 'ss:meta';

export type SyncedPart = Pick<Settings, 'defaultMode' | 'hostModes' | 'enabledLists' | 'subscriptions' | 'domainRules' | 'quickfixEnabled'>;

export interface SyncMeta {
  v: 1;
  /** Monotonic revision (ms timestamp of the change). */
  rev: number;
  /** Random id of the device that wrote this revision (echo protection). */
  device: string;
  chunks: number;
}

export class SyncTooLargeError extends Error {
  constructor(size: number) {
    super(`settings too large for sync (${size} bytes)`);
  }
}

export function syncedPart(s: Settings): SyncedPart {
  return {
    defaultMode: s.defaultMode,
    hostModes: s.hostModes,
    enabledLists: s.enabledLists,
    subscriptions: s.subscriptions,
    domainRules: s.domainRules,
    quickfixEnabled: s.quickfixEnabled,
  };
}

export function encodeSync(s: Settings, rev: number, device: string): Record<string, unknown> {
  const json = JSON.stringify(syncedPart(s));
  if (json.length > SYNC_TOTAL_BUDGET) throw new SyncTooLargeError(json.length);
  const items: Record<string, unknown> = {};
  let chunks = 0;
  for (let i = 0; i < json.length || chunks === 0; i += SYNC_CHUNK_CHARS) {
    items[`${SYNC_PREFIX}${chunks}`] = json.slice(i, i + SYNC_CHUNK_CHARS);
    chunks++;
  }
  const meta: SyncMeta = { v: 1, rev, device, chunks };
  items[SYNC_META_KEY] = meta;
  return items;
}

export function decodeSync(items: Record<string, unknown>): { meta: SyncMeta; part: Partial<SyncedPart> } | null {
  const meta = items[SYNC_META_KEY] as SyncMeta | undefined;
  if (!meta || meta.v !== 1 || !Number.isSafeInteger(meta.chunks) || meta.chunks < 1 || meta.chunks > 100) return null;
  let json = '';
  for (let i = 0; i < meta.chunks; i++) {
    const c = items[`${SYNC_PREFIX}${i}`];
    if (typeof c !== 'string') return null; // incomplete write
    json += c;
  }
  try {
    const part = JSON.parse(json) as unknown;
    return part && typeof part === 'object' ? { meta, part: part as Partial<SyncedPart> } : null;
  } catch {
    return null;
  }
}

/** Applies a remote copy over local settings; local-only fields (own filters, sync toggle) stay. */
export function mergeRemote(local: Settings, part: Partial<SyncedPart>): Settings {
  return { ...local, ...part, customFilters: local.customFilters, syncEnabled: local.syncEnabled };
}

/** Keys of chunks that are no longer used after writing `chunks` chunks. */
export function staleChunkKeys(existing: string[], chunks: number): string[] {
  return existing.filter((k) => k.startsWith(SYNC_PREFIX) && k !== SYNC_META_KEY && Number(k.slice(SYNC_PREFIX.length)) >= chunks);
}
