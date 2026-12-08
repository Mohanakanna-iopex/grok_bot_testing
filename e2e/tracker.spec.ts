import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const APP = '/grok_bot_testing/';
const LIGHT_BG = 'rgb(238, 242, 246)';
const DARK_BG = 'rgb(15, 20, 28)';

type SeedTask = {
  id: string;
  title: string;
  owner: string;
  dueDate: string;
  done: boolean;
  createdAt: number;
};

function localISO(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return date.getUTCFullYear() + '-' + month + '-' + day;
}

function task(overrides: Partial<SeedTask> & Pick<SeedTask, 'id' | 'title'>): SeedTask {
  return {
    owner: 'Priya',
    dueDate: localISO(7),
    done: false,
    createdAt: 1,
    ...overrides,
  };
}

async function seed(page: Page, tasks: SeedTask[], theme?: string): Promise<void> {
  await page.addInitScript(
    ({ storedTasks, storedTheme }) => {
      localStorage.setItem('iopexTaskTracker.v1', JSON.stringify({ version: 1, tasks: storedTasks }));
      if (storedTheme) {
        localStorage.setItem('iopexTaskTracker.theme', storedTheme);
      }
    },
    { storedTasks: tasks, storedTheme: theme },
  );
}

async function openApp(page: Page): Promise<void> {
  await page.goto(APP);
  await expect(page.getByLabel('Title')).toBeEnabled();
}

async function expectSettledBackground(page: Page, color: string): Promise<void> {
  const heading = color === DARK_BG ? 'rgb(158, 197, 255)' : 'rgb(15, 61, 110)';
  await expect(page.locator('body')).toHaveCSS('background-color', color);
  await expect(page.locator('h1')).toHaveCSS('color', heading);
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test('adds, toggles, filters, counts, and deletes a task', async ({ page }) => {
  await openApp(page);
  await expect(page).toHaveTitle('iOPEX Task Tracker');
  await expect(page.locator('#task-counts')).toHaveText('0 tasks · 0 open · 0 done');
  await expect(page.locator('#empty-state')).toHaveText('No tasks yet.');
  await expect(page.getByRole('radio', { name: 'All' })).toBeChecked();

  await page.getByLabel('Title').fill('File taxes');
  await page.getByLabel('Owner').fill('Amir');
  await page.getByLabel('Due date').fill(localISO(10));
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText('File taxes', { exact: true })).toBeVisible();
  await expect(page.locator('#task-counts')).toHaveText('1 task · 1 open · 0 done');
  await expect(page.locator('#live-status')).toHaveText('Task added');
  await expect(page.getByLabel('Title')).toBeFocused();

  await page.reload();
  await expect(page.getByLabel('Title')).toBeEnabled();
  await expect(page.getByText('File taxes', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'All' })).toBeChecked();

  await page.getByRole('checkbox', { name: 'Mark "File taxes" as done' }).check();
  await expect(page.locator('#task-counts')).toHaveText('1 task · 0 open · 1 done');
  await page.getByRole('radio', { name: 'Open' }).check();
  await expect(page.locator('#empty-state')).toHaveText('No open tasks.');
  await expect(page.locator('#task-counts')).toHaveText('1 task · 0 open · 1 done');
  await page.getByRole('radio', { name: 'Done' }).check();
  await expect(page.getByText('File taxes', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'All' }).check();

  await page.getByRole('button', { name: 'Delete task File taxes' }).click();
  await expect(page.locator('#live-status')).toHaveText('Task deleted');
  await expect(page.locator('[data-exiting]')).toHaveCount(0);
  await expect(page.getByText('File taxes', { exact: true })).toHaveCount(0);
  await expect(page.locator('#empty-state')).toHaveText('No tasks yet.');
});

