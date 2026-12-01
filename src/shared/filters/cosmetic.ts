// SPDX-License-Identifier: GPL-3.0-or-later
// Cosmetic (element hiding) and scriptlet data: built from IR, looked up per hostname.

import type { CosmeticFilter, ScriptletFilter } from './types';

export interface CosmeticData {
  /** Generic selectors (no domain), only used in mode "complete". */
  generic: string[];
  /** Generic selectors that must not apply on the listed hosts (~host##sel). */
  genericExcept: Record<string, string[]>;
  /** host -> selectors. */
  specific: Record<string, string[]>;
  /** host -> selectors that are excepted (#@#). */
  exceptions: Record<string, string[]>;
}

export type ScriptletCall = [name: string, args: string[]];

export interface ScriptletData {
  /** host -> list of [name, args, excludedHosts] */
  byHost: Record<string, Array<[string, string[], string[]]>>;
  /** host -> excepted scriptlet names ('' = all). */
  exceptions: Record<string, string[]>;
}

export function emptyCosmetic(): CosmeticData {
  return { generic: [], genericExcept: {}, specific: {}, exceptions: {} };
}

export function emptyScriptlets(): ScriptletData {
  return { byHost: {}, exceptions: {} };
}

function push(map: Record<string, string[]>, key: string, value: string): void {
  (map[key] ??= []).push(value);
}

function sortRecord<T>(rec: Record<string, T[]>, sortValues = true): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const k of Object.keys(rec).sort()) {
    const v = rec[k]!;
    out[k] = sortValues ? [...new Set(v)].sort() : v;
  }
  return out;
}

export function buildCosmeticData(filters: readonly CosmeticFilter[]): CosmeticData {
  const data = emptyCosmetic();
  const generic = new Set<string>();
  for (const f of filters) {
    if (f.exception) {
      for (const d of f.domains) push(data.exceptions, d, f.selector);
      continue;
    }
    if (f.domains.length === 0) {
      generic.add(f.selector);
      for (const d of f.excludedDomains) push(data.genericExcept, f.selector, d);
      continue;
    }
    for (const d of f.domains) push(data.specific, d, f.selector);
    for (const d of f.excludedDomains) push(data.exceptions, d, f.selector);
  }
  data.generic = [...generic].sort();
  data.genericExcept = sortRecord(data.genericExcept);
  data.specific = sortRecord(data.specific);
  data.exceptions = sortRecord(data.exceptions);
  return data;
}

export function buildScriptletData(filters: readonly ScriptletFilter[]): ScriptletData {
  const data = emptyScriptlets();
  for (const f of filters) {
    if (f.exception) {
      for (const d of f.domains) push(data.exceptions, d, f.name);
      continue;
    }
    for (const d of f.domains) (data.byHost[d] ??= []).push([f.name, f.args, f.excludedDomains]);
  }
  data.byHost = sortRecord(data.byHost, false);
  data.exceptions = sortRecord(data.exceptions);
  return data;
}

/** host and all parent domains: a.b.example.com -> [a.b.example.com, b.example.com, example.com, com] */
export function hostnameChain(hostname: string): string[] {
  const chain: string[] = [];
  let h = hostname.toLowerCase().replace(/\.$/, '');
  while (h) {
    chain.push(h);
    const dot = h.indexOf('.');
    if (dot < 0) break;
    h = h.slice(dot + 1);
  }
  return chain;
}

/** Selectors that apply on `hostname`. `includeGeneric` for mode "complete". */
export function selectorsFor(datas: readonly CosmeticData[], hostname: string, includeGeneric: boolean): string[] {
  const chain = hostnameChain(hostname);
  const excepted = new Set<string>();
  for (const data of datas) for (const h of chain) for (const s of data.exceptions[h] ?? []) excepted.add(s);
  const result = new Set<string>();
  for (const data of datas) {
    for (const h of chain) for (const s of data.specific[h] ?? []) if (!excepted.has(s)) result.add(s);
    if (includeGeneric) {
      for (const s of data.generic) {
        if (excepted.has(s)) continue;
        const ex = data.genericExcept[s];
        if (ex && chain.some((h) => ex.includes(h))) continue;
        result.add(s);
      }
    }
  }
  return [...result];
}

/** Scriptlet calls that apply on `hostname`. */
export function scriptletsFor(datas: readonly ScriptletData[], hostname: string): ScriptletCall[] {
  const chain = hostnameChain(hostname);
  const excepted = new Set<string>();
  for (const data of datas) for (const h of chain) for (const n of data.exceptions[h] ?? []) excepted.add(n);
  if (excepted.has('')) return [];
  const calls: ScriptletCall[] = [];
  const seen = new Set<string>();
  for (const data of datas) {
    for (const h of chain) {
      for (const [name, args, excluded] of data.byHost[h] ?? []) {
        if (excepted.has(name)) continue;
        if (excluded.some((x) => chain.includes(x))) continue;
        const key = JSON.stringify([name, args]);
        if (seen.has(key)) continue;
        seen.add(key);
        calls.push([name, args]);
      }
    }
  }
  return calls;
}

/** Builds a user-origin stylesheet. One rule per selector so an invalid selector only drops itself. */
export function buildHideCss(selectors: readonly string[]): string {
  return selectors.map((s) => `${s}{display:none!important}`).join('\n');
}
