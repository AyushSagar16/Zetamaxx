// Shared chart styling: muted axes, no gridline clutter, exact values in tooltips.

export const AXIS_TICK = { fill: "var(--muted)", fontSize: 12 };
export const AXIS_LINE = { stroke: "var(--border)" };
export const LINE_WIDTH = 1.5;

/** Fixed per-member colours for group charts, in assignment order (the members chart uses the
 *  first five). The order
 *  keeps neighbouring colours distinguishable for colour-blind readers
 *  (checked with a palette validator), so do not reorder or extend it. */
export const MEMBER_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6", "#e34948"];

/** Light to dark steps of the accent's blue for "how many": the activity heatmap. */
export const HEAT_COLORS = ["var(--border)", "#c7d3ea", "#8ea7d6", "#3e6bbd", "#264579"];

/** The custom games' part of a bar of games on the admin dashboard, over the accent of the
 *  ranked part: one of the heatmap's lighter steps of the same blue. */
export const CUSTOM_BAR = HEAT_COLORS[2];

/** The box of a chart's tooltip: the same one the `Tooltip` primitive draws. */
export { tooltipBoxClass as TOOLTIP_BOX } from "@/components/ui/tooltip-box";