test('loads a v0.1.0 payload and marks overdue only for open past-due tasks', async ({ page }) => {
  const tasks = [
    task({ id: 'past', title: 'Past open', dueDate: localISO(-2), createdAt: 1 }),
    task({ id: 'today', title: 'Due today', dueDate: localISO(0), createdAt: 2 }),
    task({ id: 'later', title: 'Due later', dueDate: localISO(3), createdAt: 3 }),
    task({ id: 'done', title: 'Past done', dueDate: localISO(-5), done: true, createdAt: 4 }),
  ];
  await seed(page, tasks);
  await openApp(page);
  await expect(page.locator('#task-counts')).toHaveText('4 tasks · 3 open · 1 done');
  await expect(page.locator('[data-id="past"]')).toHaveAttribute('data-overdue', 'true');
  await expect(page.locator('[data-id="past"]').getByText('Overdue')).toBeVisible();
  await expect(page.locator('[data-id="today"]')).toHaveAttribute('data-overdue', 'false');
  await expect(page.locator('[data-id="later"]')).toHaveAttribute('data-overdue', 'false');
  await expect(page.locator('[data-id="done"]')).toHaveAttribute('data-overdue', 'false');
  await expect(page.locator('[data-id="done"]').getByText('Overdue')).toHaveCount(0);
});

test('shows the storage notice when localStorage cannot be read', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
      removeItem() {
        throw new Error('blocked');
      },
      key() {
        throw new Error('blocked');
      },
      get length() {
        throw new Error('blocked');
      },
    };
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return blocked;
      },
    });
  });
  await openApp(page);
  await expect(page.locator('#storage-notice')).toHaveText("Tasks can't be saved in this browser.");
  await expect(page.locator('#storage-notice')).toHaveAttribute('role', 'status');
});

test('a failed save says the task is for this visit only', async ({ page }) => {
  await page.addInitScript(() => {
    const data = new Map<string, string>();
    const storage = {
      getItem(key: string) {
        return data.has(key) ? (data.get(key) as string) : null;
      },
      setItem() {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem(key: string) {
        data.delete(key);
      },
      key(index: number) {
        return [...data.keys()][index] ?? null;
      },
      get length() {
        return data.size;
      },
    };
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return storage;
      },
    });
  });
  await openApp(page);
  await page.getByLabel('Title').fill('Visit only');
  await page.getByLabel('Owner').fill('Amir');
  await page.getByLabel('Due date').fill(localISO(4));
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.locator('#live-status')).toHaveText(
    "Task added for this visit only. Tasks can't be saved in this browser.",
  );
  await expect(page.locator('#storage-notice')).toHaveText("Tasks can't be saved in this browser.");
  await expect(page.getByText('Visit only', { exact: true })).toBeVisible();
});

test('a saved dark theme never paints the light background', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('iopexTaskTracker.theme', 'dark');
    const samples: { theme: string | null; bg: string; body: string }[] = [];
    (globalThis as unknown as { __themeSamples: typeof samples }).__themeSamples = samples;
    const take = () => {
      const root = document.documentElement;
      if (!root || root.nodeType !== 1) {
        return;
      }
      samples.push({
        theme: root.getAttribute('data-theme'),
        bg: getComputedStyle(root).backgroundColor,
        body: document.body ? getComputedStyle(document.body).backgroundColor : '',
      });
    };
    try {
      new MutationObserver(take).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    } catch {
      // The init script can run before documentElement is a node. rAF still samples.
    }
    const loop = () => {
      take();
      if (!(globalThis as unknown as { __stopTheme?: boolean }).__stopTheme) {
        requestAnimationFrame(loop);
      }
    };
    requestAnimationFrame(loop);
  });
  await page.goto(APP);
  await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.evaluate(() => {
    (globalThis as unknown as { __stopTheme?: boolean }).__stopTheme = true;
  });
  const samples = await page.evaluate(() => {
    return (globalThis as unknown as { __themeSamples: { theme: string | null; bg: string; body: string }[] }).__themeSamples;
  });
  expect(samples.length).toBeGreaterThan(0);
  expect(samples.some((sample) => sample.theme === 'dark')).toBe(true);
  const flashed = samples.filter((sample) => {
    return sample.theme === 'light' || sample.theme === 'system' || sample.bg === LIGHT_BG || sample.body === LIGHT_BG;
  });
  expect(flashed).toEqual([]);
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);
});

