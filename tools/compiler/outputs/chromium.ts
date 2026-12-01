// SPDX-License-Identifier: GPL-3.0-or-later
// DNR output for Chromium browsers (Chrome, Edge, Opera).
import type { OutputModule } from './types';

export const chromiumOutput: OutputModule = {
  target: 'chromium',
  env: 'chromium',
  // Chromium has a global shared pool beyond the guaranteed 30,000 rules.
  budgetIsHardLimit: false,
  dnrOptions: (limits) => ({
    conditionKeys: new Set(limits.conditionKeys),
    maxRegexRules: limits.maxRegexRules,
    maxDomainsPerRule: 1000,
  }),
};
