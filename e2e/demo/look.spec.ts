import { expect, test } from '../fixtures';

/**
 * The parts of docs/frontend-rules.md that need a browser: contrast in light
 * and dark, a phone's width, and the theme switch. The rest is checked as text
 * by tests/uiRules.test.ts.
 */

const PAGES = [
  ['#/all', 'Alert Center'],
  ['#/history', 'Alert history'],
  ['#/workflows', 'Workflows'],
  ['#/notifications', 'Alert notifications'],
  ['#/settings', 'Settings'],
] as const;

test('text holds 4.5:1 on every ground it is used on, in light and dark', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();

  const result = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    // Paints the grounds in order, then the text colour, so a see-through colour is measured as it is seen.
    const painted = (layers: string[]) => {
      context.clearRect(0, 0, 1, 1);
      for (const layer of layers) {
        context.fillStyle = layer;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((value) => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (text: string, grounds: string[]) => {
      const a = luminance(painted([...grounds, text]));
      const b = luminance(painted(grounds));
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const probe = document.createElement('div');
    document.body.appendChild(probe);
    const colour = (expression: string) => {
      probe.style.color = expression;
      return getComputedStyle(probe).color;
    };
    const token = (name: string) => colour(`var(${name})`);

    const pairs: Array<[string, string[]]> = [];
    for (const text of ['--fg', '--fg-muted', '--fg-subtle']) {
      for (const ground of ['--bg', '--panel', '--raised', '--hover', '--accent-soft', '--crit-row']) pairs.push([text, [ground]]);
      pairs.push([text, ['--panel', '--tile']], [text, ['--panel', '--tile-hover']]);
    }
    for (const text of ['--accent', '--crit', '--warn', '--ok', '--info', '--violet']) {
      for (const ground of ['--panel', '--bg', '--hover']) pairs.push([text, [ground]]);
      pairs.push([text, [`${text}-soft`]]);
    }
    for (const text of ['--p1', '--p2', '--p3', '--p4', '--p5']) {
      for (const ground of ['--panel', '--hover', '--crit-row', '--accent-soft']) pairs.push([text, [ground]]);
    }
    pairs.push(['--on-accent', ['--accent']], ['--panel', ['--crit']]);

    const low: string[] = [];
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset.theme = theme;
      for (const [text, grounds] of pairs) {
        const value = ratio(token(text), grounds.map(token));
        if (value < 4.5) low.push(`${theme}: ${text} on ${grounds.join(' + ')} is ${value.toFixed(2)}`);
      }
      // The priority pills: the text on its own tint, over a plain, a hovered and a critical row.
      for (const [text, share] of [['--p2', 16], ['--p3', 14], ['--p4', 12]] as const) {
        for (const ground of ['--panel', '--hover', '--crit-row']) {
          const value = ratio(token(text), [token(ground), colour(`color-mix(in srgb, var(${text}) ${share}%, transparent)`)]);
          if (value < 4.5) low.push(`${theme}: ${text} on its tint over ${ground} is ${value.toFixed(2)}`);
        }
      }
      // Customer badges take any hue.
      for (let hue = 0; hue < 360; hue += 15) {
        probe.style.setProperty('--ch', String(hue));
        const value = ratio(colour('hsl(var(--ch) 80% var(--badge-l-fg))'), [colour('hsl(var(--ch) var(--badge-s) var(--badge-l-bg))')]);
        if (value < 4.5) low.push(`${theme}: customer badge at hue ${hue} is ${value.toFixed(2)}`);
      }
    }
    probe.remove();
    return { checked: pairs.length, low };
  });

  expect(result.checked).toBeGreaterThan(60);
  expect(result.low).toEqual([]);
});

test('the selected state keeps its ink readable on both ends of its gradient', async ({ page }) => {
  await page.goto('/');
  const current = page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]');
  await expect(current).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
    const low = await current.evaluate((element) => {
      const style = getComputedStyle(element);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const luminance = (css: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = css;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
          const v = value / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ink = luminance(style.color);
      // The stops of the gradient, as the browser resolved them.
      const stops = style.backgroundImage.match(/(?:oklch|oklab|rgba?|lab|lch|color)\([^()]*\)/g) ?? [];
      return stops
        .map((stop) => {
          const ground = luminance(stop);
          return { stop, value: (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05) };
        })
        .filter((entry) => entry.value < 4.5)
        .map((entry) => `${entry.stop} is ${entry.value.toFixed(2)}`)
        .concat(stops.length < 2 ? ['no gradient found'] : []);
    });
    expect(low, theme).toEqual([]);
  }
});

test('nothing scrolls sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [hash, title] of PAGES) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('heading', { level: 1 })).toHaveText(title);
    // The page itself is loaded on first visit: measure once it is there.
    await page.waitForLoadState('networkidle');
    const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(size.scroll, `${hash} is wider than the screen`).toBeLessThanOrEqual(size.client);
  }
});

test('the theme button switches between dark and light and the choice is kept', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const canvas = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const dark = await canvas();

  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  expect(await canvas()).not.toBe(dark);

  // Applied before the first paint on the next visit.
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});
