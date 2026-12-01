// SPDX-License-Identifier: GPL-3.0-or-later
// Entry point for the per-list MAIN-world scriptlet files (scriptlets/<list>.js).
// The build step bundles this file once per list, aliasing "scriptlet-data" to the list's
// generated, packaged data (rulesets/<target>/<list>.scriptlets.json). No data is fetched.

// @ts-expect-error resolved by the build (esbuild alias) to the list's JSON data
import data from 'scriptlet-data';
import { scriptletsFor, type ScriptletData } from '../shared/filters/cosmetic';
import { runScriptletCalls } from './runtime';

const host = location.hostname;
if (host) {
  const calls = scriptletsFor([data as ScriptletData], host);
  if (calls.length) runScriptletCalls(calls);
}
