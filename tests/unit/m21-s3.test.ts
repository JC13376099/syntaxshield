// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { isProminent, looksLikeAntiAdblockText, looksLikeDetectorScript } from '../../src/shared/antiadblock';
import { buildReportUrl, makeReportUrl } from '../../src/shared/report';

describe('anti-adblock detection (M21)', () => {
  it('recognizes typical messages in German and English', () => {
    expect(looksLikeAntiAdblockText('Wir haben einen Werbeblocker erkannt. Bitte deaktiviere deinen Adblocker.')).toBe(true);
    expect(looksLikeAntiAdblockText('Ad blocker detected! Please whitelist us.')).toBe(true);
    expect(looksLikeAntiAdblockText('Please disable your AdBlock to continue')).toBe(true);
    expect(looksLikeAntiAdblockText('Our newsletter: blocks of text about cooking')).toBe(false);
  });

  it('recognizes detector scripts', () => {
    expect(looksLikeDetectorScript('https://cdn.example/blockadblock.js')).toBe(true);
    expect(looksLikeDetectorScript('https://cdn.example/app.js')).toBe(false);
  });

  it('only counts prominent overlays', () => {
    const vp = { width: 1000, height: 800 };
    expect(isProminent({ position: 'fixed', zIndex: 'auto' }, { width: 1000, height: 800 }, vp)).toBe(true);
    expect(isProminent({ position: 'static', zIndex: 'auto' }, { width: 1000, height: 800 }, vp)).toBe(false);
    expect(isProminent({ position: 'fixed', zIndex: '9' }, { width: 100, height: 40 }, vp)).toBe(false);
  });
});

describe('page broken report link (S3)', () => {
  it('builds a pre-filled issue URL with the hostname only', () => {
    const u = new URL(makeReportUrl('https://github.com/o/r/issues/new', 'news.example', 'optimal', 'basic', '1.0.0', 'chromium')!);
    expect(u.searchParams.get('title')).toBe('Seite kaputt: news.example');
    expect(u.searchParams.get('body')).toContain('optimal / basic');
    expect(u.searchParams.get('body')).not.toContain('http');
  });

  it('is hidden without a configured https tracker', () => {
    expect(makeReportUrl('', 'a', 'b', 'c')).toBeNull();
    expect(makeReportUrl('http://x', 'a', 'b', 'c')).toBeNull();
    expect(buildReportUrl('a', 'b', 'c')).toBeNull();
  });
});
