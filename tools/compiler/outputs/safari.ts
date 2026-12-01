// SPDX-License-Identifier: GPL-3.0-or-later
// DNR output for Safari. Safari converts DNR to content-blocker rules. Apple's documented
// condition keys use `domains`/`excludedDomains` (initiator) and do not list requestDomains,
// so hostname filters are expanded to one urlFilter rule each (Safari allows ~150k rules).
// To be verified on a device in Release 3 (docs/policy-review.md D3/§2).
import type { OutputModule } from './types';

export const safariOutput: OutputModule = {
  target: 'safari',
  env: 'safari',
  budgetIsHardLimit: true,
  dnrOptions: (limits) => ({
    conditionKeys: new Set(limits.conditionKeys),
    maxRegexRules: limits.maxRegexRules,
    keyAliases: { initiatorDomains: 'domains', excludedInitiatorDomains: 'excludedDomains' },
  }),
};
