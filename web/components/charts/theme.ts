// Shared chart styling: muted axes, no gridline clutter, exact values in tooltips.

export const AXIS_TICK = { fill: "var(--muted)", fontSize: 12 };
export const AXIS_LINE = { stroke: "var(--border)" };
export const LINE_WIDTH = 1.5;

/** Fixed per-member colours for group charts, in assignment order (the members chart uses the
 *  first five). The order
 *  keeps neighbouring colours distinguishable for colour-blind readers
 *  (checked with a palette validator), so do not reorder or extend it. The colours themselves
 *  are in globals.css, a set for each theme. */
export const MEMBER_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `var(--member-${slot})`);

/** Steps of the accent's blue for "how many", none to most: the activity heatmap. In
 *  globals.css, a set for each theme (darker with more in the light, lighter in the dark). */
export const HEAT_COLORS = [0, 1, 2, 3, 4].map((step) => `var(--heat-${step})`);

/** The custom games' part of a bar of games on the admin dashboard, over the accent of the
 *  ranked part: one of the heatmap's lighter steps of the same blue. */
export const CUSTOM_BAR = HEAT_COLORS[2];

/** The box of a chart's tooltip: the same one the `Tooltip` primitive draws. */
export { tooltipBoxClass as TOOLTIP_BOX } from "@/components/ui/tooltip-box";
