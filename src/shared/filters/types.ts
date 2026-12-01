// SPDX-License-Identifier: GPL-3.0-or-later
// Intermediate representation (IR) of parsed filter rules. Shared by the build-time
// compiler (tools/compiler) and the extension itself (custom filters, quick fixes, M16).

export type ResourceType =
  | 'main_frame' | 'sub_frame' | 'stylesheet' | 'script' | 'image' | 'font' | 'object'
  | 'xmlhttprequest' | 'ping' | 'csp_report' | 'media' | 'websocket' | 'webtransport'
  | 'webbundle' | 'other';

export const ALL_RESOURCE_TYPES: readonly ResourceType[] = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'webtransport', 'webbundle', 'other',
];

export interface NetworkFilter {
  kind: 'network';
  raw: string;
  exception: boolean;
  important: boolean;
  /** `hostname`: pure `||host^` pattern (groupable into requestDomains). */
  pattern:
    | { type: 'hostname'; value: string }
    | { type: 'urlFilter'; value: string }
    | { type: 'regex'; value: string }
    | { type: 'any' };
  matchCase: boolean;
  /** true = third-party only, false = first-party only, undefined = both. */
  thirdParty?: boolean;
  resourceTypes?: ResourceType[];
  excludedResourceTypes?: ResourceType[];
  initiatorDomains?: string[];
  excludedInitiatorDomains?: string[];
  requestDomains?: string[];
  excludedRequestDomains?: string[];
  requestMethods?: string[];
  excludedRequestMethods?: string[];
  /** @@...$document – allow everything on the page (allowAllRequests). */
  document?: boolean;
  /** $removeparam=name (list of exact parameter names). */
  removeParams?: string[];
}

export interface CosmeticFilter {
  kind: 'cosmetic';
  raw: string;
  exception: boolean;
  domains: string[];
  excludedDomains: string[];
  selector: string;
}

export interface ScriptletFilter {
  kind: 'scriptlet';
  raw: string;
  exception: boolean;
  domains: string[];
  excludedDomains: string[];
  /** Canonical catalog name (see scriptlet catalog). */
  name: string;
  args: string[];
}

export interface UnsupportedFilter {
  kind: 'unsupported';
  raw: string;
  reason: string;
}

export type FilterRule = NetworkFilter | CosmeticFilter | ScriptletFilter;
export type ParseResult = FilterRule | UnsupportedFilter | null;
