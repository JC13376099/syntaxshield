// SPDX-License-Identifier: GPL-3.0-or-later
// Build: node tools/run.mjs tools/build.ts [--target chromium|chromium-test|firefox|safari|all] [--zip]
// Output: dist/<target>/ (unpacked extension) and artifacts/*.zip (store packages, reproducible).
// Not minified (amendment A12: Opera/AMO source review).

import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { renderIcon } from './icons';
import { buildManifest, type BuildTarget } from './manifest';
import { zipDirectory } from './zip';

const root = process.cwd();
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const targetArg = arg('--target') ?? 'all';
const targets: BuildTarget[] = targetArg === 'all' ? ['chromium', 'firefox', 'safari'] : [targetArg as BuildTarget];
const doZip = process.argv.includes('--zip');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string; versionName?: string; firefoxUpdateUrl?: string; bugs?: { url?: string } };
// Issue tracker for the "page is broken" link (S3); empty = link hidden.
const reportUrl = pkg.bugs?.url?.startsWith('https://') ? pkg.bugs.url.replace(/\/?$/, '/new') : '';

const BANNER = '// SPDX-License-Identifier: GPL-3.0-or-later\n// SyntaxShield – generated from the SyntaxShield source repository (see README, section Build). Not minified.';

function copy(src: string, dest: string): void {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDir(src: string, dest: string, filter: (f: string) => boolean = () => true): void {
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d, filter);
    else if (filter(entry.name)) copy(s, d);
  }
}

async function buildTarget(target: BuildTarget): Promise<void> {
  const rulesTarget = target === 'chromium-test' ? 'chromium' : target;
  const rulesDir = path.join(root, 'rulesets', rulesTarget);
  if (!fs.existsSync(path.join(rulesDir, 'index.json'))) {
    throw new Error(`rulesets/${rulesTarget} missing – run "npm run compile" first`);
  }
  const index = JSON.parse(fs.readFileSync(path.join(rulesDir, 'index.json'), 'utf8')) as {
    lists: { id: string; defaultEnabled: boolean; hasScriptlets: boolean; testOnly?: boolean }[];
  };
  // Test-only lists (tests/fixtures) ship exclusively in the E2E build.
  const isTest = target === 'chromium-test';
  const testOnlyIds = index.lists.filter((l) => l.testOnly).map((l) => l.id);
  if (!isTest) index.lists = index.lists.filter((l) => !l.testOnly);

  const out = path.join(root, 'dist', target);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  const common = {
    bundle: true,
    format: 'iife' as const,
    target: ['chrome121', 'firefox140', 'safari16.4'],
    minify: false,
    sourcemap: false,
    charset: 'utf8' as const,
    legalComments: 'none' as const,
    logLevel: 'warning' as const,
    banner: { js: BANNER },
    define: { __TARGET__: JSON.stringify(rulesTarget), __E2E__: JSON.stringify(target === 'chromium-test'), __REPORT_URL__: JSON.stringify(reportUrl) },
  };

  await build({
    ...common,
    entryPoints: {
      background: 'src/background/index.ts',
      'content/cosmetic': 'src/content/cosmetic.ts',
      'popup/popup': 'src/popup/popup.ts',
      'options/options': 'src/options/options.ts',
      'picker/picker': 'src/picker/picker.ts',
    },
    outdir: out,
  });

  // One MAIN-world scriptlet file per list, with that list's packaged data bundled in.
  for (const list of index.lists.filter((l) => l.hasScriptlets)) {
    await build({
      ...common,
      entryPoints: ['src/scriptlets/static-entry.ts'],
      outfile: path.join(out, 'scriptlets', `${list.id}.js`),
      alias: { 'scriptlet-data': path.join(rulesDir, `${list.id}.scriptlets.json`) },
    });
  }

  // Static assets
  copy('src/popup/popup.html', path.join(out, 'popup/popup.html'));
  copy('src/popup/popup.css', path.join(out, 'popup/popup.css'));
  copy('src/options/options.html', path.join(out, 'options/options.html'));
  copy('src/options/options.css', path.join(out, 'options/options.css'));
  copy('src/shared/ui.css', path.join(out, 'shared/ui.css'));
  if (rulesTarget === 'chromium') copy('src/managed_schema.json', path.join(out, 'managed_schema.json'));
  copyDir('src/_locales', path.join(out, '_locales'));
  for (const size of [16, 32, 48, 128]) {
    fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
    fs.writeFileSync(path.join(out, 'icons', `icon-${size}.png`), renderIcon(size));
  }
  copy('LICENSE', path.join(out, 'LICENSE'));
  copy('THIRD_PARTY_NOTICES.md', path.join(out, 'THIRD_PARTY_NOTICES.md'));

  // Rulesets: DNR rules, cosmetic data, allow-id lists, index (not the build report)
  copyDir(rulesDir, path.join(out, 'rulesets'), (f) =>
    f.endsWith('.json') && f !== 'report.json' && !f.endsWith('.scriptlets.json') &&
    (isTest || !testOnlyIds.some((id) => f.startsWith(`${id}.`))));
  fs.writeFileSync(path.join(out, 'rulesets', 'index.json'), `${JSON.stringify(index, null, 2)}\n`);

  const manifest = buildManifest({ target, version: pkg.version, versionName: pkg.versionName, firefoxUpdateUrl: pkg.firefoxUpdateUrl, lists: index.lists });
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  if (doZip && target !== 'chromium-test') {
    const name = target === 'chromium' ? 'chromium' : target;
    zipDirectory(out, path.join(root, 'artifacts', `syntaxshield-${name}-${pkg.version}.zip`));
  }
  console.log(`built dist/${target}${doZip && target !== 'chromium-test' ? ' (+zip)' : ''}`);
}

for (const t of targets) await buildTarget(t);