test('the theme toggle persists and does not flash a saved theme', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_BG);
});

test('motion is present, and reduced motion collapses it', async ({ page }) => {
  await seed(page, [task({ id: 'a', title: 'Prepare Q1 report' })]);
  await openApp(page);
  const duration = await page.locator('[data-id="a"]').evaluate((element) => {
    return getComputedStyle(element).animationDuration;
  });
  expect(cssDurationMs(duration)).toBeGreaterThan(100);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(page.getByLabel('Title')).toBeEnabled();
  const reduced = await page.locator('[data-id="a"]').evaluate((element) => {
    return getComputedStyle(element).animationDuration;
  });
  expect(cssDurationMs(reduced)).toBeLessThan(1);
});

function cssDurationMs(value: string): number {
  const amount = Number.parseFloat(value);
  return value.trim().endsWith('ms') ? amount : amount * 1000;
}

test('the page does not scroll sideways at 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seed(page, [task({ id: 'long', title: 'A'.repeat(200), owner: 'B'.repeat(80) })]);
  await openApp(page);
  const widths = await page.evaluate(() => {
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
  expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth);
});

test('axe reports no violations in light and dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openApp(page);
  await expectSettledBackground(page, LIGHT_BG);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  await expectSettledBackground(page, DARK_BG);
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: 'Light' }).click();
  await expectSettledBackground(page, LIGHT_BG);
  await seed(page, [
    task({ id: 'past', title: 'Past open', dueDate: localISO(-1) }),
    task({ id: 'later', title: 'Due later', dueDate: localISO(2), createdAt: 2 }),
  ]);
  await page.reload();
  await expect(page.locator('[data-id="past"]')).toHaveAttribute('data-overdue', 'true');
  await expect(page.locator('[data-id="past"]')).toHaveCSS('opacity', '1');
  await expect(page.getByText('Overdue', { exact: true })).toHaveCSS('opacity', '1');
  await expectSettledBackground(page, LIGHT_BG);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  await expectSettledBackground(page, DARK_BG);
  await expectNoAxeViolations(page);
});

test('axe stays clean with the storage notice and an overdue task', async ({ page }, testInfo) => {
  await page.addInitScript((payload) => {
    const data = new Map<string, string>();
    data.set('iopexTaskTracker.v1', JSON.stringify({ version: 1, tasks: payload }));
    const storage = {
      getItem(key: string) {
        return data.has(key) ? (data.get(key) as string) : null;
      },
      setItem() {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem(key: string) {
        data.delete(key);
      },
      key(index: number) {
        return [...data.keys()][index] ?? null;
      },
      get length() {
        return data.size;
      },
    };
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        return storage;
      },
    });
  }, [task({ id: 'past', title: 'Past open', dueDate: localISO(-1) }), task({ id: 'later', title: 'Due later', dueDate: localISO(2), createdAt: 2 })]);
  await openApp(page);
  await page.getByRole('checkbox', { name: 'Mark "Due later" as done' }).click();
  await expect(page.locator('#storage-notice')).toHaveText("Tasks can't be saved in this browser.");
  await expect(page.locator('[data-id="past"]').getByText('Overdue')).toBeVisible();
  await expectSettledBackground(page, LIGHT_BG);
  await expectNoAxeViolations(page);
  await page.getByRole('button', { name: 'Dark' }).click();
  await expectSettledBackground(page, DARK_BG);
  await expectNoAxeViolations(page);
  if (testInfo.project.name === 'chromium') {
    await page.screenshot({ path: 'test-results/export-notice-dark.png', fullPage: true });
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
    });
    await page.screenshot({ path: 'test-results/export-notice-light.png', fullPage: true });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.screenshot({ path: 'test-results/export-360.png', fullPage: true });
  }
});

