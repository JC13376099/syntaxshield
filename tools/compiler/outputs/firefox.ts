// SPDX-License-Identifier: GPL-3.0-or-later
// DNR output for Firefox. Same rule format as Chromium, stricter budget (no global pool).
import type { OutputModule } from './types';

export const firefoxOutput: OutputModule = {
  target: 'firefox',
  env: 'firefox',
  budgetIsHardLimit: true,
  dnrOptions: (limits) => ({
    conditionKeys: new Set(limits.conditionKeys),
    maxRegexRules: limits.maxRegexRules,
    maxDomainsPerRule: 1000,
  }),
};
