// SPDX-License-Identifier: GPL-3.0-or-later
// Quick-fix channel (M12): at most one fetch per 24 h, only when opted in AND the host
// permission was granted AND a public key is configured AND Ed25519 is available.

import { ext } from '../platform/browser';
import { QUICKFIX_ORIGIN, QUICKFIX_URL, verifyQuickfix } from '../shared/quickfix';
import { QUICKFIX_PUBLIC_KEYS } from '../shared/quickfix-keys';
import { detectFeatures } from './features';
import { loadQuickfixState, loadSettings, saveQuickfixState } from './state';

export const QUICKFIX_ALARM = 'quickfix';
/** One-shot alarm at the expiry time of the installed file, so expired rules are dropped on time. */
export const QUICKFIX_EXPIRY_ALARM = 'quickfix-expiry';
const DAY_MS = 24 * 3600 * 1000;

export const quickfixConfigured = (): boolean => Object.keys(QUICKFIX_PUBLIC_KEYS).length > 0;

export async function scheduleQuickfix(): Promise<void> {
  const settings = await loadSettings();
  if (!settings.quickfixEnabled || !quickfixConfigured()) {
    await ext.alarms.clear(QUICKFIX_ALARM);
    return;
  }
  const existing = await ext.alarms.get(QUICKFIX_ALARM);
  if (!existing) ext.alarms.create(QUICKFIX_ALARM, { delayInMinutes: 1, periodInMinutes: 24 * 60 });
}

/** Returns true when new rules were installed (caller re-applies). */
export async function checkQuickfix(force = false): Promise<boolean> {
  const settings = await loadSettings();
  const state = await loadQuickfixState();
  if (!settings.quickfixEnabled || !quickfixConfigured()) return false;
  if (!force && state.lastCheck && Date.now() - Date.parse(state.lastCheck) < DAY_MS) return false;
  const features = await detectFeatures();
  if (!features.ed25519) {
    await saveQuickfixState({ ...state, lastError: 'Ed25519 not supported by this browser' });
    return false;
  }
  if (!(await ext.permissions.contains({ origins: [QUICKFIX_ORIGIN] }))) {
    await saveQuickfixState({ ...state, lastError: 'host permission not granted' });
    return false;
  }
  const now = new Date();
  try {
    const res = await fetch(QUICKFIX_URL, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (text.length > 2_000_000) throw new Error('file too large');
    const result = await verifyQuickfix(JSON.parse(text), QUICKFIX_PUBLIC_KEYS, state.version, now, crypto.subtle);
    if (!result.ok) {
      // An equal version is the normal "nothing new" case.
      const benign = result.reason.startsWith(`version ${state.version} `);
      await saveQuickfixState({ ...state, lastCheck: now.toISOString(), lastError: benign ? null : result.reason });
      return false;
    }
    const p = result.payload;
    // Group order: video/anti-adblock first (M21 preference), then the rest.
    const groups = Object.keys(p.groups).sort((a, b) => (a === 'video-antiadblock' ? -1 : b === 'video-antiadblock' ? 1 : a.localeCompare(b)));
    await saveQuickfixState({
      version: p.version,
      expires: p.expires,
      lines: groups.flatMap((g) => p.groups[g]!),
      lastCheck: now.toISOString(),
      lastError: null,
    });
    ext.alarms.create(QUICKFIX_EXPIRY_ALARM, { when: Date.parse(p.expires) + 1000 });
    return true;
  } catch (e) {
    await saveQuickfixState({ ...state, lastCheck: now.toISOString(), lastError: (e as Error).message });
    return false;
  }
}
