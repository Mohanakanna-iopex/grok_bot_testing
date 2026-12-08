// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import HomePage from '../../app/page';
import { ThemeToggle } from '../../components/ThemeToggle';
import { THEME_STORAGE_KEY } from '../../lib/theme';
import type { StorageLike } from '../../lib/storage';

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  vi.restoreAllMocks();
});

test('ThemeToggle defaults to System, persists Light or Dark, and restores the buttons', () => {
  localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'system');
  const view = render(<HomePage />);
  expect(screen.getByRole('group', { name: 'Theme' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('false');
  expect(document.documentElement.getAttribute('data-theme')).toBe('system');

  fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
  expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('false');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

  view.unmount();
  document.documentElement.setAttribute('data-theme', 'dark');
  render(<HomePage />);
  expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

  fireEvent.click(screen.getByRole('button', { name: 'Light' }));
  expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  fireEvent.click(screen.getByRole('button', { name: 'System' }));
  expect(document.documentElement.getAttribute('data-theme')).toBe('system');
  expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
});

test('hydration does not apply the system server snapshot', () => {
  localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'dark');
  const seen: string[] = [];
  const observer = new MutationObserver(() => {
    seen.push(document.documentElement.getAttribute('data-theme') || '');
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  render(<HomePage />);
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(seen).not.toContain('system');
  expect(seen).toEqual([]);
  observer.disconnect();
});

test('reading a saved theme does not rewrite data-theme', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'dark');
  document.documentElement.setAttribute('data-theme', 'dark');
  const seen: string[] = [];
  const observer = new MutationObserver(() => {
    seen.push(document.documentElement.getAttribute('data-theme') || '');
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  render(<HomePage />);
  expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(seen).toEqual([]);
  observer.disconnect();
});

test('an unknown saved theme falls back to System', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'blue');
  document.documentElement.setAttribute('data-theme', 'system');
  render(<ThemeToggle />);
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('system');
});

test('a failure to save the theme still switches it', () => {
  const data: Record<string, string> = {};
  const storage: StorageLike = {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem() {
      throw new Error('quota');
    },
  };
  render(<ThemeToggle storage={storage} />);
  fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
  expect(screen.getByRole('button', { name: 'Dark' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  expect(data[THEME_STORAGE_KEY]).toBeUndefined();
});

test('a blocked theme read stays on System and leaves data-theme alone', () => {
  document.documentElement.setAttribute('data-theme', 'dark');
  const storage: StorageLike = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {},
  };
  render(<ThemeToggle storage={storage} />);
  expect(screen.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
});
