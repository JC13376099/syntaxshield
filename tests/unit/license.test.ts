// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { appStoreCompatible } from '../../tools/compiler/license';

describe('appStoreCompatible (D3)', () => {
  it('accepts dual-licensed, permissive and own lists', () => {
    expect(appStoreCompatible({ license: 'GPL-3.0-or-later OR CC-BY-SA-3.0' })).toBe(true);
    expect(appStoreCompatible({ license: 'MIT AND CC0-1.0' })).toBe(true);
    expect(appStoreCompatible({ license: 'CC-BY-3.0' })).toBe(true);
    expect(appStoreCompatible({ license: 'GPL-3.0-or-later', local: true })).toBe(true);
  });
  it('rejects GPL-only third-party lists', () => {
    expect(appStoreCompatible({ license: 'GPL-3.0' })).toBe(false);
    expect(appStoreCompatible({ license: 'GPL-3.0-or-later' })).toBe(false);
    expect(appStoreCompatible({ license: 'GPL-3.0 AND CC0-1.0' })).toBe(false);
  });
  it('drops exactly the uBO lists from the shipped catalog', () => {
    const lists = (JSON.parse(fs.readFileSync('tools/compiler/lists.json', 'utf8')) as { lists: { id: string; license: string; local?: boolean }[] }).lists;
    expect(lists.filter((l) => !appStoreCompatible(l)).map((l) => l.id).sort()).toEqual(['ubo-filters', 'ubo-privacy']);
  });
});
