// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addUpdate, readZipEntry } from '../../tools/firefox-release';
import { zipDirectory } from '../../tools/zip';

describe('Firefox self-distribution (unlisted beta)', () => {
  it('reads manifest.json back from a package written by our ZIP writer', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ffrel-'));
    fs.mkdirSync(path.join(dir, 'pkg'));
    const manifest = { version: '0.9.0', browser_specific_settings: { gecko: { id: 'syntaxshield@syntaxshield.de' } }, pad: 'x'.repeat(5000) };
    fs.writeFileSync(path.join(dir, 'pkg', 'manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'pkg', 'a.txt'), 'hello');
    zipDirectory(path.join(dir, 'pkg'), path.join(dir, 'p.zip'));
    const zip = fs.readFileSync(path.join(dir, 'p.zip'));
    expect(JSON.parse(readZipEntry(zip, 'manifest.json').toString('utf8'))).toEqual(manifest);
    expect(readZipEntry(zip, 'a.txt').toString()).toBe('hello');
    expect(() => readZipEntry(zip, 'META-INF/cose.sig')).toThrow(/not found/);
  });

  it('adds an update entry with sha256 hash and replaces an entry of the same version', () => {
    const xpi = Buffer.from('signed package bytes');
    const id = 'syntaxshield@syntaxshield.de';
    let u = addUpdate({ addons: { [id]: { updates: [] } } }, id, '0.9.0', xpi);
    u = addUpdate(u, id, '0.9.1', xpi);
    u = addUpdate(u, id, '0.9.1', Buffer.from('rebuilt'));
    const list = u.addons[id]!.updates;
    expect(list.map((e) => e.version)).toEqual(['0.9.0', '0.9.1']);
    expect(list[0]!.update_link).toBe('https://github.com/JC13376099/syntaxshield/releases/download/v0.9.0/syntaxshield-firefox-0.9.0.xpi');
    expect(list[0]!.update_hash).toBe(`sha256:${crypto.createHash('sha256').update(xpi).digest('hex')}`);
    expect(list[1]!.update_hash).toBe(`sha256:${crypto.createHash('sha256').update('rebuilt').digest('hex')}`);
  });
});
