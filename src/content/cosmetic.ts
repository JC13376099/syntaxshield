// SPDX-License-Identifier: GPL-3.0-or-later
// Isolated-world content script, registered at document_start on granted origins (M4).
// It announces the frame (the background injects user-origin CSS and dynamic scriptlets) and,
// in the top frame, watches for well-known anti-adblock patterns for 15 s (M21 popup hint).
// It never changes the page itself.

import { ext } from '../platform/browser';
import { isProminent, looksLikeAntiAdblockText, looksLikeDetectorScript } from '../shared/antiadblock';

void ext.runtime.sendMessage({ type: 'cosmetic:ready' }).catch(() => undefined);

if (window.top === window) {
  let reported = false;
  const report = () => {
    if (reported) return;
    reported = true;
    observer?.disconnect();
    void ext.runtime.sendMessage({ type: 'antiadblock:detected' }).catch(() => undefined);
  };
  const viewport = () => ({ width: innerWidth, height: innerHeight });
  const check = (el: Element) => {
    if (el instanceof HTMLScriptElement) {
      if (el.src && looksLikeDetectorScript(el.src)) report();
      return;
    }
    if (!(el instanceof HTMLElement)) return;
    const text = el.innerText ?? '';
    if (!text || !looksLikeAntiAdblockText(text)) return;
    const s = getComputedStyle(el);
    if (isProminent({ position: s.position, zIndex: s.zIndex }, el.getBoundingClientRect(), viewport())) report();
  };
  let observer: MutationObserver | null = null;
  const start = () => {
    for (const s of document.scripts) check(s);
    for (const el of document.querySelectorAll('body *')) {
      const s = getComputedStyle(el);
      if (s.position === 'fixed' || s.position === 'sticky') check(el);
    }
    observer = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) if (n instanceof Element) check(n);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => observer?.disconnect(), 15_000);
  };
  // Start only after the load event and when the main thread is idle: the initial scan reads
  // computed styles, which forces layout. Running it at DOMContentLoaded delayed page loads
  // measurably in the benchmark (shop pages +15 % with 4x CPU throttling).
  const idle = (fn: () => void) =>
    typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 200);
  if (document.readyState === 'complete') idle(start);
  else window.addEventListener('load', () => idle(start), { once: true });
}
