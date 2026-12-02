// SPDX-License-Identifier: GPL-3.0-or-later
// DNR output for Chromium browsers (Chrome, Edge, Opera).
import fs from 'node:fs';
import path from 'node:path';
import { regexKey } from '../../../src/shared/filters/dnr';
import type { OutputModule } from './types';

/** Regexes Chromium rejects (RE2 compiled size > 2 KB), measured by tools/check-regex.ts. */
export function chromiumRejectedRegex(): Set<string> {
  const file = path.resolve('tools/compiler/regex-rejected.json');
  if (!fs.existsSync(file)) return new Set();
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { chromium?: { regex: string; caseSensitive: boolean }[] };
  return new Set((data.chromium ?? []).map((e) => regexKey(e.regex, e.caseSensitive)));
}

export const chromiumOutput: OutputModule = {
  target: 'chromium',
  env: 'chromium',
  // Chromium has a global shared pool beyond the guaranteed 30,000 rules.
  budgetIsHardLimit: false,
  dnrOptions: (limits) => ({
    conditionKeys: new Set(limits.conditionKeys),
    maxRegexRules: limits.maxRegexRules,
    maxDomainsPerRule: 1000,
    rejectedRegex: chromiumRejectedRegex(),
  }),
};
