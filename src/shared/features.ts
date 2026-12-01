// SPDX-License-Identifier: GPL-3.0-or-later
// Build-time feature flags (SPEC 8a / Phase 0 adaptations). Values are fixed at build time via
// esbuild `define`; runtime capabilities are detected separately (src/background/features.ts).

declare const __E2E__: boolean | undefined;
declare const __TARGET__: string | undefined;

const target = typeof __TARGET__ === 'string' ? __TARGET__ : 'chromium';
const e2e = typeof __E2E__ === 'boolean' && __E2E__;

export const FEATURES = {
  /**
   * Catalog scriptlets from subscribed lists (M16). Open decision D2 (Chrome Web Store):
   * recommended option (a) keeps them on; if CWS answers negatively, set to false for 'chromium'.
   */
  subscriptionScriptlets: target === 'chromium' || target === 'firefox' || target === 'safari',
  /** E2E build only: http:// list URLs on *.test hosts and test hooks (e.g. triggering context-menu actions). */
  allowTestHttpLists: e2e,
  /** E2E build only: test hooks such as triggering context-menu actions. */
  e2eHooks: e2e,
} as const;
