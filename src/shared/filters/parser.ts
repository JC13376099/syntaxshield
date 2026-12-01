// SPDX-License-Identifier: GPL-3.0-or-later
// Parser for Adblock Plus / uBlock Origin style filter syntax into the shared IR.
// Used at build time (tools/compiler) and at runtime (custom filters, quick fixes, M16).
// The parser never evaluates list content; everything is treated as data.

import { lookupScriptlet, MAX_SCRIPTLET_ARG_LENGTH } from '../scriptlets/catalog';
import type {
  CosmeticFilter,
  NetworkFilter,
  ParseResult,
  ResourceType,
  ScriptletFilter,
  UnsupportedFilter,
} from './types';
import { ALL_RESOURCE_TYPES } from './types';

const unsupported = (raw: string, reason: string): UnsupportedFilter => ({ kind: 'unsupported', raw, reason });

// ---------------------------------------------------------------------------------------------
// Domains

const HOSTNAME_RE = /^[a-z0-9]([a-z0-9_-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9_-]*[a-z0-9])?)*$/;

/** Normalizes a hostname (lowercase, IDN → punycode). Returns undefined if invalid. */
export function normalizeHostname(input: string): string | undefined {
  let host = input.trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  if (host === '') return undefined;
  // IPv6 literals are not supported in domain options.
  if (host.includes(':')) return undefined;
  if (!/^[\x00-\x7f]*$/.test(host)) {
    try {
      host = new URL(`http://${host}/`).hostname;
    } catch {
      return undefined;
    }
  }
  return HOSTNAME_RE.test(host) ? host : undefined;
}

interface DomainList {
  include: string[];
  exclude: string[];
  dropped: string[];
}

