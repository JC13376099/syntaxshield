// SPDX-License-Identifier: GPL-3.0-or-later
// Quick-fix channel tooling (M12).
//
//   node tools/run.mjs tools/quickfix/sign.ts keygen
//       prints a new Ed25519 key pair: keyId, public key (-> src/shared/quickfix-keys.ts) and
//       the PKCS#8 private key (-> CI secret QUICKFIX_PRIVATE_KEY ONLY; never commit it).
//
//   node tools/run.mjs tools/quickfix/sign.ts build --version N [--days 7] [--out dist/quickfix/quickfixes.json]
//       compiles filters/project-quickfixes.txt into a signed envelope. Needs the env vars
//       QUICKFIX_PRIVATE_KEY (base64 PKCS#8) and QUICKFIX_KEY_ID. Lines that the shared parser
//       rejects abort the build (nothing invalid is ever signed).

import fs from 'node:fs';
import path from 'node:path';
import { parseFilter } from '../../src/shared/filters/parser';
import { bytesToBase64, type QuickfixEnvelope, type QuickfixPayload } from '../../src/shared/quickfix';

const { subtle } = globalThis.crypto;

export function parseQuickfixSource(text: string): { groups: Record<string, string[]>; errors: string[] } {
  const groups: Record<string, string[]> = {};
  const errors: string[] = [];
  let group = 'general';
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    const g = /^!\s*group:\s*([a-z0-9-]+)\s*$/.exec(t);
    if (g) {
      group = g[1]!;
      groups[group] ??= [];
      return;
    }
    const r = parseFilter(t);
    if (!r) return;
    if (r.kind === 'unsupported') {
      errors.push(`line ${i + 1}: ${t} – ${r.reason}`);
      return;
    }
    (groups[group] ??= []).push(t);
  });
  return { groups, errors };
}

export async function signPayload(payload: QuickfixPayload, privateKeyPkcs8: Uint8Array, keyId: string): Promise<QuickfixEnvelope> {
  const key = await subtle.importKey('pkcs8', privateKeyPkcs8 as BufferSource, { name: 'Ed25519' }, false, ['sign']);
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const sig = new Uint8Array(await subtle.sign({ name: 'Ed25519' }, key, bytes));
  return { format: 1, keyId, payload: bytesToBase64(bytes), signature: bytesToBase64(sig) };
}

export async function generateKeyPair(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const priv = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
  return { publicKey: bytesToBase64(pub), privateKey: bytesToBase64(priv) };
}

async function main(): Promise<void> {
  const [cmd] = process.argv.slice(2);
  const arg = (n: string) => {
    const i = process.argv.indexOf(n);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  if (cmd === 'keygen') {
    const { publicKey, privateKey } = await generateKeyPair();
    const keyId = `k${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
    console.log(`keyId:       ${keyId}`);
    console.log(`public key:  ${publicKey}   (add to src/shared/quickfix-keys.ts)`);
    console.log(`private key: ${privateKey}`);
    console.log('Store the private key ONLY as GitHub secret QUICKFIX_PRIVATE_KEY and the keyId as QUICKFIX_KEY_ID.');
    return;
  }
  if (cmd === 'build') {
    const version = Number(arg('--version'));
    if (!Number.isSafeInteger(version) || version < 1) throw new Error('--version <positive integer> required');
    const days = Number(arg('--days') ?? '7');
    const out = arg('--out') ?? 'dist/quickfix/quickfixes.json';
    const privateKey = process.env.QUICKFIX_PRIVATE_KEY;
    const keyId = process.env.QUICKFIX_KEY_ID;
    if (!privateKey || !keyId) throw new Error('QUICKFIX_PRIVATE_KEY and QUICKFIX_KEY_ID must be set (CI secrets)');
    const { groups, errors } = parseQuickfixSource(fs.readFileSync('filters/project-quickfixes.txt', 'utf8'));
    if (errors.length) throw new Error(`invalid quick-fix lines, nothing signed:\n${errors.join('\n')}`);
    const now = new Date();
    const payload: QuickfixPayload = {
      version,
      issued: now.toISOString(),
      expires: new Date(now.getTime() + days * 86400_000).toISOString(),
      groups,
    };
    const envelope = await signPayload(payload, Uint8Array.from(Buffer.from(privateKey, 'base64')), keyId);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(envelope) + '\n');
    console.log(`signed quick fixes v${version} (${Object.values(groups).flat().length} lines) -> ${out}`);
    return;
  }
  console.error('usage: sign.ts keygen | build --version N [--days 7] [--out file]');
  process.exitCode = 2;
}

if (process.argv[1]?.endsWith('sign.mjs')) await main();
