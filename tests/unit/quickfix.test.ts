// SPDX-License-Identifier: GPL-3.0-or-later
import { beforeAll, describe, expect, it } from 'vitest';
import { base64ToBytes, ed25519Supported, verifyQuickfix, type QuickfixEnvelope, type QuickfixPayload } from '../../src/shared/quickfix';
import { generateKeyPair, parseQuickfixSource, signPayload } from '../../tools/quickfix/sign';

const subtle = globalThis.crypto.subtle;
const NOW = new Date('2026-12-01T12:00:00Z');
let keys: Record<string, string>;
let priv: Uint8Array;
let otherPriv: Uint8Array;

const payload = (over: Partial<QuickfixPayload> = {}): QuickfixPayload => ({
  version: 5,
  issued: '2026-12-01T10:00:00Z',
  expires: '2026-12-08T10:00:00Z',
  groups: { general: ['||ads.example^'], 'video-antiadblock': ['example.com##+js(set, x, true)'] },
  ...over,
});

beforeAll(async () => {
  const a = await generateKeyPair();
  const b = await generateKeyPair();
  keys = { k1: a.publicKey, k2: b.publicKey };
  priv = base64ToBytes(a.privateKey);
  otherPriv = base64ToBytes(b.privateKey);
});

describe('quick-fix signature verification (M12)', () => {
  it('detects Ed25519 support', async () => {
    expect(await ed25519Supported(subtle)).toBe(true);
  });

  it('accepts a valid, newer, unexpired envelope', async () => {
    const env = await signPayload(payload(), priv, 'k1');
    const r = await verifyQuickfix(env, keys, 4, NOW, subtle);
    expect(r).toEqual({ ok: true, payload: payload() });
  });

  it('supports key rotation (second bundled key)', async () => {
    const env = await signPayload(payload(), otherPriv, 'k2');
    expect((await verifyQuickfix(env, keys, 0, NOW, subtle)).ok).toBe(true);
  });

  it('rejects a tampered payload', async () => {
    const env = await signPayload(payload(), priv, 'k1');
    const tampered = JSON.stringify({ ...payload(), groups: { general: ['@@*$document'] } });
    const bad: QuickfixEnvelope = { ...env, payload: Buffer.from(tampered).toString('base64') };
    expect(await verifyQuickfix(bad, keys, 0, NOW, subtle)).toEqual({ ok: false, reason: 'bad signature' });
  });

  it('rejects a signature made with a different key under a known keyId', async () => {
    const env = await signPayload(payload(), otherPriv, 'k1');
    expect((await verifyQuickfix(env, keys, 0, NOW, subtle)).ok).toBe(false);
  });

  it('rejects unknown keys and malformed envelopes', async () => {
    const env = await signPayload(payload(), priv, 'k9');
    expect(await verifyQuickfix(env, keys, 0, NOW, subtle)).toEqual({ ok: false, reason: 'unknown key k9' });
    expect((await verifyQuickfix({ format: 2 }, keys, 0, NOW, subtle)).ok).toBe(false);
    expect((await verifyQuickfix(null, keys, 0, NOW, subtle)).ok).toBe(false);
    expect((await verifyQuickfix({ format: 1, keyId: 'k1', payload: '!!', signature: '!!' }, keys, 0, NOW, subtle)).ok).toBe(false);
  });

  it('rejects rollback to an older or equal version', async () => {
    const env = await signPayload(payload({ version: 5 }), priv, 'k1');
    expect((await verifyQuickfix(env, keys, 5, NOW, subtle)).ok).toBe(false);
    expect((await verifyQuickfix(env, keys, 6, NOW, subtle)).ok).toBe(false);
  });

  it('rejects expired files and files issued far in the future', async () => {
    const expired = await signPayload(payload({ expires: '2026-11-30T00:00:00Z' }), priv, 'k1');
    expect(await verifyQuickfix(expired, keys, 0, NOW, subtle)).toEqual({ ok: false, reason: 'expired' });
    const future = await signPayload(payload({ issued: '2027-01-01T00:00:00Z', expires: '2027-02-01T00:00:00Z' }), priv, 'k1');
    expect((await verifyQuickfix(future, keys, 0, NOW, subtle)).ok).toBe(false);
  });

  it('rejects invalid payload structure even when signed', async () => {
    const env = await signPayload({ ...payload(), groups: { 'Bad Name': ['x'] } } as QuickfixPayload, priv, 'k1');
    expect((await verifyQuickfix(env, keys, 0, NOW, subtle)).ok).toBe(false);
  });
});

describe('quick-fix source parsing', () => {
  it('groups lines and rejects invalid filters', () => {
    const r = parseQuickfixSource('! group: general\n||a.example^\n! group: video-antiadblock\nexample.com##+js(aopr, x)\nexample.com#%#alert(1)');
    expect(r.groups).toEqual({ general: ['||a.example^'], 'video-antiadblock': ['example.com##+js(aopr, x)'] });
    expect(r.errors).toHaveLength(1);
  });
});
