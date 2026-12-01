// SPDX-License-Identifier: GPL-3.0-or-later
// "Page is broken" report link (S3). Builds a pre-filled GitHub issue URL; the extension never
// sends anything itself – the user decides on GitHub whether to submit. Only the hostname is
// included (no full URL, no page content). The tracker URL comes from package.json "bugs.url"
// at build time; without it the link is hidden.

declare const __REPORT_URL__: string | undefined;
export const REPORT_URL = typeof __REPORT_URL__ === 'string' ? __REPORT_URL__ : '';

export function buildReportUrl(host: string, modeBefore: string, modeAfter: string, version = '', browser = ''): string | null {
  return makeReportUrl(REPORT_URL, host, modeBefore, modeAfter, version, browser);
}

export function makeReportUrl(base: string, host: string, modeBefore: string, modeAfter: string, version = '', browser = ''): string | null {
  if (!base.startsWith('https://')) return null;
  const title = `Seite kaputt: ${host}`;
  const body = [
    `**Website:** ${host}`,
    `**Filtermodus vorher / nachher:** ${modeBefore} / ${modeAfter}`,
    version ? `**SyntaxShield-Version:** ${version}` : '',
    browser ? `**Browser:** ${browser}` : '',
    '',
    '**Was funktioniert nicht?**',
    '(bitte beschreiben)',
  ].filter(Boolean).join('\n');
  const u = new URL(base);
  u.searchParams.set('title', title);
  u.searchParams.set('body', body);
  u.searchParams.set('labels', 'seite-kaputt');
  return u.href;
}
