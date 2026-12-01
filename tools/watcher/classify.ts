// SPDX-License-Identifier: GPL-3.0-or-later
// Rule-based relevance classification (default) for the platform watcher.

import type { Item, Source } from './fetchers';

export type Relevance = 'hoch' | 'mittel' | 'niedrig';
export const RELEVANCE_ORDER: Relevance[] = ['niedrig', 'mittel', 'hoch'];
export const atLeast = (r: Relevance, min: Relevance) => RELEVANCE_ORDER.indexOf(r) >= RELEVANCE_ORDER.indexOf(min);

export interface Classification {
  relevance: Relevance;
  matched: string[];
  reason: string;
  summary: string;
  action: string;
}

const HIGH = /deprecat|\bremov(e|ed|al|ing)\b|breaking|\bbreak(s|ing)?\b|end[- ]of[- ]life|sunset|no longer (be )?(supported|available|allowed)|will stop|phase[d]? ?out|manifest v4|\bmv4\b|disabled by default|kill ?switch|policy update|violation/i;
const MEDIUM = /\bnew\b|introduc|now available|launch|\badd(ed|s)?\b|\bsupport(s|ed)?\b|\bship(s|ped|ping)?\b|origin trial|available in|enabl(e|ed|es)/i;

/** Returns the keywords found in the text (case-insensitive; short all-caps keywords match as whole words). */
export function matchKeywords(text: string, keywords: readonly string[]): string[] {
  return keywords.filter((k) =>
    /^[A-Z0-9]{2,4}$/.test(k) ? new RegExp(`\\b${k}\\b`).test(text) : text.toLowerCase().includes(k.toLowerCase()),
  );
}

export function suggestedAction(relevance: Relevance, source: Source): string {
  if (source.policy) {
    return `Phase 0 für diesen Store wiederholen: geänderte Abschnitte lesen und docs/policy-review.md prüfen (${source.policyRows ?? 'betroffene Spalte'}). Bei Verbot oder Unklarheit: Entscheidung beim Maintainer einholen (Stopp-Regel).`;
  }
  switch (relevance) {
    case 'hoch':
      return 'Auswirkung auf SyntaxShield prüfen (Kompatibilität, Limits, Berechtigungen, Phase-0-Matrix). Bei Bruch: Fix-Branch mit Regressionstest; Frühwarn-Workflow manuell starten.';
    case 'mittel':
      return 'Prüfen, ob die Neuerung nutzbar ist (z. B. neue Regelbedingung → tools/compiler/limits.json und Ausgabemodul erweitern; Feature-Erkennung in M14 ergänzen).';
    default:
      return 'Zur Kenntnis nehmen; keine Maßnahme nötig.';
  }
}

export function classify(item: Item, source: Source, keywords: readonly string[]): Classification | null {
  const text = `${item.title}\n${item.summary}`;
  if (source.policy) {
    return {
      relevance: 'hoch',
      matched: [],
      reason: 'Änderung an einer Store-Richtlinienseite',
      summary: item.summary,
      action: suggestedAction('hoch', source),
    };
  }
  const matched = matchKeywords(text, keywords);
  if (matched.length === 0) return null;
  const relevance: Relevance = HIGH.test(text) ? 'hoch' : MEDIUM.test(text) ? 'mittel' : 'niedrig';
  const reason =
    relevance === 'hoch' ? 'Hinweis auf Bruch oder Abkündigung' : relevance === 'mittel' ? 'Hinweis auf neue nutzbare Funktion' : 'Information';
  return { relevance, matched, reason, summary: item.summary, action: suggestedAction(relevance, source) };
}
