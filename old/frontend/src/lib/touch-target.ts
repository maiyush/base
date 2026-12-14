/**
 * A 44×44 px touch area without changing the drawing (DECISIONS #47,
 * `_standards/frontend.md` §10.2): an invisible, centered `::after`, the size
 * of the control and never smaller than 44 px. A control already larger than 44 keeps
 * an area equal to it. The `relative` yields to whoever positions the control
 * (`absolute`, `sticky`), because `cn` merges the position classes.
 *
 * From the kit: `Button` and `Toggle`. A stacked list item (menu, sidebar) is left
 * out: the area would invade the neighbors above and below.
 */
export const TOUCH_TARGET =
  'relative after:absolute after:top-1/2 after:left-1/2 after:size-full after:min-h-11 after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2'
