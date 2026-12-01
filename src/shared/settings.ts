// SPDX-License-Identifier: GPL-3.0-or-later
// Settings model, defaults, validation and mode resolution. Pure functions (unit-tested).

import { hostnameChain } from './filters/cosmetic';
import { normalizeHostname } from './filters/parser';
import { checkListUrl, MAX_SUBSCRIPTIONS, type Subscription } from './subscriptions';
import { sanitizeDomainRules, type DomainRule } from './domain-rules';

export type Mode = 'off' | 'basic' | 'optimal' | 'complete';
export const MODES: readonly Mode[] = ['off', 'basic', 'optimal', 'complete'];

export interface Settings {
  version: 1;
  /** Default mode for all sites. */
  defaultMode: Exclude<Mode, 'off'>;
  /** Per-host mode overrides. Mode "off" = exception (allowAllRequests, M11). */
  hostModes: Record<string, Mode>;
  /** Enabled static lists (ruleset ids). */
  enabledLists: string[];
  /** Own filters, one per line (ABP/uBO syntax). */
  customFilters: string;
  /** Quick-fix channel opt-in (M12, amendment A14). */
  quickfixEnabled: boolean;
  /** Subscribed filter lists by URL (M16). Small: URLs only; list data lives in storage.local. */
  subscriptions: Subscription[];
  /** Per-site / global domain block-allow rules (M18). */
  domainRules: DomainRule[];
  /** Sync small settings via storage.sync (M20). Local-only setting. */
  syncEnabled: boolean;
}

export const SETTINGS_KEY = 'settings';

export function defaultSettings(defaultLists: readonly string[]): Settings {
  return {
    version: 1,
    defaultMode: 'basic',
    hostModes: {},
    enabledLists: [...defaultLists],
    customFilters: '',
    quickfixEnabled: false,
    subscriptions: [],
    domainRules: [],
    syncEnabled: true,
  };
}

const isMode = (m: unknown): m is Mode => typeof m === 'string' && (MODES as readonly string[]).includes(m);

/**
 * Validates untrusted settings (storage, import file, sync) and returns a clean copy.
 * Unknown keys are dropped, invalid values fall back to defaults.
 */
export function sanitizeSettings(input: unknown, knownLists: readonly string[], defaults: Settings): Settings {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Settings = { ...defaults, hostModes: {}, enabledLists: [...defaults.enabledLists], subscriptions: [], domainRules: [] };
  if (isMode(src.defaultMode) && src.defaultMode !== 'off') out.defaultMode = src.defaultMode;
  if (src.hostModes && typeof src.hostModes === 'object') {
    for (const [host, mode] of Object.entries(src.hostModes as Record<string, unknown>)) {
      const h = normalizeHostname(host);
      if (h && isMode(mode)) out.hostModes[h] = mode;
    }
  }
  if (Array.isArray(src.enabledLists)) {
    out.enabledLists = [...new Set(src.enabledLists.filter((x): x is string => typeof x === 'string' && knownLists.includes(x)))];
  }
  if (typeof src.customFilters === 'string') out.customFilters = src.customFilters.slice(0, 1_000_000);
  if (typeof src.quickfixEnabled === 'boolean') out.quickfixEnabled = src.quickfixEnabled;
  if (Array.isArray(src.subscriptions)) {
    const seen = new Set<string>();
    for (const sub of src.subscriptions as unknown[]) {
      if (!sub || typeof sub !== 'object') continue;
      const { url, enabled } = sub as Record<string, unknown>;
      // http is only kept for *.test hosts; the fetcher re-checks with the build's real policy.
      const check = typeof url === 'string' ? checkListUrl(url, true) : null;
      if (!check?.ok || seen.has(check.url) || seen.size >= MAX_SUBSCRIPTIONS) continue;
      seen.add(check.url);
      out.subscriptions.push({ url: check.url, enabled: enabled !== false });
    }
  }
  out.domainRules = sanitizeDomainRules(src.domainRules);
  if (typeof src.syncEnabled === 'boolean') out.syncEnabled = src.syncEnabled;
  return out;
}

/** Normalizes a page hostname into the key used for per-site settings (drops "www."). */
export function siteKey(hostname: string): string | undefined {
  const h = normalizeHostname(hostname);
  if (!h) return undefined;
  return h.startsWith('www.') ? h.slice(4) : h;
}

/** Effective mode for a hostname: most specific host override wins, else the default mode. */
export function resolveMode(settings: Settings, hostname: string): Mode {
  for (const h of hostnameChain(hostname)) {
    const m = settings.hostModes[h];
    if (m) return m;
  }
  return settings.defaultMode;
}

/** Returns new settings with the mode for `host` set (removes the override if equal to default). */
export function withHostMode(settings: Settings, host: string, mode: Mode): Settings {
  const hostModes = { ...settings.hostModes };
  if (mode === settings.defaultMode) delete hostModes[host];
  else hostModes[host] = mode;
  return { ...settings, hostModes };
}

export const modeAtLeast = (mode: Mode, min: Mode): boolean => MODES.indexOf(mode) >= MODES.indexOf(min);

/** Match patterns covering a host and its subdomains. */
export const hostPatterns = (host: string): string[] => [`*://${host}/*`, `*://*.${host}/*`];
