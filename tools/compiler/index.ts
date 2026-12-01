// SPDX-License-Identifier: GPL-3.0-or-later
// CLI: node tools/run.mjs tools/compiler/index.ts [--target chromium|firefox|safari|all]
// Reads filters/, writes rulesets/<target>/ and prints the compile report (M1).

import fs from 'node:fs';
import path from 'node:path';
import { compileAll, type ListSource } from './compile';
import { APP_STORE_TARGETS, appStoreCompatible } from './license';
import { OUTPUT_MODULES } from './outputs';
import type { TargetLimits, TargetName } from './outputs/types';

interface ListMeta {
  id: string;
  file: string;
  local?: boolean;
  defaultEnabled: boolean;
  priority: number;
  category: string;
  license: string;
  homepage: string;
  testOnly?: boolean;
}

const root = process.cwd();
const argTarget = (() => {
  const i = process.argv.indexOf('--target');
  return i >= 0 ? process.argv[i + 1] : 'all';
})();
const targets: TargetName[] = argTarget === 'all' ? ['chromium', 'firefox', 'safari'] : [argTarget as TargetName];

const listsMeta = (JSON.parse(fs.readFileSync(path.join(root, 'tools/compiler/lists.json'), 'utf8')) as { lists: ListMeta[] }).lists;
const allLimits = JSON.parse(fs.readFileSync(path.join(root, 'tools/compiler/limits.json'), 'utf8')) as Record<string, TargetLimits>;

const allSources: (ListSource & { meta: ListMeta })[] = listsMeta.map((m) => {
  const file = m.local ? path.join(root, 'filters', m.file) : path.join(root, 'filters/sources', m.file);
  if (!fs.existsSync(file)) throw new Error(`Missing filter list ${file}. Run "npm run lists:fetch".`);
  return { id: m.id, text: fs.readFileSync(file, 'utf8'), defaultEnabled: m.defaultEnabled, priority: m.priority, meta: m };
});

let failed = false;
for (const target of targets) {
  const module = OUTPUT_MODULES[target];
  const limits = allLimits[target];
  if (!module || !limits) throw new Error(`Unknown target ${target}`);
  // D3: App Store builds leave out third-party lists that are available only under the GPL.
  const excluded = APP_STORE_TARGETS.has(target) ? allSources.filter((s) => !appStoreCompatible(s.meta)).map((s) => s.id) : [];
  const sources: ListSource[] = allSources.filter((s) => !excluded.includes(s.id)).map(({ meta: _meta, ...s }) => s);
  const { lists, report } = compileAll(sources, module, limits);
  const outDir = path.join(root, 'rulesets', target);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const index = [];
  for (const l of lists) {
    const meta = listsMeta.find((m) => m.id === l.id)!;
    fs.writeFileSync(path.join(outDir, `${l.id}.json`), JSON.stringify(l.rules));
    fs.writeFileSync(path.join(outDir, `${l.id}.cosmetic.json`), JSON.stringify(l.cosmetic));
    fs.writeFileSync(path.join(outDir, `${l.id}.scriptlets.json`), JSON.stringify(l.scriptlets));
    fs.writeFileSync(path.join(outDir, `${l.id}.allow.json`), JSON.stringify(l.rules.filter((r) => r.action.type.startsWith('allow')).map((r) => r.id)));
    index.push({
      id: l.id,
      defaultEnabled: meta.defaultEnabled,
      category: meta.category,
      rules: l.rules.length,
      cosmetic: l.report.converted.cosmetic,
      scriptlets: l.report.converted.scriptlet,
      hasCosmetic: l.report.converted.cosmetic > 0,
      hasScriptlets: Object.keys(l.scriptlets.byHost).length > 0,
      scriptletHosts: Object.keys(l.scriptlets.byHost).sort(),
      ...(meta.testOnly ? { testOnly: true } : {}),
    });
  }
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ target, limits, lists: index }, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');

  console.log(`\n=== Compile report: ${target} ===`);
  if (excluded.length) console.log(`excluded (GPL-only third-party lists, App Store build, D3): ${excluded.join(', ')}`);
  console.table(
    report.lists.map((r) => ({
      list: r.id,
      default: r.defaultEnabled ? 'on' : 'opt-in',
      filters: r.totalFilters,
      network: r.converted.network,
      cosmetic: r.converted.cosmetic,
      scriptlet: r.converted.scriptlet,
      dnrRules: r.dnrRules,
      unsafe: r.unsafeRules,
      regex: r.regexRules,
      dropped: r.dropped,
    })),
  );
  const t = report.totals;
  console.log(`total filters ${t.totalFilters}, converted ${t.convertedFilters}, dropped ${t.droppedFilters}, DNR rules ${t.dnrRules} (enabled by default ${t.enabledByDefaultRules}), regex ${t.regexRules}`);
  const reasons: Record<string, number> = {};
  for (const r of report.lists) for (const [k, v] of Object.entries(r.droppedByReason)) reasons[k] = (reasons[k] ?? 0) + v;
  console.log('top drop reasons:', Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k}=${v}`).join('; '));
  for (const l of report.limits.filter((x) => !x.name.startsWith('regex') || !x.ok)) {
    console.log(`${l.ok ? 'OK  ' : l.hard ? 'FAIL' : 'WARN'} ${l.name}: ${l.value} / ${l.limit}`);
  }
  for (const w of report.warnings) console.log(`WARN ${w}`);
  console.log(`limits respected: ${report.limitsOk ? 'yes' : 'NO'}`);
  if (!report.limitsOk) failed = true;
}
if (failed) {
  console.error('\nCompile failed: hard DNR limit exceeded.');
  process.exit(1);
}
