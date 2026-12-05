// SPDX-License-Identifier: GPL-3.0-or-later
// Firefox unlisted beta (self-distribution): registers a signed .xpi in site/firefox/updates.json.
//
//   node tools/run.mjs tools/firefox-release.ts --xpi path/to/signed.xpi
//
// Steps (docs/store/beta-submission.md): AMO "On your own" signs the package -> download the signed
// .xpi -> run this tool -> attach the .xpi to the GitHub release v<version> -> commit site/ ->
// the Pages workflow publishes updates.json (with the maintainer's approval).
// The version and add-on ID are read from the signed package itself, so the entry always matches it.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const REPO = 'JC13376099/syntaxshield';
const OUT = 'site/firefox/updates.json';

/** Reads one file from a ZIP (stored or deflated) via the central directory. */
export function readZipEntry(zip: Buffer, name: string): Buffer {
  let eocd = zip.length - 22;
  while (eocd >= 0 && zip.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a ZIP file');
  let p = zip.readUInt32LE(eocd + 16);
  const count = zip.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    if (zip.toString('utf8', p + 46, p + 46 + nameLen) === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      return method === 0 ? Buffer.from(data) : inflateRawSync(data);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`${name} not found in package`);
}

interface UpdatesJson { addons: Record<string, { updates: { version: string; update_link: string; update_hash: string }[] }> }

export function addUpdate(current: UpdatesJson, id: string, version: string, xpi: Buffer): UpdatesJson {
  const entry = {
    version,
    update_link: `https://github.com/${REPO}/releases/download/v${version}/syntaxshield-firefox-${version}.xpi`,
    update_hash: `sha256:${crypto.createHash('sha256').update(xpi).digest('hex')}`,
  };
  const updates = (current.addons[id]?.updates ?? []).filter((u) => u.version !== version);
  return { addons: { ...current.addons, [id]: { updates: [...updates, entry] } } };
}

const i = process.argv.indexOf('--xpi');
if (i > 0) {
  const xpiPath = process.argv[i + 1]!;
  const xpi = fs.readFileSync(xpiPath);
  const manifest = JSON.parse(readZipEntry(xpi, 'manifest.json').toString('utf8'));
  const id: string = manifest.browser_specific_settings.gecko.id;
  if (!readZipEntryExists(xpi, 'META-INF/mozilla.rsa') && !readZipEntryExists(xpi, 'META-INF/cose.sig')) {
    throw new Error('package is not signed by Mozilla (no META-INF signature) - download the signed .xpi from AMO');
  }
  const current: UpdatesJson = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { addons: {} };
  fs.mkdirSync('site/firefox', { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(addUpdate(current, id, manifest.version, xpi), null, 2) + '\n');
  // The release asset name must match update_link exactly.
  const asset = `artifacts/syntaxshield-firefox-${manifest.version}.xpi`;
  fs.mkdirSync('artifacts', { recursive: true });
  fs.copyFileSync(xpiPath, asset);
  console.log(`${OUT}: ${id} ${manifest.version} registered; signed package copied to ${asset}.`);
  console.log(`Next: gh release upload v${manifest.version} ${asset}`);
}

function readZipEntryExists(zip: Buffer, name: string): boolean {
  try { readZipEntry(zip, name); return true; } catch { return false; }
}
