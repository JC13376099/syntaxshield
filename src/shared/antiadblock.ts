// SPDX-License-Identifier: GPL-3.0-or-later
// Detection of well-known anti-adblock patterns (M21). Pure functions; the content script feeds
// them with page data. Detection only shows a hint in the popup – it never changes anything.

const TEXT = /(ad ?-?block(er)?|werbeblocker|werbe-blocker|content ?blocker).{0,60}(detected|erkannt|deaktivier|disable|turn off|whitelist|ausschalten|pausier)|(disable|deaktiviere|turn off|ausschalten).{0,40}(ad ?-?block(er)?|werbeblocker)/i;
const SCRIPT = /blockadblock|fuckadblock|adblock-?detect|detect-?adblock|adblockdetector|ad-?block-?checker/i;

export function looksLikeAntiAdblockText(text: string): boolean {
  return TEXT.test(text.slice(0, 2000));
}

export function looksLikeDetectorScript(src: string): boolean {
  return SCRIPT.test(src);
}

/** An overlay or banner the user cannot miss: fixed/sticky or very high z-index, and large. */
export function isProminent(style: { position: string; zIndex: string }, rect: { width: number; height: number }, viewport: { width: number; height: number }): boolean {
  const layered = style.position === 'fixed' || style.position === 'sticky' || Number(style.zIndex) >= 1000;
  const large = rect.width * rect.height >= 0.15 * viewport.width * viewport.height || rect.width >= 0.6 * viewport.width;
  return layered && large;
}
