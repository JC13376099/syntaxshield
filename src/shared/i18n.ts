// SPDX-License-Identifier: GPL-3.0-or-later
// chrome.i18n helpers for extension pages (SPEC rule 7). German is the default locale.

import { ext } from '../platform/browser';

export function t(key: string, substitutions?: string | string[]): string {
  return ext.i18n.getMessage(key, substitutions) || key;
}

/**
 * Localizes static markup:
 *  data-i18n="key"             -> textContent
 *  data-i18n-aria="key"        -> aria-label
 *  data-i18n-title="key"       -> title
 *  data-i18n-placeholder="key" -> placeholder
 */
export function localize(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n!);
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria!));
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle!);
  for (const el of root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder!);
  document.documentElement.lang = ext.i18n.getUILanguage().startsWith('de') ? 'de' : 'en';
}

export function send<T>(message: unknown): Promise<T> {
  return ext.runtime.sendMessage(message) as Promise<T>;
}
