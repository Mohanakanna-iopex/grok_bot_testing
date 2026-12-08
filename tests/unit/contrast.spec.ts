import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function lin(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const color = hex.trim();
  assert.match(color, /^#[0-9a-fA-F]{6}$/);
  const parsed = Number.parseInt(color.slice(1), 16);
  const red = (parsed >> 16) & 255;
  const green = (parsed >> 8) & 255;
  const blue = parsed & 255;
  return 0.2126 * lin(red) + 0.7152 * lin(green) + 0.0722 * lin(blue);
}

function contrast(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

function extractBlock(css: string, header: string): string {
  const start = css.indexOf(header);
  assert.notEqual(start, -1, header);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') {
      depth += 1;
    } else if (css[index] === '}') {
      depth -= 1;
      if (depth === 0) {
        return css.slice(open + 1, index);
      }
    }
  }
  throw new Error('unclosed ' + header);
}

function props(block: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) {
    found[match[1]] = match[2].trim();
  }
  return found;
}

const PAIRS: ReadonlyArray<readonly [string, string, number]> = [
  ['--text', '--card', 4.5],
  ['--text', '--bg', 4.5],
  ['--muted', '--card', 4.5],
  ['--muted', '--bg', 4.5],
  ['--accent', '--bg', 4.5],
  ['--accent', '--card', 4.5],
  ['--accent-contrast', '--accent', 4.5],
  ['--focus', '--card', 3],
  ['--focus', '--bg', 3],
  ['--overdue', '--card', 4.5],
  ['--error', '--card', 4.5],
  ['--line', '--card', 3],
  ['--line', '--bg', 3],
  ['--notice-text', '--notice-bg', 4.5],
  ['--notice-line', '--notice-bg', 3],
];

function assertPairs(tokens: Record<string, string>, label: string): void {
  for (const [foreground, background, minimum] of PAIRS) {
    const ratio = contrast(tokens[foreground], tokens[background]);
    assert.ok(
      ratio >= minimum,
      label + ' ' + foreground + ' on ' + background + ' is ' + ratio.toFixed(2) + ', needs ' + minimum,
    );
  }
}

test('light and dark tokens meet WCAG AA contrast', () => {
  const css = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8');
  const light = props(extractBlock(css, ':root {'));
  const dark = props(extractBlock(css, ":root[data-theme='dark']"));
  const systemDark = props(extractBlock(css, ":root:not([data-theme='light'])"));
  assert.deepEqual(dark, systemDark);
  assert.equal(light['--overdue'], '#b00020');
  assert.equal(dark['--overdue'], '#ff8a8a');
  assert.equal(dark['--card'], '#1b2230');
  assertPairs(light, 'light');
  assertPairs(dark, 'dark');
  assert.match(css, /color-scheme:\s*light dark/);
  assert.match(css, /outline:\s*2px solid var\(--focus\)/);
});
