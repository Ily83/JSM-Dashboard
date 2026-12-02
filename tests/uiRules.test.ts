import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The checks behind docs/frontend-rules.md. Each one names its rule (U1, U2, ...),
 * so a failure points at the paragraph to read.
 *
 * They read the source as text: what a view writes in its class names, and the
 * tokens of src/index.css. What needs a browser (contrast, a phone's width, the
 * theme switch) is checked in e2e/demo/look.spec.ts.
 */

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'src');

function files(dir: string, ext: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, ext);
    return entry.name.endsWith(ext) ? [path] : [];
  });
}

const VIEWS = files(SRC, '.tsx').map((path) => ({ name: relative(ROOT, path), text: readFileSync(path, 'utf8') }));
const CSS = readFileSync(join(SRC, 'index.css'), 'utf8');

/** Every place a pattern occurs in the views, as "file:line  text". */
function found(pattern: RegExp): string[] {
  return VIEWS.flatMap(({ name, text }) =>
    text.split('\n').flatMap((line, i) => (pattern.test(line) ? [`${name}:${i + 1}  ${line.trim().slice(0, 120)}`] : [])),
  );
}

/** The declarations of one rule block of the stylesheet, as name -> value. */
function block(selector: string): Map<string, string> {
  const start = CSS.indexOf(`${selector} {`);
  expect(start, `${selector} block in index.css`).toBeGreaterThanOrEqual(0);
  const body = CSS.slice(start, CSS.indexOf('\n}', start));
  return new Map([...body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2]]));
}

describe('frontend rules', () => {
  it('U1: text sizes are the six roles', () => {
    // text-title, text-section, text-body, text-table, text-caption, text-label; the large figure is the class fig.
    expect(found(/(^|[\s"'`:])text-(xs|sm|base|lg|xl|\dxl|\[\d[^\]]*\])(?=[\s"'`]|$)/)).toEqual([]);
  });

  it('U2: weights are 400 or 600', () => {
    expect(found(/\bfont-(thin|extralight|light|medium|bold|extrabold|black)\b/)).toEqual([]);
  });

  it('U3: nothing is smaller than 11px', () => {
    const small = [...CSS.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1])).filter((px) => px < 11);
    expect(small).toEqual([]);
    for (const role of ['title', 'section', 'body', 'table', 'caption', 'label']) {
      const size = /--text-ROLE:\s*(\d+)px/.source.replace('ROLE', role);
      expect(Number(new RegExp(size).exec(CSS)?.[1]), `--text-${role}`).toBeGreaterThanOrEqual(11);
    }
  });

  it('U4: a view writes no fixed colour', () => {
    expect(found(/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b(?!\w)|\b(?:rgba?|hsla?|oklch|oklab)\(/)).toEqual([]);
    // Tailwind's own palette is not the app's: bg-red-500, text-slate-400 ...
    expect(found(/\b(?:bg|text|border|outline|ring|fill|stroke)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/)).toEqual([]);
  });

  it('U5: corners come from the scale', () => {
    // rail 24, card 20, menu 14, ctl 10, tag 6, full for pills. rounded-sm and rounded-t are for marks in a chart.
    const allowed = /^rounded-(?:full|rail|card|menu|ctl|tag|sm|t|none|br-\[20px\])$/;
    const odd = VIEWS.flatMap(({ name, text }) =>
      [...text.matchAll(/(?<=[\s"'`:])rounded(?:-[a-z0-9]+)*(?:-\[[^\]]+\])?(?=[\s"'`]|$)/gm)].filter((m) => !allowed.test(m[0])).map((m) => `${name}  ${m[0]}`),
    );
    expect(odd).toEqual([]);
  });

  it('U6: the filled button is rare (the count may only go down)', () => {
    // One main action per card, side panel or form. A new card may raise this; a second filled button in a card may not.
    const filled = VIEWS.reduce((sum, { text }) => sum + (text.match(/btn-primary|\bprimaryButton\b/g)?.length ?? 0), 0);
    expect(filled).toBeLessThanOrEqual(27);
  });

  it('U7: light and dark define the same colours', () => {
    const light = block(':root');
    const dark = block("[data-theme='dark']");
    const themed = [
      '--bg', '--panel', '--raised', '--hover', '--tile', '--tile-hover', '--line', '--line-strong',
      '--fg', '--fg-muted', '--fg-subtle', '--accent', '--on-accent', '--sel', '--on-sel', '--sel-glow',
      '--crit', '--warn', '--ok', '--info', '--violet', '--soft', '--p2', '--p3',
      '--shadow-card', '--shadow', '--glow', '--fig-lo', '--chevron', '--badge-l-bg', '--badge-l-fg', '--badge-s',
    ];
    for (const token of themed) {
      expect(light.has(token), `${token} in :root`).toBe(true);
      expect(dark.has(token), `${token} in dark`).toBe(true);
    }
    // And nothing is themed in dark only.
    expect([...dark.keys()].filter((token) => !light.has(token))).toEqual([]);
  });

  it('U8: a list of choices is not a bare native select', () => {
    // A native <select> keeps its own menu, and takes the look of a field through the class.
    const bare = VIEWS.flatMap(({ name, text }) =>
      // The opening tag ends at a ">" that is not the arrow of a handler.
      [...text.matchAll(/<select\b[\s\S]*?(?<!=)>(?=\s*[\n{<])/g)]
        .filter((m) => !/className=\{?(?:cn\()?["'`]?[^}"'`]*\b(?:field|select|input)\b/.test(m[0]))
        .map((m) => `${name}  ${m[0].slice(0, 100)}`),
    );
    expect(bare).toEqual([]);
  });

  it('U9: every part of the stylesheet is used', () => {
    const parts = ['card', 'menu', 'menu-item', 'label', 'fig', 'btn', 'btn-primary', 'btn-ok', 'btn-danger', 'btn-quiet', 'btn-link', 'btn-dashed',
      'btn-sm', 'icon-btn', 'icon-btn-line', 'icon-btn-sm', 'pill', 'seg', 'seg-item', 'field', 'field-pill', 'chip', 'chip-crit', 'chip-warn',
      'chip-ok', 'chip-info', 'chip-violet', 'banner', 'banner-crit', 'banner-warn', 'rail', 'nav-item', 'nav-count', 'cluster'];
    const sources = [...VIEWS.map((v) => v.text), ...files(SRC, '.ts').map((path) => readFileSync(path, 'utf8'))].join('\n');
    for (const part of parts) {
      expect(CSS.includes(`.${part} {`) || CSS.includes(`.${part},`), `.${part} is defined`).toBe(true);
      expect(new RegExp(`(?<=[\\s"'\`])${part}(?=[\\s"'\`])`).test(sources), `.${part} is used`).toBe(true);
    }
  });
});
