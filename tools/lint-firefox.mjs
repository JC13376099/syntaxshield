// SPDX-License-Identifier: GPL-3.0-or-later
// web-ext lint in the mode that matches the build: an unlisted (self-distributed) beta carries
// gecko.update_url and must be linted with --self-hosted; a listed AMO build must not have it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync('dist/firefox/manifest.json', 'utf8'));
const selfHosted = Boolean(manifest.browser_specific_settings?.gecko?.update_url);
console.log(`web-ext lint (${selfHosted ? 'self-hosted / unlisted beta' : 'listed on AMO'})`);
const r = spawnSync('npx', ['web-ext', 'lint', '--source-dir', 'dist/firefox', `--self-hosted=${selfHosted}`], { stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
