// SPDX-License-Identifier: GPL-3.0-or-later
// Decision D3 (SPEC A33): the Safari build is distributed through the App Store. Our own code and
// our own lists carry the App Store additional permission (COPYING.APPSTORE). Third-party lists
// that are available only under the GPL cannot get that permission, so they are left out of the
// Safari build. Lists with a non-GPL alternative (e.g. EasyList "GPL OR CC-BY-SA") are used under
// that alternative.

export interface LicenseInfo {
  /** SPDX license expression from tools/compiler/lists.json. */
  license: string;
  /** Own list in filters/ (covered by the additional permission). */
  local?: boolean;
}

const isGplOnly = (term: string): boolean => /^\(?\s*(A|L)?GPL-/i.test(term.trim());

/** True if the list may ship in the App Store (Safari) build. */
export function appStoreCompatible(meta: LicenseInfo): boolean {
  if (meta.local) return true;
  // An "OR" expression is fine if at least one alternative is not a GPL license.
  return meta.license.split(/\s+OR\s+/i).some((alt) => !alt.split(/\s+AND\s+/i).some(isGplOnly));
}

/** Targets distributed through a store that is incompatible with GPL-only third-party lists. */
export const APP_STORE_TARGETS: ReadonlySet<string> = new Set(['safari']);
