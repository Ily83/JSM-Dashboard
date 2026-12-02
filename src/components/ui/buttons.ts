/**
 * The buttons, as the part classes of index.css (docs/frontend-rules.md).
 *
 * One filled button per card, side panel or form: `primaryButton`. Every other
 * button is outlined or quiet. A utility added beside a part still wins
 * (`cn(button, 'h-7')`), as utilities come after the parts in the stylesheet.
 *
 * Disabled covers both `disabled` and `aria-disabled` (a button that stays
 * focusable while an action runs, so focus has somewhere to return to).
 */

/** Outlined button on a card or bar. */
export const button = 'btn';

/** The one primary action of a step (Confirm, Run, Snooze). */
export const primaryButton = 'btn btn-primary';

/** Confirms closing alerts: the green of the Close icon, as in the detail panel. */
export const confirmCloseButton = 'btn btn-ok';

/** Round icon-only button with an outline; give it an aria-label and a data-tip. */
export const iconButton = 'icon-btn icon-btn-line';

/** Borderless quiet button (Dismiss, Cancel). */
export const quietButton = 'btn btn-quiet';
