// SPDX-License-Identifier: GPL-3.0-or-later
// Message contract between UI / content scripts and the background.

import type { Mode, Settings } from './settings';

/** Popup choices for a domain in the tracker overview (M18). */
export type DomainChoice = 'default' | 'block-site' | 'block-all' | 'allow-site' | 'allow-all';

export type Request =
  | { type: 'settings:get' }
  | { type: 'settings:update'; patch: Partial<Settings> }
  | { type: 'settings:import'; data: unknown }
  | { type: 'site:get'; tabId: number; url: string }
  | { type: 'site:setMode'; host: string; mode: Mode; tabId?: number }
  | { type: 'site:clearMode'; host: string }
  | { type: 'cosmetic:ready' }
  | { type: 'picker:start'; tabId: number; eraser?: boolean }
  | { type: 'picker:save'; selector: string }
  | { type: 'filters:validate'; text: string }
  | { type: 'diag:get' }
  | { type: 'quickfix:check' }
  | { type: 'test:menu'; menuItemId: string; tabId: number }
  | { type: 'test:alarm'; name: string }
  | { type: 'site:overview'; tabId: number; url: string }
  | { type: 'domainrule:choose'; domain: string; site: string; choice: DomainChoice }
  | { type: 'domainrule:remove'; domain: string; site: string | null }
  | { type: 'sync:get' }
  | { type: 'antiadblock:detected' }
  | { type: 'site:broken'; tabId: number; url: string }
  | { type: 'subs:get' }
  | { type: 'subs:add'; url: string }
  | { type: 'subs:remove'; url: string }
  | { type: 'subs:toggle'; url: string; enabled: boolean }
  | { type: 'subs:refresh'; url: string };

export interface SiteInfo {
  host: string | null;
  supported: boolean;
  mode: Mode;
  defaultMode: Mode;
  hasHostAccess: boolean;
  blockedCount: number | null;
  /** Anti-adblock pattern detected (M21 hint). */
  antiAdblock: boolean;
  /** Settings locked by enterprise policy (M19). */
  locked: boolean;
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
  /** Per subscription URL: active rules and rules that did not fit (M16 capacity report). */
  subscriptions?: Record<string, { rules: number; truncated: number; skipped?: number }>;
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
