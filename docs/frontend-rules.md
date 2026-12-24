# Frontend rules

How screens are built in the Alert Center, so that a new page or a change looks and behaves like the rest. Read this before you add or change anything a reader sees. The interface is React and Tailwind in `src`; the tokens and the parts are in `src/index.css`.

Most rules are checked. `tests/uiRules.test.ts` reads the source (`npm test`), and `e2e/demo/look.spec.ts` checks what needs a browser (`npm run e2e`). Where a rule has a check, its number is given. A rule with no check is still a rule.

## 1. The frame

Every page sits in the same frame, drawn by `App.tsx`. A page never draws a rail, a title or a theme switch of its own.

| Part | What it holds | Where |
|---|---|---|
| Rail | The sections with their counts, the saved views, Settings. It collapses to icons, and is always icons on a narrow screen. | `Sidebar.tsx` |
| Page head | The title, the sample-data chip, and on the alert pages the customer scope. | `TopBar.tsx`, `pageTitle()` in `App.tsx` |
| Cluster | The state of the sync, the refresh interval, the dashboard switches, the P1 alarm, light or dark, sign out. | `TopBar.tsx` |
| Page | Cards on the canvas. The alert pages are figure cards, then one list card, with the side panel beside it. | `App.tsx` |

A new page needs a route in `lib/router.ts`, a title in `pageTitle()`, a Lucide icon and an entry in the rail.

## 2. The parts

Use these before writing a new one. They are classes in `src/index.css`; a utility on the same element still wins (`btn h-7`). If a part is missing, add it there so the next page can use it, and add it to the list in check U9, which also fails when a part is no longer used.

| Need | Part |
|---|---|
| A card | `card` |
| A figure | `fig` inside a `card`, with a `text-caption` name above it (`Kpi` in `dashboard/widgets.tsx`) |
| The name over a group | `label` |
| The main action | `btn btn-primary` (`primaryButton`) |
| Any other button | `btn` (`button`), `btn btn-quiet`, `btn btn-link`, `btn btn-dashed`, smaller with `btn-sm` |
| Confirming a close | `btn btn-ok` (`confirmCloseButton`) |
| Removing something | `btn btn-danger` |
| An icon-only button | `icon-btn`, outlined with `icon-btn-line`, in a row with `icon-btn-sm`, lit with `is-on` |
| A pill that opens a menu | `pill`, with `is-on` when it filters |
| One of a few choices | `seg` holding `seg-item` buttons; the chosen one is lit by `aria-checked`, `aria-selected` or `aria-pressed` |
| A field | `field`, round with `field-pill`. A native `<select>` takes `field` too (U8). |
| What floats over the page | `menu`, with `menu-item` rows (`ui/Popover.tsx` draws the surface) |
| Where a thing stands | `chip` with `chip-crit`, `chip-warn`, `chip-ok`, `chip-info` or `chip-violet`; `PriorityBadge`, `StatusBadge`, `CustomerBadge`, `TagChip` in `ui/badges.tsx` |
| An outcome or a warning | `banner`, `banner-crit`, `banner-warn` |

## 3. Layout and behaviour

There is one main action per card, side panel or form: one filled button, every other button outlined or quiet. Red is for removing something only. The count of filled buttons in the source may only go down (U6).

Choices are pills when there are a few and a menu when the list is long.

A list is rows in a card. The alert table keeps its three densities; a row opens its record in the side panel, which is a card beside the list and lies over it on a narrow screen. It is not a modal, so the list stays usable while it is open.

A page shows figures and lists, not their explanation. Labels, numbers and icons on the main screen; a sentence of explanation goes in a tooltip (`data-tip`), on the Settings page or in the README.

Every list has three states: loading, failed (what failed) and empty (one sentence).

Nothing scrolls sideways on a phone, at 390px wide (checked on every page). A table wider than its card scrolls inside the card, never the page.

A control is a real `button`, `a` or `input`. A group of pills is a `radiogroup`. A decorative icon is `aria-hidden` and an icon-only button has an `aria-label`.

A change of look must not change what a button does: the same action, the same label.

## 4. Style

### Type

Six roles and nothing else (U1 to U3).

| Role | Size and weight | Class |
|---|---|---|
| Page title | 22 / 600 | `text-title` |
| Section | 15 / 600 | `text-section` |
| Body | 14 / 400 | `text-body` |
| Table | 13 / 400, the default | `text-table` |
| Caption | 12 / 400 | `text-caption` |
| Label | 11 / 600, capitals | `label`, or `text-label` |

Weights are 400 or 600. The one exception is the large thin figure, through the class `fig`. Nothing is smaller than 11px. The font is Inter where it is installed, then the system font; no font is shipped.

### Colour

Light and dark, chosen with the button in the cluster or in Settings, and applied before the first paint by `public/theme-init.js`. Every surface colour is built from one hue (`--h`) in `src/index.css`, and both themes define the same tokens (U7).

A view uses the token classes (`bg-panel`, `bg-raised`, `bg-tile`, `text-fg`, `text-muted`, `text-subtle`, `border-line`, `text-accent`, `text-crit`, `text-warn`, `text-ok`, `text-info`, `text-violet` and their `-soft` fills) and writes no fixed colour (U4). The parts of a donut take `--series-1` to `--series-12`.

Red is kept for P1 and for what failed. The selected state (the current section, the chosen pill, the main action) is the gradient `--sel`.

Text holds 4.5:1 against every ground it is used on, in both themes. This is checked in the browser, the priority pills and customer badges included. Add a new pairing to that check.

### Spacing and corners

Spacing runs on 4px: 12 between cards, 12 to 16 inside a card. Corners come from the scale (U5): `rounded-rail` 24 for the rail and the side panel, `rounded-card` 20, `rounded-menu` 14, `rounded-ctl` 10 for fields and rows, `rounded-tag` 6, `rounded-full` for pills. Use a part before writing a radius or a shadow.

Surfaces are solid. There is no blur, so a long table stays cheap to scroll.

### Icons

Icons are Lucide (`lucide-react`), one stroke family. Icons in a row are the same size.

## 5. Before you open a pull request

- Desktop and a 390px phone: nothing overflows, nothing scrolls sideways.
- Light and dark.
- The empty state of every list you touched.
- No button does anything different from before, unless that is the change.
- `npm run typecheck`, `npm test` and `npm run e2e` pass.
- No new sentence of explanation on a page.
