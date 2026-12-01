// SPDX-License-Identifier: GPL-3.0-or-later
// Dynamic rule ID ranges. Each feature owns one range and replaces only its own rules.

export const RULE_RANGES = {
  /** M11 own filters. */
  custom: { start: 1, end: 99_999 },
  /** M3/M11 per-site "off" (exceptions) as allowAllRequests. */
  modes: { start: 100_000, end: 109_999 },
  /** M12 quick fixes. */
  quickfix: { start: 200_000, end: 249_999 },
  /** M18 per-site domain rules (Release 2). */
  domainRules: { start: 300_000, end: 349_999 },
  /** M16 subscribed lists (Release 2). */
  subscriptions: { start: 400_000, end: 999_999 },
} as const;

export type RuleRange = keyof typeof RULE_RANGES;

export const inRange = (id: number, range: RuleRange): boolean =>
  id >= RULE_RANGES[range].start && id <= RULE_RANGES[range].end;

/** Priorities above all list rules (lists use 1-4, see filters/dnr.ts). */
export const PRIORITY_OFFSET_CUSTOM = 10;
export const PRIORITY_OFFSET_QUICKFIX = 5;
export const PRIORITY_SITE_OFF = 100;
