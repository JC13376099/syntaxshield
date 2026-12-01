// SPDX-License-Identifier: GPL-3.0-or-later
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyPolicy, hasPolicy, sanitizePolicy } from '../../src/shared/policy';
import { defaultSettings } from '../../src/shared/settings';
import { decodeSync, encodeSync, mergeRemote, staleChunkKeys, SYNC_CHUNK_CHARS, SyncTooLargeError } from '../../src/shared/sync';

const base = { ...defaultSettings(['easylist', 'easyprivacy']), customFilters: '||mine.example^' };

describe('enterprise policy (M19)', () => {
  it('sanitizes the managed policy object', () => {
    expect(sanitizePolicy({ enforcedLists: ['a', 3], exceptions: ['WWW.Intra.Example', 'bad host', 'x'], defaultMode: 'off', lockSettings: 'yes', disableSync: true, evil: 1 })).toEqual({
      enforcedLists: ['a'], exceptions: ['intra.example'], disableSync: true,
    });
    expect(hasPolicy(sanitizePolicy(null))).toBe(false);
  });

  it('applies the policy over user settings', () => {
    const user = { ...base, defaultMode: 'basic' as const, quickfixEnabled: true, subscriptions: [{ url: 'https://l.org/x.txt', enabled: true }], hostModes: { 'intra.example': 'complete' as const } };
    const eff = applyPolicy(user, { enforcedLists: ['fanboy-annoyance'], blockedLists: ['easyprivacy'], exceptions: ['intra.example'], defaultMode: 'optimal', disableQuickfix: true, disableSubscriptions: true });
    expect(eff.enabledLists.sort()).toEqual(['easylist', 'fanboy-annoyance']);
    expect(eff.hostModes['intra.example']).toBe('off');
    expect(eff.defaultMode).toBe('optimal');
    expect(eff.quickfixEnabled).toBe(false);
    expect(eff.subscriptions).toEqual([]);
    expect(eff.customFilters).toBe('||mine.example^');
  });

  it('ships a managed_schema.json that covers every policy key', () => {
    const schema = JSON.parse(fs.readFileSync('src/managed_schema.json', 'utf8')) as { properties: Record<string, unknown> };
    expect(Object.keys(schema.properties).sort()).toEqual(
      ['blockedLists', 'defaultMode', 'disableQuickfix', 'disableSubscriptions', 'disableSync', 'enforcedLists', 'exceptions', 'lockSettings'],
    );
  });
});

describe('settings sync (M20)', () => {
  it('encodes small settings in chunks and decodes them; own filters are not synced', () => {
    const s = { ...base, hostModes: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`site-number-${i}.example`, 'off' as const])) };
    const items = encodeSync(s, 123, 'dev1');
    const meta = items['ss:meta'] as { chunks: number };
    expect(meta.chunks).toBeGreaterThan(1);
    for (const [k, v] of Object.entries(items)) if (k !== 'ss:meta') expect((v as string).length).toBeLessThanOrEqual(SYNC_CHUNK_CHARS);
    expect(JSON.stringify(items)).not.toContain('mine.example');
    const decoded = decodeSync(items)!;
    expect(decoded.meta).toEqual({ v: 1, rev: 123, device: 'dev1', chunks: meta.chunks });
    expect(decoded.part.hostModes).toEqual(s.hostModes);
  });

  it('rejects incomplete or foreign data', () => {
    const items = encodeSync(base, 1, 'd');
    delete items['ss:0'];
    expect(decodeSync(items)).toBeNull();
    expect(decodeSync({ 'ss:meta': { v: 2 } })).toBeNull();
  });

  it('throws a quota error for too large settings (caller falls back to local)', () => {
    const big = { ...base, domainRules: Array.from({ length: 1000 }, (_, i) => ({ domain: `${'x'.repeat(80)}${i}.example`, site: null, action: 'block' as const })) };
    expect(() => encodeSync(big, 1, 'd')).toThrow(SyncTooLargeError);
  });

  it('merges a remote copy but keeps local-only fields', () => {
    const merged = mergeRemote({ ...base, syncEnabled: false }, { hostModes: { 'r.example': 'off' }, defaultMode: 'complete' });
    expect(merged).toMatchObject({ hostModes: { 'r.example': 'off' }, defaultMode: 'complete', customFilters: '||mine.example^', syncEnabled: false });
  });

  it('finds stale chunk keys', () => {
    expect(staleChunkKeys(['ss:meta', 'ss:0', 'ss:1', 'ss:2', 'other'], 1)).toEqual(['ss:1', 'ss:2']);
  });
});
