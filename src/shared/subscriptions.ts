// SPDX-License-Identifier: GPL-3.0-or-later
// Filter list subscriptions (M16): pure logic (URL policy, list report, refresh policy).
// Lists are rule DATA. They are parsed on the device with the shared parser; scriptlets are
// accepted only if name and arguments match the bundled catalog (enforced by the parser).

import { parseList, type FilterEnv } from './filters/parser';

export const MAX_SUBSCRIPTIONS = 20;
export const MAX_LIST_BYTES = 5 * 1024 * 1024;
/** Error stored for a list whose data does not fit into the extension storage (Chrome: 10 MB). */
export const STORAGE_FULL = 'not enough extension storage for this list';
export const REFRESH_INTERVAL_MS = 24 * 3600 * 1000;

export interface Subscription {
  url: string;
  enabled: boolean;
}

export interface ListReport {
  title: string | null;
  totalFilters: number;
  accepted: number;
  network: number;
  cosmetic: number;
  scriptlets: number;
  dropped: number;
  droppedByReason: Record<string, number>;
  droppedSamples: Record<string, string[]>;
  /** Scriptlet filters that were rejected (not in catalog / invalid arguments / disabled). */
  rejectedScriptlets: string[];
}

export interface SubscriptionData {
  url: string;
  fetchedAt: string | null;
  /** Accepted filter lines (only these are stored and applied). */
  lines: string[];
  report: ListReport | null;
  error: string | null;
}

export type UrlCheck = { ok: true; url: string; origin: string } | { ok: false; reason: 'invalid' | 'https' | 'credentials' };

/**
 * Only https URLs (SPEC M16). `allowTestHttp` is set only in the E2E build, for *.test hosts.
 */
export function checkListUrl(input: string, allowTestHttp = false): UrlCheck {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (u.username || u.password) return { ok: false, reason: 'credentials' };
  const testHttp = allowTestHttp && u.protocol === 'http:' && u.hostname.endsWith('.test');
  if (u.protocol !== 'https:' && !testHttp) return { ok: false, reason: 'https' };
  u.hash = '';
  return { ok: true, url: u.href, origin: `${u.protocol}//${u.host}/*` };
}

export function needsRefresh(data: SubscriptionData | undefined, now: number): boolean {
  if (!data?.fetchedAt) return true;
  return now - Date.parse(data.fetchedAt) >= REFRESH_INTERVAL_MS;
}

export function nextRefresh(data: SubscriptionData | undefined): number | null {
  return data?.fetchedAt ? Date.parse(data.fetchedAt) + REFRESH_INTERVAL_MS : null;
}

const groupReason = (reason: string) => reason.replace(/:.*$/, '').replace(/\$[a-z0-9-]+$/i, '$<option>');
const isScriptletLine = (raw: string) => /#@?#\+js\(|#@?%#|#@?\$#/.test(raw);

/**
 * Parses a downloaded list and returns the accepted lines plus a report.
 * @param allowScriptlets feature flag (decision D2): when false, catalog scriptlets are rejected too.
 */
export function analyzeList(text: string, env: FilterEnv, allowScriptlets: boolean): { lines: string[]; report: ListReport } {
  const parsed = parseList(text, env);
  const title = /^!\s*Title:\s*(.+)$/im.exec(text)?.[1]?.trim().slice(0, 120) ?? null;
  const droppedByReason: Record<string, number> = {};
  const droppedSamples: Record<string, string[]> = {};
  const rejectedScriptlets: string[] = [];
  const drop = (raw: string, reason: string) => {
    const key = groupReason(reason);
    droppedByReason[key] = (droppedByReason[key] ?? 0) + 1;
    const s = (droppedSamples[key] ??= []);
    if (s.length < 5) s.push(raw.slice(0, 200));
    if (isScriptletLine(raw) && rejectedScriptlets.length < 50) rejectedScriptlets.push(`${raw.slice(0, 200)} – ${reason}`);
  };
  for (const u of parsed.unsupported) drop(u.raw, u.reason);

  const lines: string[] = [];
  let network = 0;
  let cosmetic = 0;
  let scriptlets = 0;
  for (const r of parsed.rules) {
    if (r.kind === 'scriptlet') {
      if (!allowScriptlets) {
        drop(r.raw, 'scriptlets from subscribed lists are disabled in this build');
        continue;
      }
      scriptlets++;
    } else if (r.kind === 'cosmetic') cosmetic++;
    else network++;
    lines.push(r.raw);
  }
  return {
    lines,
    report: {
      title,
      totalFilters: parsed.rules.length + parsed.unsupported.length,
      accepted: lines.length,
      network,
      cosmetic,
      scriptlets,
      dropped: Object.values(droppedByReason).reduce((a, b) => a + b, 0),
      droppedByReason,
      droppedSamples,
      rejectedScriptlets,
    },
  };
}
