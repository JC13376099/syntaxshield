// SPDX-License-Identifier: GPL-3.0-or-later
// Message contract between UI / content scripts and the background.

import type { Mode, Settings } from './settings';

export type Request =
  | { type: 'settings:get' }
  | { type: 'settings:update'; patch: Partial<Settings> }
  | { type: 'settings:import'; data: unknown }
  | { type: 'site:get'; tabId: number; url: string }
  | { type: 'site:setMode'; host: string; mode: Mode; tabId?: number }
  | { type: 'cosmetic:ready' }
  | { type: 'picker:start'; tabId: number; eraser?: boolean }
  | { type: 'picker:save'; selector: string }
  | { type: 'filters:validate'; text: string }
  | { type: 'diag:get' }
  | { type: 'quickfix:check' };

export interface SiteInfo {
  host: string | null;
  supported: boolean;
  mode: Mode;
  defaultMode: Mode;
  hasHostAccess: boolean;
  blockedCount: number | null;
  /** Anti-adblock pattern detected (M21 hint). */
  antiAdblock: boolean;
}

export interface ValidationIssue {
  line: number;
  text: string;
  reason: string;
}

export interface ApplyStatus {
  ok: boolean;
  errors: string[];
  dynamicRules: number;
  dynamicLimit: number;
}

export interface Diagnostics {
  target: string;
  browserInfo: string;
  features: Record<string, boolean>;
  conditionKeys: string[];
  limits: Record<string, number>;
  availableStaticRules: number | null;
  enabledRulesets: string[];
  dynamicRules: number;
  lastApply: ApplyStatus | null;
  quickfix: { configured: boolean; supported: boolean; enabled: boolean; version: number; lastCheck: string | null; lastError: string | null };
}
