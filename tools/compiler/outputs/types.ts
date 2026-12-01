// SPDX-License-Identifier: GPL-3.0-or-later
import type { FilterEnv } from '../../../src/shared/filters/parser';
import type { DnrTargetOptions } from '../../../src/shared/filters/dnr';

export interface TargetLimits {
  maxStaticRulesets: number;
  maxEnabledStaticRulesets: number;
  guaranteedStaticRules: number;
  maxDynamicRules: number;
  maxUnsafeDynamicRules: number;
  maxSessionRules: number;
  maxRegexRules: number;
  maxEnabledStaticRulesBudget: number;
  conditionKeys: string[];
}

export type TargetName = 'chromium' | 'firefox' | 'safari';

/**
 * An output module turns the shared IR into a target's rule format (M13).
 * Adding a target or a new rule condition = new/extended module; the parser stays untouched.
 */
export interface OutputModule {
  target: TargetName;
  /** Environment for `!#if` preprocessor evaluation. */
  env: FilterEnv;
  /** Whether exceeding the guaranteed static budget is an error (true) or a warning (global pool). */
  budgetIsHardLimit: boolean;
  dnrOptions(limits: TargetLimits): Omit<DnrTargetOptions, 'startId'>;
}