test('the exported page runs under the meta CSP', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __csp: string[] }).__csp.push(event.violatedDirective + ' ' + event.blockedURI);
    });
  });
  await openApp(page);
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("script-src 'self' 'unsafe-inline'");
  await page.getByLabel('Title').fill('CSP');
  await page.getByLabel('Owner').fill('Ada');
  await page.getByLabel('Due date').fill(localISO(1));
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByText('CSP', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Dark' }).click();
  const violations = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
  expect(violations).toEqual([]);
  expect(consoleErrors.filter((line) => /content security policy/i.test(line))).toEqual([]);

  const beforePolicy = await page.evaluate(() => {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    const found: string[] = [];
    if (!meta || !meta.parentElement) {
      return found;
    }
    for (const child of meta.parentElement.children) {
      if (child === meta) {
        break;
      }
      if (child instanceof HTMLLinkElement && child.rel === 'stylesheet') {
        found.push('stylesheet ' + new URL(child.href).pathname);
      } else if (child instanceof HTMLLinkElement && child.rel === 'preload') {
        found.push('preload ' + new URL(child.href).pathname);
      } else if (child instanceof HTMLScriptElement && child.src) {
        found.push('script ' + new URL(child.src).pathname);
      } else if (child instanceof HTMLMetaElement) {
        found.push('meta ' + (child.getAttribute('charset') ? 'charset' : child.getAttribute('name') || child.getAttribute('http-equiv') || 'meta'));
      } else {
        found.push(child.tagName.toLowerCase());
      }
    }
    return found;
  });
  // Next emits these same-origin assets before the meta policy, so the policy
  // does not cover them. The kinds are pinned so a new early asset fails here.
  // A hash-based CSP that covers every script is a follow-up.
  expect(beforePolicy.map((item) => item.split(' ')[0])).toEqual([
    'meta',
    'meta',
    'stylesheet',
    'stylesheet',
    'preload',
    'script',
    'script',
    'script',
    'script',
    'script',
  ]);
  const assets = beforePolicy.filter((item) => item !== 'meta charset' && !item.startsWith('meta '));
  expect(assets).toHaveLength(8);
  for (const item of assets) {
    const path = item.split(' ')[1];
    expect(path.startsWith('/grok_bot_testing/')).toBe(true);
  }
  const sameOrigin = await page.evaluate(() => {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    const matches: boolean[] = [];
    if (!meta || !meta.parentElement) {
      return matches;
    }
    for (const child of meta.parentElement.children) {
      if (child === meta) {
        break;
      }
      let raw = '';
      if (child instanceof HTMLLinkElement && (child.rel === 'stylesheet' || child.rel === 'preload')) {
        raw = child.getAttribute('href') || '';
      } else if (child instanceof HTMLScriptElement) {
        raw = child.getAttribute('src') || '';
      }
      if (!raw) {
        continue;
      }
      matches.push(new URL(raw, location.href).origin === location.origin);
    }
    return matches;
  });
  expect(sameOrigin).toHaveLength(8);
  expect(sameOrigin.every(Boolean)).toBe(true);
});

