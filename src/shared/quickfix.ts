// SPDX-License-Identifier: GPL-3.0-or-later
// Quick-fix channel (M12): envelope format and signature verification (Ed25519, WebCrypto).
// Format documented in docs/quickfix-format.md. Pure logic, unit-tested.

// Hosted on the project's GitHub Pages site (decision D4); published by .github/workflows/quickfix.yml.
export const QUICKFIX_URL = 'https://jc13376099.github.io/syntaxshield/v1/quickfixes.json';
export const QUICKFIX_ORIGIN = 'https://jc13376099.github.io/syntaxshield/*';
export const QUICKFIX_MAX_LINES = 20_000;
export const QUICKFIX_MAX_LINE_LENGTH = 4096;
/** Allowed clock skew for the "issued" timestamp. */
const MAX_FUTURE_SKEW_MS = 24 * 3600 * 1000;

export interface QuickfixEnvelope {
  format: 1;
  keyId: string;
  /** base64 of the UTF-8 encoded payload JSON (the exact bytes that were signed). */
  payload: string;
  /** base64 Ed25519 signature over the payload bytes. */
  signature: string;
}

export interface QuickfixPayload {
  /** Monotonically increasing; older or equal versions are rejected (rollback protection). */
  version: number;
  issued: string;
  expires: string;
  /** Filter lines per group, e.g. "general", "video-antiadblock". */
  groups: Record<string, string[]>;
}

export type VerifyResult = { ok: true; payload: QuickfixPayload } | { ok: false; reason: string };

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Feature check: can this runtime verify Ed25519 signatures? */
export async function ed25519Supported(subtle: SubtleCrypto): Promise<boolean> {
  try {
    // A valid 32-byte public key (RFC 8032 test vector 1).
    const key = base64ToBytes('11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=');
    await subtle.importKey('raw', key as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    return true;
  } catch {
    return false;
  }
}

function validatePayload(value: unknown): QuickfixPayload | string {
  if (!value || typeof value !== 'object') return 'payload is not an object';
  const p = value as Record<string, unknown>;
  if (!Number.isSafeInteger(p.version) || (p.version as number) < 1) return 'invalid version';
  if (typeof p.issued !== 'string' || Number.isNaN(Date.parse(p.issued))) return 'invalid issued date';
  if (typeof p.expires !== 'string' || Number.isNaN(Date.parse(p.expires))) return 'invalid expiry date';
  if (!p.groups || typeof p.groups !== 'object') return 'invalid groups';
  let lines = 0;
  const groups: Record<string, string[]> = {};
  for (const [name, list] of Object.entries(p.groups as Record<string, unknown>)) {
    if (!/^[a-z0-9-]{1,40}$/.test(name)) return `invalid group name ${name}`;
    if (!Array.isArray(list) || list.some((l) => typeof l !== 'string' || l.length > QUICKFIX_MAX_LINE_LENGTH)) {
      return `invalid group ${name}`;
    }
    lines += list.length;
    groups[name] = list as string[];
  }
  if (lines > QUICKFIX_MAX_LINES) return 'too many lines';
  return { version: p.version as number, issued: p.issued, expires: p.expires, groups };
}

/**
 * Verifies an untrusted quick-fix envelope.
 * @param keys      keyId -> base64 raw Ed25519 public key (bundled; two keys during rotation)
 * @param lastVersion  version currently installed (0 if none)
 */
export async function verifyQuickfix(
  envelope: unknown,
  keys: Readonly<Record<string, string>>,
  lastVersion: number,
  now: Date,
  subtle: SubtleCrypto,
): Promise<VerifyResult> {
  if (!envelope || typeof envelope !== 'object') return { ok: false, reason: 'not an object' };
  const e = envelope as Record<string, unknown>;
  if (e.format !== 1) return { ok: false, reason: 'unknown format' };
  if (typeof e.keyId !== 'string' || typeof e.payload !== 'string' || typeof e.signature !== 'string') {
    return { ok: false, reason: 'malformed envelope' };
  }
  const keyB64 = keys[e.keyId];
  if (!keyB64) return { ok: false, reason: `unknown key ${e.keyId}` };

  let payloadBytes: Uint8Array;
  let signature: Uint8Array;
  try {
    payloadBytes = base64ToBytes(e.payload);
    signature = base64ToBytes(e.signature);
  } catch {
    return { ok: false, reason: 'invalid base64' };
  }
  let valid = false;
  try {
    const key = await subtle.importKey('raw', base64ToBytes(keyB64) as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    valid = await subtle.verify({ name: 'Ed25519' }, key, signature as BufferSource, payloadBytes as BufferSource);
  } catch {
    return { ok: false, reason: 'signature verification unavailable or failed' };
  }
  if (!valid) return { ok: false, reason: 'bad signature' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, reason: 'payload is not JSON' };
  }
  const payload = validatePayload(parsed);
  if (typeof payload === 'string') return { ok: false, reason: payload };
  if (payload.version <= lastVersion) return { ok: false, reason: `version ${payload.version} is not newer than ${lastVersion}` };
  if (Date.parse(payload.expires) <= now.getTime()) return { ok: false, reason: 'expired' };
  if (Date.parse(payload.issued) > now.getTime() + MAX_FUTURE_SKEW_MS) return { ok: false, reason: 'issued in the future' };
  return { ok: true, payload };
}
