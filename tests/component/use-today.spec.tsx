// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { useToday, type TodayClock } from '../../hooks/useToday';

function setVisibility(value: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => value,
  });
}

function Harness({ clock }: { clock: TodayClock }) {
  const today = useToday(clock);
  return <p data-testid="today">{today}</p>;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setVisibility('visible');
});

test('useToday reads the local calendar date and refreshes at the next local midnight', () => {
  vi.useFakeTimers();
  let current = new Date(2026, 11, 8, 23, 59, 30);
  const clock = () => current;
  render(<Harness clock={clock} />);
  expect(screen.getByTestId('today').textContent).toBe('2026-12-08');

  current = new Date(2026, 11, 9, 0, 0, 1);
  act(() => {
    vi.advanceTimersByTime(29_000);
  });
  expect(screen.getByTestId('today').textContent).toBe('2026-12-08');

  act(() => {
    vi.advanceTimersByTime(1_000);
  });
  expect(screen.getByTestId('today').textContent).toBe('2026-12-09');
});

test('useToday refreshes when the tab is shown or the window gains focus', () => {
  vi.useFakeTimers();
  let current = new Date(2026, 5, 2, 9, 0, 0);
  const clock = () => current;
  render(<Harness clock={clock} />);
  expect(screen.getByTestId('today').textContent).toBe('2026-06-02');

  current = new Date(2026, 5, 3, 9, 0, 0);
  setVisibility('hidden');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(screen.getByTestId('today').textContent).toBe('2026-06-02');

  setVisibility('visible');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(screen.getByTestId('today').textContent).toBe('2026-06-03');

  current = new Date(2026, 5, 4, 9, 0, 0);
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(screen.getByTestId('today').textContent).toBe('2026-06-04');
});

test('useToday stops its midnight timer after unmount', () => {
  vi.useFakeTimers();
  let current = new Date(2026, 0, 5, 23, 0, 0);
  const clock = () => current;
  const view = render(<Harness clock={clock} />);
  expect(screen.getByTestId('today').textContent).toBe('2026-01-05');
  view.unmount();
  current = new Date(2026, 0, 6, 0, 0, 1);
  act(() => {
    vi.advanceTimersByTime(60 * 60 * 1000);
  });
});