test('forced colors keep open titles clear and selected controls visible', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
  await seed(page, [
    task({ id: 'open', title: 'Write the QA plan', dueDate: localISO(0) }),
    task({ id: 'overdue', title: 'Overdue review', dueDate: localISO(-2), createdAt: 2 }),
    task({ id: 'done', title: 'Shipped thing', dueDate: localISO(-1), done: true, createdAt: 3 }),
  ]);
  await openApp(page);
  await expect(page.locator('[data-id="open"] p').first()).toHaveCSS('text-decoration-line', 'none');
  await expect(page.locator('[data-id="overdue"] p').first()).toHaveCSS('text-decoration-line', 'none');
  await expect(page.locator('[data-id="done"] p').first()).toHaveCSS('text-decoration-line', 'line-through');

  await page.getByRole('radio', { name: 'Open' }).check();
  const filter = page.locator('label').filter({ has: page.getByRole('radio', { name: 'Open' }) });
  const theme = page.getByRole('button', { name: 'System' });
  await expectSelectedOutline(page, filter);
  await expectSelectedOutline(page, theme);
  await expectFocusOutlineDiffers(page, page.getByRole('radio', { name: 'Open' }), filter);
  await expectFocusOutlineDiffers(page, theme, theme);

  const border = await page.getByRole('button', { name: 'Add task' }).evaluate((element) => {
    const style = getComputedStyle(element);
    return { width: style.borderTopWidth, line: style.borderTopStyle };
  });
  expect(border.width).toBe('1px');
  expect(border.line).not.toBe('none');
});

type OutlineReading = {
  color: string;
  style: string;
  width: string;
  offset: string;
};

async function systemColors(page: Page): Promise<{ highlight: string; canvasText: string }> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.forcedColorAdjust = 'none';
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'CanvasText';
    document.body.appendChild(probe);
    const style = getComputedStyle(probe);
    const colors = { highlight: style.backgroundColor, canvasText: style.color };
    probe.remove();
    return colors;
  });
}

async function readOutline(locator: ReturnType<Page['locator']>): Promise<OutlineReading> {
  return locator.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      color: style.outlineColor,
      style: style.outlineStyle,
      width: style.outlineWidth,
      offset: style.outlineOffset,
    };
  });
}

async function expectSelectedOutline(page: Page, locator: ReturnType<Page['locator']>): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  });
  const colors = await systemColors(page);
  const outline = await readOutline(locator);
  expect(outline).toEqual({
    color: colors.highlight,
    style: 'solid',
    width: '2px',
    offset: '-2px',
  });
}

async function focusWithRing(page: Page, target: ReturnType<Page['locator']>): Promise<void> {
  await target.evaluate((element) => {
    const focusable =
      element instanceof HTMLInputElement || element instanceof HTMLButtonElement
        ? element
        : element.querySelector('input, button');
    const node = focusable instanceof HTMLElement ? focusable : element;
    node.focus({ focusVisible: true });
  });
}

async function expectFocusOutlineDiffers(
  page: Page,
  focusTarget: ReturnType<Page['locator']>,
  painted: ReturnType<Page['locator']>,
): Promise<void> {
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  });
  const resting = await readOutline(painted);
  await focusWithRing(page, focusTarget);
  const colors = await systemColors(page);
  const focused = await readOutline(painted);
  expect(focused).toEqual({
    color: colors.canvasText,
    style: 'solid',
    width: '2px',
    offset: '2px',
  });
  expect(focused).not.toEqual(resting);
}

test('a Done double-click keeps focus on the checkbox the first click moved to', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seed(
    page,
    ['A', 'B', 'C', 'D'].map((id, index) => task({ id, title: id, createdAt: index + 1 })),
  );
  await openApp(page);
  await page.getByRole('radio', { name: 'Open' }).check();
  await page.locator('[data-id="B"]').getByText('Done', { exact: true }).dblclick();
  await expect(page.getByRole('checkbox', { name: 'Mark "C" as done' })).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'Mark "C" as done' })).not.toBeChecked();
  await expect(page.locator('[data-id="B"]')).toHaveCount(0);

  await page.getByRole('radio', { name: 'All' }).check();
  await page.locator('[data-id="C"]').getByText('Done', { exact: true }).dblclick();
  await expect(page.getByRole('checkbox', { name: 'Mark "C" as done' })).toBeFocused();
  await expect(page.getByRole('checkbox', { name: 'Mark "C" as done' })).toBeChecked();

  await page.getByRole('checkbox', { name: 'Mark "A" as done' }).dblclick();
  await expect(page.getByRole('checkbox', { name: 'Mark "A" as done' })).toBeFocused();
});
