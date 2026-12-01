// SPDX-License-Identifier: GPL-3.0-or-later
// Selector suggestion for the element picker (M9). Prefers stable ids/classes, falls back to
// a short structural path. Pure DOM logic (unit-testable with a DOM implementation).

const UNSTABLE = /\d{3,}|^(active|hover|focus|focused|selected|open|visible|show|hidden|is-|js-)/;

function esc(s: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}

function stableId(el: Element): string | null {
  const id = el.id;
  return id && !UNSTABLE.test(id) && id.length < 64 ? `#${esc(id)}` : null;
}

function part(el: Element): string {
  const id = stableId(el);
  if (id) return id;
  let p = el.localName;
  const classes = [...el.classList].filter((c) => !UNSTABLE.test(c) && c.length < 48).slice(0, 2);
  for (const c of classes) p += `.${esc(c)}`;
  const parent = el.parentElement;
  if (parent) {
    const same = [...parent.children].filter((s) => s !== el && s.matches(p));
    if (same.length) {
      const index = [...parent.children].filter((s) => s.localName === el.localName).indexOf(el) + 1;
      p += `:nth-of-type(${index})`;
    }
  }
  return p;
}

export function suggestSelector(el: Element, root: Document = document): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== root.body && cur !== root.documentElement && parts.length < 5) {
    const p = part(cur);
    parts.unshift(p);
    const sel = parts.join(' > ');
    try {
      if (p.startsWith('#') || root.querySelectorAll(sel).length === 1) return sel;
    } catch {
      /* continue with a longer path */
    }
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

export function countMatches(selector: string, root: Document = document): number | null {
  try {
    return root.querySelectorAll(selector).length;
  } catch {
    return null;
  }
}
