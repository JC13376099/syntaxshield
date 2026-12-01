// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads the upstream filter lists listed in tools/compiler/lists.json into filters/sources/.
// Only rule data is downloaded (text). Used by CI (weekly list update) and locally.
import fs from 'node:fs';
import path from 'node:path';

interface ListMeta { id: string; file: string; url?: string; local?: boolean }
const lists = (JSON.parse(fs.readFileSync('tools/compiler/lists.json', 'utf8')) as { lists: ListMeta[] }).lists;
fs.mkdirSync('filters/sources', { recursive: true });
let failed = 0;
for (const l of lists) {
  if (l.local || !l.url) continue;
  if (!l.url.startsWith('https://')) throw new Error(`Only https list URLs are allowed: ${l.url}`);
  try {
    const res = await fetch(l.url, { headers: { 'User-Agent': 'SyntaxShield-list-fetcher' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = (await res.text()).replace(/\r\n/g, '\n');
    if (text.length < 100) throw new Error('suspiciously small list');
    fs.writeFileSync(path.join('filters/sources', l.file), text);
    console.log(`fetched ${l.id}: ${text.split('\n').length} lines`);
  } catch (e) {
    failed++;
    console.error(`FAILED ${l.id} (${l.url}): ${(e as Error).message} – keeping previous snapshot`);
  }
}
if (failed) process.exitCode = 1;
