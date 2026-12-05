// SPDX-License-Identifier: GPL-3.0-or-later
// Generates the manifest per build target (SPEC rule 9: differences only here + src/platform).

export type BuildTarget = 'chromium' | 'chromium-test' | 'firefox' | 'safari';

export interface ManifestInput {
  target: BuildTarget;
  version: string;
  /** Display version for Chromium stores, e.g. "0.9.0 Beta" (package.json `versionName`). */
  versionName?: string;
  /** Firefox self-distribution (unlisted beta): gecko.update_url. Must be absent for listed AMO versions. */
  firefoxUpdateUrl?: string;
  lists: { id: string; defaultEnabled: boolean }[];
}

export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self' https:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

export function buildManifest({ target, version, versionName, firefoxUpdateUrl, lists }: ManifestInput): Record<string, unknown> {
  const icons = { 16: 'icons/icon-16.png', 32: 'icons/icon-32.png', 48: 'icons/icon-48.png', 128: 'icons/icon-128.png' };
  const manifest: Record<string, unknown> = {
    manifest_version: 3,
    name: '__MSG_extName__',
    short_name: 'SyntaxShield',
    description: '__MSG_extDescription__',
    version,
    default_locale: 'de',
    icons,
    action: { default_popup: 'popup/popup.html', default_title: '__MSG_extName__', default_icon: { 16: icons[16], 32: icons[32] } },
    permissions: ['declarativeNetRequest', 'storage', 'activeTab', 'scripting', 'contextMenus', 'alarms'],
    optional_host_permissions: ['<all_urls>'],
    declarative_net_request: {
      rule_resources: lists.map((l) => ({ id: l.id, enabled: l.defaultEnabled, path: `rulesets/${l.id}.json` })),
    },
    options_ui: { page: 'options/options.html', open_in_tab: true },
    content_security_policy: { extension_pages: CSP },
  };

  switch (target) {
    case 'chromium':
    case 'chromium-test':
      manifest.background = { service_worker: 'background.js' };
      manifest.minimum_chrome_version = '121';
      if (versionName) manifest.version_name = versionName;
      // Enterprise policies (M19): schema for storage.managed (Chrome/Edge/Opera).
      manifest.storage = { managed_schema: 'managed_schema.json' };
      // No declarativeNetRequestFeedback: counter and tracker overview use getMatchedRules with
      // activeTab (popup), so the permission would be redundant (A29).
      if (target === 'chromium-test') {
        // E2E only: host access granted up front because permission prompts cannot be automated.
        manifest.host_permissions = ['<all_urls>'];
        manifest.permissions = [...(manifest.permissions as string[]), 'declarativeNetRequestFeedback'];
        manifest.name = 'SyntaxShield (E2E test build)';
        // Local test server is plain http on *.test hosts (list subscriptions in E2E).
        manifest.content_security_policy = { extension_pages: CSP.replace("connect-src 'self' https:", "connect-src 'self' https: http://*.test") };
      }
      break;
    case 'firefox':
      // Event page; Firefox has no getMatchedRules → no declarativeNetRequestFeedback (A15).
      manifest.background = { scripts: ['background.js'] };
      manifest.browser_specific_settings = {
        gecko: {
          id: 'syntaxshield@syntaxshield.de',
          strict_min_version: '140.0',
          data_collection_permissions: { required: ['none'] },
          // Unlisted beta: Firefox fetches updates from our updates.json (docs/store/beta-submission.md).
          ...(firefoxUpdateUrl ? { update_url: firefoxUpdateUrl } : {}),
        },
        // Firefox for Android supports data_collection_permissions from 142 (M22, A26).
        gecko_android: { strict_min_version: '142.0' },
      };
      break;
    case 'safari':
      manifest.background = { service_worker: 'background.js' };
      break;
  }
  return manifest;
}
