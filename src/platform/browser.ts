// SPDX-License-Identifier: GPL-3.0-or-later
// Thin platform layer (SPEC rule 9, amendment A13). The only module that resolves the global
// extension namespace. Firefox and Safari expose `browser` (promise-based); Chromium exposes
// `chrome` with promise support for all MV3 APIs used here. Optional APIs are detected by
// feature checks, never by browser sniffing.

declare const browser: typeof chrome | undefined;

export const ext: typeof chrome =
  typeof browser !== 'undefined' && browser?.runtime ? browser : chrome;

/** Build target injected by esbuild (only for manifest-level differences, never for API checks). */
declare const __TARGET__: string;
export const BUILD_TARGET: string = typeof __TARGET__ === 'string' ? __TARGET__ : 'chromium';

export function hasFunction(obj: unknown, name: string): boolean {
  return !!obj && typeof (obj as Record<string, unknown>)[name] === 'function';
}

/** declarativeNetRequest constants with fallbacks from the build-time limits. */
export function dnrConstant(name: string, fallback: number): number {
  const value = (ext.declarativeNetRequest as unknown as Record<string, unknown>)?.[name];
  return typeof value === 'number' ? value : fallback;
}
