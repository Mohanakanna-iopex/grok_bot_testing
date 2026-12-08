import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { withBasePath } from '../../lib/base-path';
import type { StorageLike } from '../../lib/storage';
import {
  THEME_STORAGE_KEY,
  applyTheme,
  isThemePreference,
  readThemePreference,
  resolveTheme,
  writeThemePreference,
  type ThemePreference,
} from '../../lib/theme';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function memoryStorage(initial?: Record<string, string>, fail: 'get' | 'set' | null = null): StorageLike & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem(key: string) {
      if (fail === 'get') {
        throw new Error('blocked');
      }
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key: string, value: string) {
      if (fail === 'set') {
        throw new Error('quota');
      }
      data[key] = String(value);
    },
  };
}

function runThemeInit(getItem: () => string | null): string | undefined {
  const attrs: Record<string, string> = {};
  const sandbox = {
    localStorage: { getItem },
    document: {
      documentElement: {
        setAttribute(name: string, value: string) {
          attrs[name] = value;
        },
      },
    },
  };
  vm.runInContext(fs.readFileSync(path.join(root, 'public/theme-init.js'), 'utf8'), vm.createContext(sandbox));
  return attrs['data-theme'];
}

test('theme preference defaults to system and only stores light, dark, or system', () => {
  assert.equal(readThemePreference(), 'system');
  assert.equal(writeThemePreference('dark'), false);
  assert.equal(readThemePreference(null), 'system');
  assert.equal(readThemePreference({}), 'system');
  assert.equal(readThemePreference(memoryStorage()), 'system');
  assert.equal(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: 'blue' })), 'system');
  assert.equal(readThemePreference(memoryStorage({ [THEME_STORAGE_KEY]: 'dark' })), 'dark');
  assert.equal(readThemePreference(memoryStorage(undefined, 'get')), 'system');
  assert.equal(isThemePreference('system'), true);
  assert.equal(isThemePreference('light'), true);
  assert.equal(isThemePreference('nope'), false);

  const store = memoryStorage();
  assert.equal(writeThemePreference('dark', store), true);
  assert.equal(store.data[THEME_STORAGE_KEY], 'dark');
  assert.equal(writeThemePreference('light', store), true);
  assert.equal(writeThemePreference('system', null), false);
  assert.equal(writeThemePreference('dark', {}), false);
  assert.equal(writeThemePreference('dark', memoryStorage(undefined, 'set')), false);
  assert.equal(writeThemePreference('nope' as ThemePreference, store), false);
  assert.equal(store.data[THEME_STORAGE_KEY], 'light');
});

test('system follows the OS, and a saved choice does not', () => {
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
});

test('applyTheme sets data-theme and ignores a missing document', () => {
  const attrs: Record<string, string> = {};
  applyTheme('dark', {
    setAttribute(name, value) {
      attrs[name] = value;
    },
  });
  assert.equal(attrs['data-theme'], 'dark');
  applyTheme('system', null);
  applyTheme('nope' as ThemePreference, {
    setAttribute(name, value) {
      attrs[name] = value;
    },
  });
  assert.equal(attrs['data-theme'], 'dark');
  assert.doesNotThrow(() => {
    applyTheme('light');
  });
});

test('theme-init sets data-theme before paint from the saved preference', () => {
  assert.equal(runThemeInit(() => null), 'system');
  assert.equal(runThemeInit(() => 'dark'), 'dark');
  assert.equal(runThemeInit(() => 'light'), 'light');
  assert.equal(runThemeInit(() => 'system'), 'system');
  assert.equal(runThemeInit(() => 'blue'), 'system');
  assert.equal(
    runThemeInit(() => {
      throw new Error('blocked');
    }),
    'system',
  );

  const source = fs.readFileSync(path.join(root, 'public/theme-init.js'), 'utf8');
  assert.match(source, /iopexTaskTracker\.theme/);
  assert.doesNotMatch(source, /innerHTML|eval\(|new Function|document\.write/);
  const layout = fs.readFileSync(path.join(root, 'app/layout.tsx'), 'utf8');
  assert.match(layout, /CONTENT_SECURITY_POLICY/);
  assert.match(layout, /httpEquiv="Content-Security-Policy"/);
  assert.match(layout, /script-src 'self' 'unsafe-inline'/);
  assert.match(layout, /style-src 'self' 'unsafe-inline'/);
  assert.match(layout, /object-src 'none'/);
  assert.match(layout, /theme-init\.js/);
  assert.match(layout, /withBasePath\('\/favicon\.svg'\)/);
  assert.match(layout, /rel="icon"/);
  assert.match(layout, /withBasePath/);
  assert.doesNotMatch(layout, /from 'next\/script'/);
  assert.doesNotMatch(layout, /dangerouslySetInnerHTML/);
  const favicon = fs.readFileSync(path.join(root, 'public/favicon.svg'), 'utf8');
  assert.match(favicon, /<svg\b/);
  assert.doesNotMatch(favicon, /<script|onload=|javascript:/i);
});

test('withBasePath prefixes public assets and can be cleared', () => {
  const previous = process.env.NEXT_PUBLIC_BASE_PATH;
  delete process.env.NEXT_PUBLIC_BASE_PATH;
  assert.equal(withBasePath('/theme-init.js'), '/grok_bot_testing/theme-init.js');
  assert.equal(withBasePath('theme-init.js'), '/grok_bot_testing/theme-init.js');
  process.env.NEXT_PUBLIC_BASE_PATH = '';
  assert.equal(withBasePath('/theme-init.js'), '/theme-init.js');
  process.env.NEXT_PUBLIC_BASE_PATH = '/';
  assert.equal(withBasePath('/theme-init.js'), '/theme-init.js');
  process.env.NEXT_PUBLIC_BASE_PATH = '/custom/';
  assert.equal(withBasePath('/theme-init.js'), '/custom/theme-init.js');
  if (previous === undefined) {
    delete process.env.NEXT_PUBLIC_BASE_PATH;
  } else {
    process.env.NEXT_PUBLIC_BASE_PATH = previous;
  }
});
