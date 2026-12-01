// SPDX-License-Identifier: GPL-3.0-or-later
// Catalog of bundled scriptlets. Filter lists may only reference these names (and aliases);
// parameters are plain strings. Anything else is rejected by the parser.

export interface ScriptletSpec {
  name: string;
  aliases: string[];
  minArgs: number;
  maxArgs: number;
}

export const SCRIPTLET_CATALOG: readonly ScriptletSpec[] = [
  { name: 'set-constant', aliases: ['set', 'set-constant.js', 'set.js'], minArgs: 2, maxArgs: 3 },
  {
    name: 'abort-on-property-read',
    aliases: ['aopr', 'abort-on-property-read.js', 'aopr.js'],
    minArgs: 1,
    maxArgs: 1,
  },
  { name: 'json-prune', aliases: ['json-prune.js'], minArgs: 1, maxArgs: 3 },
  {
    name: 'no-setTimeout-if',
    aliases: ['nostif', 'no-setTimeout-if.js', 'nostif.js', 'prevent-setTimeout', 'prevent-setTimeout.js'],
    minArgs: 0,
    maxArgs: 2,
  },
  {
    name: 'prevent-fetch',
    aliases: ['no-fetch-if', 'no-fetch-if.js', 'prevent-fetch.js'],
    minArgs: 0,
    maxArgs: 2,
  },
];

const BY_NAME = new Map<string, ScriptletSpec>();
for (const spec of SCRIPTLET_CATALOG) {
  BY_NAME.set(spec.name, spec);
  for (const alias of spec.aliases) BY_NAME.set(alias, spec);
}

export function lookupScriptlet(name: string): ScriptletSpec | undefined {
  return BY_NAME.get(name);
}

/** Maximum length of a single scriptlet argument; longer values are rejected as suspicious. */
export const MAX_SCRIPTLET_ARG_LENGTH = 512;
