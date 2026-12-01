// SPDX-License-Identifier: GPL-3.0-or-later
// Bundled scriptlets (M5), own implementation. Runs in the page's MAIN world.
//
// IMPORTANT: `runScriptletCalls` must stay fully self-contained (no references to anything
// outside the function body), because it is also passed as `func` to
// scripting.executeScript({ world: 'MAIN' }), which serializes the function source.
// Arguments are plain strings from filter lists; they are never evaluated as code.

export type ScriptletCallTuple = [name: string, args: string[]];

export function runScriptletCalls(calls: ScriptletCallTuple[]): void {
  const win = window as unknown as Record<string, unknown>;
  const marker = '__syntaxshield_scriptlets__';
  const done = (win[marker] as Set<string> | undefined) ?? new Set<string>();
  try {
    Object.defineProperty(window, marker, { value: done, configurable: false, enumerable: false, writable: false });
  } catch {
    /* already defined */
  }

  const toMatcher = (pattern: string): ((s: string) => boolean) => {
    if (pattern === '' || pattern === '*') return () => true;
    const re = /^\/(.+)\/([gimsu]*)$/.exec(pattern);
    if (re) {
      try {
        const rx = new RegExp(re[1]!, re[2]!.replace('g', ''));
        return (s) => rx.test(s);
      } catch {
        return () => false;
      }
    }
    return (s) => s.includes(pattern);
  };

  const constValue = (raw: string): { ok: boolean; value?: unknown } => {
    switch (raw) {
      case 'undefined': return { ok: true, value: undefined };
      case 'false': return { ok: true, value: false };
      case 'true': return { ok: true, value: true };
      case 'null': return { ok: true, value: null };
      case 'noopFunc': return { ok: true, value: function () { /* noop */ } };
      case 'trueFunc': return { ok: true, value: () => true };
      case 'falseFunc': return { ok: true, value: () => false };
      case 'emptyArr': return { ok: true, value: [] };
      case 'emptyObj': return { ok: true, value: {} };
      case '': case 'emptyStr': return { ok: true, value: '' };
      case '-1': return { ok: true, value: -1 };
      case 'yes': return { ok: true, value: 'yes' };
      case 'no': return { ok: true, value: 'no' };
      default: {
        if (/^\d+$/.test(raw)) {
          const n = Number(raw);
          if (n <= 0x7fff) return { ok: true, value: n };
        }
        return { ok: false };
      }
    }
  };

  /** Waits for each link of a property chain and calls `onLeaf(owner, prop)` on the last link. */
  const trapChain = (owner: Record<string, unknown>, chain: string, onLeaf: (o: Record<string, unknown>, p: string) => void): void => {
    const dot = chain.indexOf('.');
    if (dot < 0) {
      onLeaf(owner, chain);
      return;
    }
    const prop = chain.slice(0, dot);
    const rest = chain.slice(dot + 1);
    const current = owner[prop];
    if (current !== null && (typeof current === 'object' || typeof current === 'function')) {
      trapChain(current as Record<string, unknown>, rest, onLeaf);
      return;
    }
    const desc = Object.getOwnPropertyDescriptor(owner, prop);
    if (desc && !desc.configurable) return;
    let value = current;
    try {
      Object.defineProperty(owner, prop, {
        configurable: true,
        enumerable: true,
        get: () => value,
        set: (v) => {
          value = v;
          if (v !== null && (typeof v === 'object' || typeof v === 'function')) {
            trapChain(v as Record<string, unknown>, rest, onLeaf);
          }
        },
      });
    } catch {
      /* ignore */
    }
  };

  const setConstant = (chain: string, raw: string): void => {
    const c = constValue(raw);
    if (!c.ok || chain === '') return;
    trapChain(win, chain, (owner, prop) => {
      try {
        Object.defineProperty(owner, prop, {
          configurable: false,
          enumerable: true,
          get: () => c.value,
          set: () => { /* ignore writes */ },
        });
      } catch {
        /* ignore */
      }
    });
  };

  const abortOnPropertyRead = (chain: string): void => {
    if (chain === '') return;
    const magic = 'SyntaxShield' + Math.floor(Math.random() * 1e9).toString(36);
    const thrower = () => {
      throw new ReferenceError(magic);
    };
    trapChain(win, chain, (owner, prop) => {
      try {
        Object.defineProperty(owner, prop, { configurable: false, get: thrower, set: () => { /* ignore */ } });
      } catch {
        /* ignore */
      }
    });
    window.addEventListener('error', (ev) => {
      if (typeof ev.message === 'string' && ev.message.includes(magic)) ev.preventDefault();
    });
  };

  const jsonPrune = (propsToRemove: string, requiredProps = ''): void => {
    const remove = propsToRemove.split(/\s+/).filter(Boolean);
    const required = requiredProps.split(/\s+/).filter(Boolean);
    if (remove.length === 0) return;
    const hasPath = (obj: unknown, path: string): boolean => {
      let cur: unknown = obj;
      for (const key of path.split('.')) {
        if (cur === null || typeof cur !== 'object' || !(key in (cur as object))) return false;
        cur = (cur as Record<string, unknown>)[key];
      }
      return true;
    };
    const deletePath = (obj: unknown, parts: string[]): void => {
      if (obj === null || typeof obj !== 'object') return;
      const [head, ...rest] = parts;
      if (head === undefined) return;
      if (head === '[]') {
        if (Array.isArray(obj)) for (const item of obj) deletePath(item, rest);
        return;
      }
      const rec = obj as Record<string, unknown>;
      if (rest.length === 0) {
        delete rec[head];
        return;
      }
      deletePath(rec[head], rest);
    };
    const prune = (obj: unknown): unknown => {
      if (required.length && !required.every((p) => hasPath(obj, p))) return obj;
      for (const p of remove) deletePath(obj, p.split('.'));
      return obj;
    };
    JSON.parse = new Proxy(JSON.parse, {
      apply(target, thisArg, args) {
        return prune(Reflect.apply(target, thisArg, args));
      },
    });
    const respJson = Response.prototype.json;
    Response.prototype.json = new Proxy(respJson, {
      apply(target, thisArg, args) {
        return (Reflect.apply(target, thisArg, args) as Promise<unknown>).then(prune);
      },
    });
  };

  const noSetTimeoutIf = (needle = '', delay = ''): void => {
    if (needle === '' && delay === '') return; // logging-only mode is not supported
    const negateNeedle = needle.startsWith('!');
    const match = toMatcher(negateNeedle ? needle.slice(1) : needle);
    const negateDelay = delay.startsWith('!');
    const delayValue = delay === '' ? null : Number(negateDelay ? delay.slice(1) : delay);
    window.setTimeout = new Proxy(window.setTimeout, {
      apply(target, thisArg, args: unknown[]) {
        const [handler, ms] = args;
        const text = String(handler);
        const needleHit = match(text) !== negateNeedle;
        const delayHit = delayValue === null || (Number(ms ?? 0) === delayValue) !== negateDelay;
        if (needleHit && delayHit) {
          return Reflect.apply(target, thisArg, [() => { /* defused */ }, ms]);
        }
        return Reflect.apply(target, thisArg, args);
      },
    }) as typeof window.setTimeout;
  };

  const preventFetch = (propsToMatch = '', responseBody = ''): void => {
    if (propsToMatch === '') return; // logging-only mode is not supported
    const conditions = propsToMatch.split(/\s+/).filter(Boolean).map((c) => {
      const m = /^(url|method|mode|credentials|body):(.+)$/.exec(c);
      return m ? { key: m[1]!, test: toMatcher(m[2]!) } : { key: 'url', test: toMatcher(c) };
    });
    const body = responseBody === 'emptyObj' ? '{}' : responseBody === 'emptyArr' ? '[]' : '';
    window.fetch = new Proxy(window.fetch, {
      apply(target, thisArg, args: unknown[]) {
        const [input, init] = args as [RequestInfo | URL, RequestInit | undefined];
        const details: Record<string, string> = {
          url: input instanceof Request ? input.url : String(input),
          method: (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase(),
          mode: String(init?.mode ?? ''),
          credentials: String(init?.credentials ?? ''),
          body: typeof init?.body === 'string' ? init.body : '',
        };
        if (conditions.every((c) => c.test(details[c.key] ?? ''))) {
          return Promise.resolve(new Response(body, { status: 200, statusText: 'OK', headers: { 'Content-Type': 'text/plain' } }));
        }
        return Reflect.apply(target, thisArg, args);
      },
    });
  };

  for (const [name, args] of calls) {
    const key = JSON.stringify([name, args]);
    if (done.has(key)) continue;
    done.add(key);
    try {
      switch (name) {
        case 'set-constant': setConstant(args[0] ?? '', args[1] ?? ''); break;
        case 'abort-on-property-read': abortOnPropertyRead(args[0] ?? ''); break;
        case 'json-prune': jsonPrune(args[0] ?? '', args[1] ?? ''); break;
        case 'no-setTimeout-if': noSetTimeoutIf(args[0] ?? '', args[1] ?? ''); break;
        case 'prevent-fetch': preventFetch(args[0] ?? '', args[1] ?? ''); break;
        default: break;
      }
    } catch {
      /* a failing scriptlet must never break the page */
    }
  }
}