function parseDomainList(value: string, separator: string): DomainList {
  const result: DomainList = { include: [], exclude: [], dropped: [] };
  for (const part of value.split(separator)) {
    const entry = part.trim();
    if (entry === '') continue;
    const negated = entry.startsWith('~');
    const name = negated ? entry.slice(1) : entry;
    // Entity (example.*) and regex domains cannot be expressed in DNR.
    if (name.endsWith('.*') || name.startsWith('/')) {
      result.dropped.push(entry);
      continue;
    }
    const host = normalizeHostname(name);
    if (!host) {
      result.dropped.push(entry);
      continue;
    }
    (negated ? result.exclude : result.include).push(host);
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Cosmetic + scriptlet filters

const COSMETIC_RE = /^([^\s/|^$#@"'=]*)(#@?#\+js\(|#@?#\^|#@?#|#@?\?#|#@?\$\??#|#@?%#|\$@?\$)(.*)$/;

const PROCEDURAL_MARKERS = [
  ':has-text(', ':-abp-', ':xpath(', ':matches-css', ':upward(', ':remove(', ':style(',
  ':min-text-length(', ':watch-attr(', ':matches-attr(', ':matches-path(', ':others(',
  ':matches-prop(', ':if(', ':if-not(', ':nth-ancestor(', ':contains(', ':remove-attr(',
  ':remove-class(', ':matches-media(', ':shadow(', ':-ext-',
];

/** Rejects selectors that could inject CSS declarations or are obviously not selectors. */
export function validateSelector(selector: string): string | undefined {
  if (selector.trim() === '') return 'empty selector';
  if (/[{}]/.test(selector)) return 'selector contains braces';
  if (selector.includes('/*')) return 'selector contains comment';
  if (/[\x00-\x1f]/.test(selector)) return 'selector contains control characters';
  for (const marker of PROCEDURAL_MARKERS) {
    if (selector.includes(marker)) return `procedural cosmetic operator ${marker.replace('(', '')}`;
  }
  if (selector.length > 4096) return 'selector too long';
  return undefined;
}

/** Splits scriptlet arguments on unescaped commas; supports quoted arguments. */
export function splitScriptletArgs(body: string): string[] {
  const args: string[] = [];
  let current = '';
  let quote: string | null = null;
  let atStart = true;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (ch === '\\' && i + 1 < body.length) {
      const next = body[i + 1]!;
      if (next === ',' || next === '\\' || next === quote) {
        current += next;
        i++;
        atStart = false;
        continue;
      }
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
        continue;
      }
      current += ch;
      continue;
    }
    if (atStart && (ch === '"' || ch === "'")) {
      quote = ch;
      atStart = false;
      continue;
    }
    if (ch === ',') {
      args.push(current.trim());
      current = '';
      atStart = true;
      continue;
    }
    if (atStart && ch === ' ') continue;
    atStart = false;
    current += ch;
  }
  args.push(current.trim());
  return args;
}

function parseCosmetic(raw: string, domainPart: string, separator: string, body: string): ParseResult {
  const exception = separator.includes('@');
  if (separator.startsWith('$')) return unsupported(raw, 'HTML filtering ($$) is not supported');
  if (separator.endsWith('^')) return unsupported(raw, 'HTML filtering (##^) is not supported');
  if (separator.includes('?')) return unsupported(raw, 'extended/procedural cosmetic filter (#?#)');
  if (separator.includes('$')) return unsupported(raw, 'CSS injection / snippet filter (#$#) is not supported');
  if (separator.includes('%')) return unsupported(raw, 'AdGuard JavaScript filter (#%#) is not allowed');

  const domains = parseDomainList(domainPart, ',');
  if (domains.include.length === 0 && domains.dropped.length > 0 && domains.exclude.length === 0) {
    return unsupported(raw, `unsupported domain syntax: ${domains.dropped.join(',')}`);
  }

  if (separator.endsWith('+js(')) {
    if (!body.endsWith(')')) return unsupported(raw, 'malformed scriptlet');
    const args = splitScriptletArgs(body.slice(0, -1));
    const name = args.shift() ?? '';
    if (exception && name === '') {
      const filter: ScriptletFilter = {
        kind: 'scriptlet', raw, exception, domains: domains.include, excludedDomains: domains.exclude,
        name: '', args: [],
      };
      return filter;
    }
    const spec = lookupScriptlet(name);
    if (!spec) return unsupported(raw, `scriptlet not in catalog: ${name}`);
    if (exception) {
      // Exceptions disable a scriptlet by name on the given domains, regardless of arguments.
      const filter: ScriptletFilter = {
        kind: 'scriptlet', raw, exception, domains: domains.include, excludedDomains: domains.exclude,
        name: spec.name, args: [],
      };
      return filter;
    }
    if (args.length === 1 && args[0] === '' && spec.minArgs === 0) args.length = 0;
    if (args.length < spec.minArgs || args.length > spec.maxArgs) {
      return unsupported(raw, `wrong number of arguments for ${spec.name}`);
    }
    for (const arg of args) {
      if (arg.length > MAX_SCRIPTLET_ARG_LENGTH) return unsupported(raw, 'scriptlet argument too long');
      if (/[\x00-\x1f]/.test(arg)) return unsupported(raw, 'scriptlet argument contains control characters');
    }
    if (!exception && domains.include.length === 0) {
      return unsupported(raw, 'generic scriptlet (no domain) is not supported');
    }
    const filter: ScriptletFilter = {
      kind: 'scriptlet', raw, exception, domains: domains.include, excludedDomains: domains.exclude,
      name: spec.name, args,
    };
    return filter;
  }

  const selector = body.trim();
  const invalid = validateSelector(selector);
  if (invalid) return unsupported(raw, invalid);
  if (exception && domains.include.length === 0) {
    return unsupported(raw, 'generic cosmetic exception is not supported');
  }
  const filter: CosmeticFilter = {
    kind: 'cosmetic', raw, exception, domains: domains.include, excludedDomains: domains.exclude, selector,
  };
  return filter;
}

// ---------------------------------------------------------------------------------------------
// Network filters

const TYPE_OPTIONS: Record<string, ResourceType[]> = {
  script: ['script'],
  image: ['image'],
  stylesheet: ['stylesheet'],
  css: ['stylesheet'],
  object: ['object'],
  'object-subrequest': ['object'],
  xmlhttprequest: ['xmlhttprequest'],
  xhr: ['xmlhttprequest'],
  subdocument: ['sub_frame'],
  frame: ['sub_frame'],
  ping: ['ping'],
  beacon: ['ping'],
  media: ['media'],
  font: ['font'],
  websocket: ['websocket'],
  other: ['other'],
  webtransport: ['webtransport'],
  webbundle: ['webbundle'],
  csp_report: ['csp_report'],
};

const UNSUPPORTED_OPTIONS = new Set([
  'popup', 'popunder', 'csp', 'redirect', 'redirect-rule', 'rewrite', 'replace', 'header', 'permissions',
  'urltransform', 'uritransform', 'urlskip', 'inline-script', 'inline-font', 'strict1p', 'strict3p',
  'strict-first-party', 'strict-third-party', 'empty', 'mp4', 'cname', 'ipaddress', 'reason',
  'generichide', 'ghide', 'elemhide', 'ehide', 'specifichide', 'shide', 'genericblock', 'webrtc',
  'network', 'jsinject', 'content', 'extension', 'stealth', 'cookie', 'hls', 'jsonprune', 'app',
  'sitekey', 'rewrite', 'xmlprune',
]);

const IGNORED_OPTIONS = new Set(['_', '__', '___']);

const HOSTS_LINE_RE = /^(?:0\.0\.0\.0|127\.0\.0\.1|::1?|::)\s+([^\s#]+)/;
const BARE_HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

function findOptionsIndex(body: string): number {
  // Regex filters (/.../ or /.../$opts) may contain "$" inside the expression.
  if (body.startsWith('/')) {
    const end = body.lastIndexOf('/$');
    if (end > 0) return end + 1;
    if (body.length > 2 && body.endsWith('/')) return -1;
  }
  return body.lastIndexOf('$');
}

function validateRegex(source: string): string | undefined {
  if (/\(\?<?[=!]/.test(source)) return 'regex lookaround is not supported by DNR (RE2)';
  if (/\\[1-9]/.test(source)) return 'regex backreference is not supported by DNR (RE2)';
  if (source.length > 1000) return 'regex too long';
  try {
    new RegExp(source);
  } catch {
    return 'invalid regex';
  }
  return undefined;
}

function parseNetwork(raw: string, line: string): ParseResult {
  // hosts-file entries ("0.0.0.0 example.com") and bare hostnames (as in malware domain lists)
  const hosts = HOSTS_LINE_RE.exec(line);
  const bare = !hosts && BARE_HOST_RE.test(line) ? line : undefined;
  const hostEntry = hosts?.[1] ?? bare;
  if (hostEntry !== undefined) {
    const host = normalizeHostname(hostEntry);
    if (!host || host === 'localhost' || host === '0.0.0.0') return null;
    const filter: NetworkFilter = {
      kind: 'network', raw, exception: false, important: false, matchCase: false,
      pattern: { type: 'hostname', value: host }, resourceTypes: [...ALL_RESOURCE_TYPES],
    };
    return filter;
  }

  let body = line;
  const exception = body.startsWith('@@');
  if (exception) body = body.slice(2);

  let optionsText = '';
  const optIdx = findOptionsIndex(body);
  if (optIdx >= 0) {
    optionsText = body.slice(optIdx + 1);
    body = body.slice(0, optIdx);
  }

  const filter: NetworkFilter = {
    kind: 'network', raw, exception, important: false, matchCase: false, pattern: { type: 'any' },
  };

  // ---- options
  const types = new Set<ResourceType>();
  const excludedTypes = new Set<ResourceType>();
  if (optionsText !== '') {
    for (const rawOpt of optionsText.split(',')) {
      const opt = rawOpt.trim();
      if (opt === '') continue;
      const eq = opt.indexOf('=');
      const name = (eq >= 0 ? opt.slice(0, eq) : opt).toLowerCase();
      const value = eq >= 0 ? opt.slice(eq + 1) : '';
      const negated = name.startsWith('~');
      const key = negated ? name.slice(1) : name;

      if (IGNORED_OPTIONS.has(key)) continue;
      if (key === 'badfilter') return unsupported(raw, 'badfilter directive');
      const typeList = TYPE_OPTIONS[key];
      if (typeList) {
        for (const t of typeList) (negated ? excludedTypes : types).add(t);
        continue;
      }
      switch (key) {
        case 'document':
        case 'doc':
          if (negated) return unsupported(raw, 'negated $document is not supported');
          if (exception) filter.document = true;
          else types.add('main_frame');
          continue;
        case 'all':
          for (const t of ALL_RESOURCE_TYPES) types.add(t);
          continue;
        case 'third-party':
        case '3p':
          filter.thirdParty = !negated;
          continue;
        case 'first-party':
        case '1p':
          filter.thirdParty = negated;
          continue;
        case 'match-case':
          filter.matchCase = !negated;
          continue;
        case 'important':
          filter.important = true;
          continue;
        case 'domain':
        case 'from': {
          const d = parseDomainList(value, '|');
          if (d.include.length === 0 && d.exclude.length === 0) {
            return unsupported(raw, `unsupported domain syntax: ${value}`);
          }
          if (d.include.length === 0 && d.dropped.some((x) => !x.startsWith('~'))) {
            return unsupported(raw, `unsupported domain syntax: ${d.dropped.join('|')}`);
          }
          if (d.include.length) filter.initiatorDomains = d.include;
          if (d.exclude.length) filter.excludedInitiatorDomains = d.exclude;
          continue;
        }
        case 'to': {
          const d = parseDomainList(value, '|');
          if (d.include.length === 0 && d.exclude.length === 0) return unsupported(raw, `unsupported $to: ${value}`);
          if (d.include.length) filter.requestDomains = d.include;
          if (d.exclude.length) filter.excludedRequestDomains = d.exclude;
          continue;
        }
        case 'denyallow': {
          const d = parseDomainList(value, '|');
          if (d.include.length === 0) return unsupported(raw, `unsupported $denyallow: ${value}`);
          filter.excludedRequestDomains = [...(filter.excludedRequestDomains ?? []), ...d.include];
          continue;
        }
        case 'method': {
          const inc: string[] = [];
          const exc: string[] = [];
          for (const m of value.toLowerCase().split('|')) {
            if (m.startsWith('~')) exc.push(m.slice(1));
            else if (m) inc.push(m);
          }
          if (inc.length) filter.requestMethods = inc;
          if (exc.length) filter.excludedRequestMethods = exc;
          continue;
        }
        case 'removeparam':
        case 'queryprune': {
          if (negated) return unsupported(raw, 'negated $removeparam');
          if (exception) return unsupported(raw, '$removeparam exception is not supported');
          if (value === '' || value.startsWith('~') || value.startsWith('/') || /[|*]/.test(value)) {
            return unsupported(raw, 'only plain parameter names are supported in $removeparam');
          }
          filter.removeParams = [value];
          continue;
        }
        default:
          if (UNSUPPORTED_OPTIONS.has(key)) return unsupported(raw, `unsupported option $${key}`);
          return unsupported(raw, `unknown option $${key}`);
      }
    }
  }

  if (types.size > 0) {
    for (const t of excludedTypes) types.delete(t);
    if (types.size === 0) return unsupported(raw, 'resource types cancel each other out');
    filter.resourceTypes = [...types].sort();
  } else if (excludedTypes.size > 0) {
    filter.excludedResourceTypes = [...excludedTypes].sort();
  }

  // ---- pattern
  if (body === '' || body === '*' || body === '|' || body === '||') {
    filter.pattern = { type: 'any' };
  } else if (body.length > 2 && body.startsWith('/') && body.endsWith('/')) {
    const source = body.slice(1, -1);
    const invalid = validateRegex(source);
    if (invalid) return unsupported(raw, invalid);
    filter.pattern = { type: 'regex', value: source };
  } else {
    if (!/^[\x20-\x7e]+$/.test(body)) return unsupported(raw, 'non-ASCII URL pattern');
    if (body.startsWith('||*')) return unsupported(raw, 'pattern "||*" is not supported by DNR');
    const hostMatch = /^\|\|([a-z0-9.-]+)\^(\|)?$/i.exec(body);
    const host = hostMatch ? normalizeHostname(hostMatch[1]!) : undefined;
    if (host && host.includes('.')) {
      filter.pattern = { type: 'hostname', value: host };
    } else {
      filter.pattern = { type: 'urlFilter', value: filter.matchCase ? body : body.toLowerCase() };
    }
  }

  if (filter.removeParams && filter.pattern.type === 'regex') {
    return unsupported(raw, '$removeparam with regex pattern is not supported');
  }

  // A rule matching everything must be constrained by something.
  if (
    filter.pattern.type === 'any' &&
    !filter.initiatorDomains &&
    !filter.requestDomains &&
    !filter.removeParams &&
    !(filter.exception && filter.document)
  ) {
    return unsupported(raw, 'filter would match every request');
  }
  if (filter.document && filter.pattern.type === 'any' && !filter.initiatorDomains) {
    return unsupported(raw, '$document exception without pattern');
  }
  return filter;
}

// ---------------------------------------------------------------------------------------------

/** Parses one filter line. Returns null for comments, headers and empty lines. */
export function parseFilter(input: string): ParseResult {
  const line = input.trim();
  if (line === '' || line.startsWith('!') || line.startsWith('[')) return null;
  if (line.startsWith('#') && !/^#@?[#?$%]/.test(line)) return null; // hosts-file comment
  if (line.startsWith('!#') ) return null;

  const cosmetic = COSMETIC_RE.exec(line);
  if (cosmetic) {
    return parseCosmetic(line, cosmetic[1]!, cosmetic[2]!, cosmetic[3]!);
  }
  return parseNetwork(line, line);
}

export interface ParsedList {
  rules: import('./types').FilterRule[];
  unsupported: UnsupportedFilter[];
}

export type FilterEnv = 'chromium' | 'firefox' | 'safari';

/** Evaluates a uBO `!#if` expression (supports !, &&, || without parentheses). */
export function evalPreprocessor(expr: string, env: FilterEnv): boolean {
  const truthy = new Set<string>([`env_${env}`, 'env_mv3', 'true']);
  return expr.split('||').some((conj) =>
    conj.split('&&').every((term) => {
      let t = term.trim();
      let neg = false;
      while (t.startsWith('!')) {
        neg = !neg;
        t = t.slice(1).trim();
      }
      if (t.startsWith('(') || t.endsWith(')')) t = t.replace(/[()]/g, '');
      return truthy.has(t) !== neg;
    }),
  );
}

/** Parses a whole list. Applies $badfilter directives and `!#if` preprocessor blocks. */
export function parseList(text: string, env: FilterEnv = 'chromium'): ParsedList {
  const lines = text.split(/\r?\n/);
  const badfilters = new Set<string>();
  for (const l of lines) {
    const t = l.trim();
    const m = /^(.*)\$(.*)$/.exec(t);
    if (!m) continue;
    const opts = m[2]!.split(',');
    if (!opts.includes('badfilter')) continue;
    const rest = opts.filter((o) => o !== 'badfilter');
    badfilters.add(rest.length ? `${m[1]}$${rest.join(',')}` : m[1]!);
  }

  const rules: import('./types').FilterRule[] = [];
  const unsupportedRules: UnsupportedFilter[] = [];
  // Stack of active flags for nested !#if blocks.
  const stack: boolean[] = [];
  const active = () => stack.every(Boolean);
  for (const l of lines) {
    const t = l.trim();
    if (t.startsWith('!#if ')) {
      stack.push(evalPreprocessor(t.slice(5), env));
      continue;
    }
    if (t.startsWith('!#else')) {
      if (stack.length) stack[stack.length - 1] = !stack[stack.length - 1];
      continue;
    }
    if (t.startsWith('!#endif')) {
      stack.pop();
      continue;
    }
    if (!active()) continue;
    if (t.startsWith('!#include')) continue;
    if (badfilters.has(t)) continue;
    const result = parseFilter(t);
    if (!result) continue;
    if (result.kind === 'unsupported') {
      if (result.reason !== 'badfilter directive') unsupportedRules.push(result);
      continue;
    }
    rules.push(result);
  }
  return { rules, unsupported: unsupportedRules };
}
