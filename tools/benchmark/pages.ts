// SPDX-License-Identifier: GPL-3.0-or-later
// 20 fixed local benchmark pages: replicas of typical news, shop and video pages with ads,
// trackers, CDN assets and content. Deterministic (same HTML every run).

const AD_SCRIPTS = [
  'http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
  'http://www.googletagservices.com/tag/js/gpt.js',
  'http://securepubads.g.doubleclick.net/tag/js/gpt.js',
  'http://c.amazon-adsystem.com/aax2/apstag.js',
  'http://cdn.taboola.com/libtrc/loader.js',
];
const TRACKERS = [
  'http://www.google-analytics.com/analytics.js',
  'http://www.googletagmanager.com/gtm.js?id=GTM-X',
  'http://connect.facebook.net/en_US/fbevents.js',
  'http://static.hotjar.com/c/hotjar-1.js',
  'http://sb.scorecardresearch.com/beacon.js',
];
const CDN = ['http://cdn.bench.test/app.js', 'http://cdn.bench.test/vendor.js', 'http://static.bench.test/style.css', 'http://img.bench.test/hero.jpg'];

export type PageKind = 'news' | 'shop' | 'video';
export const PAGE_COUNT = 20;

export function pageKind(i: number): PageKind {
  return (['news', 'shop', 'video'] as const)[i % 3]!;
}

function paragraphs(n: number, seed: number): string {
  let out = '';
  for (let p = 0; p < n; p++) {
    out += `<p>Abschnitt ${seed}-${p}: ${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(6 + ((seed + p) % 5))}</p>\n`;
  }
  return out;
}

export function benchPage(i: number): string {
  const kind = pageKind(i);
  const ads = AD_SCRIPTS.slice(0, 2 + (i % 4));
  const trackers = TRACKERS.slice(0, 2 + (i % 4));
  const head = [
    `<link rel="stylesheet" href="${CDN[2]}?p=${i}">`,
    ...ads.map((u) => `<script async src="${u}${u.includes('?') ? '&' : '?'}p=${i}"></script>`),
    ...trackers.map((u) => `<script async src="${u}${u.includes('?') ? '&' : '?'}p=${i}"></script>`),
    `<script src="${CDN[1]}?p=${i}"></script>`,
    `<script src="${CDN[0]}?p=${i}"></script>`,
  ].join('\n');
  const slots = Array.from({ length: 3 + (i % 3) }, (_, s) => `<ins class="adsbygoogle" data-ad-client="ca-pub-${i}" data-ad-slot="${s}" style="display:block;height:250px"></ins>`).join('\n');
  const pixels = trackers.map((_, t) => `<img src="http://www.facebook.com/tr?id=${i}${t}&ev=PageView" width="1" height="1" alt="">`).join('\n');
  let main = '';
  if (kind === 'news') main = `<article><h1>Nachricht ${i}</h1><img src="${CDN[3]}?p=${i}" width="800" height="400" alt="">${paragraphs(12, i)}${slots}</article>`;
  if (kind === 'shop') {
    main = `<h1>Shop ${i}</h1><ul>${Array.from({ length: 24 }, (_, k) => `<li><img src="http://img.bench.test/p${k}.jpg?p=${i}" width="160" height="160" alt="Produkt ${k}"> Produkt ${k} – ${(k * 3.17).toFixed(2)} €</li>`).join('')}</ul>${slots}`;
  }
  if (kind === 'video') main = `<h1>Video ${i}</h1><video width="800" height="450" poster="${CDN[3]}?v=${i}" controls></video>${paragraphs(4, i)}${slots}<iframe src="http://ads.bench-adnetwork.test/frame.html?p=${i}" width="300" height="250"></iframe>`;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Bench ${i} (${kind})</title>\n${head}\n</head><body>\n<nav>${Array.from({ length: 10 }, (_, k) => `<a href="/bench/${k}.html">Menü ${k}</a>`).join(' ')}</nav>\n<main>${main}</main>\n${pixels}\n<footer>${paragraphs(2, i + 100)}</footer>\n</body></html>`;
}
