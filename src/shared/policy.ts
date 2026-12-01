// SPDX-License-Identifier: GPL-3.0-or-later
// Enterprise policies (M19) via storage.managed (schema: src/managed_schema.json).
// Pure logic: validate an untrusted policy object and merge it over the user's settings.

import { normalizeHostname } from './filters/parser';
import type { Mode, Settings } from './settings';

export interface Policy {
  enforcedLists?: string[];
  blockedLists?: string[];
  exceptions?: string[];
  defaultMode?: Exclude<Mode, 'off'>;
  lockSettings?: boolean;
  disableQuickfix?: boolean;
  disableSubscriptions?: boolean;
  disableSync?: boolean;
}

const strings = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 1000) : undefined;
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);

export function sanitizePolicy(input: unknown): Policy {
  if (!input || typeof input !== 'object') return {};
  const p = input as Record<string, unknown>;
  const out: Policy = {};
  const enforced = strings(p.enforcedLists);
  const blocked = strings(p.blockedLists);
  // Normalize first, then drop "www." (regression: "WWW.Example" kept its prefix).
  const exceptions = strings(p.exceptions)?.map((h) => normalizeHostname(h)?.replace(/^www\./, '')).filter((h): h is string => !!h && h.includes('.'));
  if (enforced?.length) out.enforcedLists = enforced;
  if (blocked?.length) out.blockedLists = blocked;
  if (exceptions?.length) out.exceptions = exceptions;
  if (p.defaultMode === 'basic' || p.defaultMode === 'optimal' || p.defaultMode === 'complete') out.defaultMode = p.defaultMode;
  for (const k of ['lockSettings', 'disableQuickfix', 'disableSubscriptions', 'disableSync'] as const) {
    const b = bool(p[k]);
    if (b !== undefined) out[k] = b;
  }
  return out;
}

export const hasPolicy = (p: Policy): boolean => Object.keys(p).length > 0;

/** Effective settings = user settings with the policy applied on top. */
export function applyPolicy(settings: Settings, policy: Policy): Settings {
  const enabled = new Set(settings.enabledLists);
  for (const id of policy.enforcedLists ?? []) enabled.add(id);
  for (const id of policy.blockedLists ?? []) enabled.delete(id);
  const hostModes = { ...settings.hostModes };
  for (const h of policy.exceptions ?? []) hostModes[h] = 'off';
  return {
    ...settings,
    defaultMode: policy.defaultMode ?? settings.defaultMode,
    enabledLists: [...enabled],
    hostModes,
    quickfixEnabled: policy.disableQuickfix ? false : settings.quickfixEnabled,
    subscriptions: policy.disableSubscriptions ? [] : settings.subscriptions,
  };
}
