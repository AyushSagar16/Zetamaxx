"use client";

import { useEffect, useMemo, useRef, type ComponentProps } from "react";
import { DayPicker, getDefaultClassNames, type ClassNames, type CustomComponents, type DayButton } from "react-day-picker";
import { cn } from "@/lib/utils";
import { ChevronIcon } from "@/components/ui/icons";

// react-day-picker, drawn as the calendar in the match history's dates window: months 224px
// wide (the full width on a phone), 32px days (36px on a phone), a pale blue
// band under a range with its two ends filled in the accent's ink, today in bold, and days from
// the neighbouring months left out.
//
// It works in Date objects, in the browser's own timezone. The app's days are the player's
// stored local dates: build and read these Dates from their year, month and day (never
// `new Date("YYYY-MM-DD")`, see lib/dates.ts), and never take "today" from the browser's clock.

const NAV_BUTTON =
  "pointer-events-auto flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-bg hover:text-text pointer-coarse:h-9 pointer-coarse:w-9 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent aria-disabled:hover:text-muted";

/** react-day-picker's own class names (`rdp-…`), which each part keeps beside the app's. */
const DEFAULTS = getDefaultClassNames();

/** The day itself: the button inside a day's cell. `day` is taken out so that it does not land
 *  on the <button>; the cell around it already says which day it is (`data-day`). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function CalendarDayButton({ className, day: _day, modifiers, ...props }: ComponentProps<typeof DayButton>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  // An end of a range, or a day chosen on its own.
  const end = modifiers.range_start || modifiers.range_end || (modifiers.selected && !modifiers.range_middle);

  return (
    <button
      ref={ref}
      type="button"
      className={cn(
        "nums relative flex h-9 w-full items-center justify-center rounded-md transition-colors duration-150 disabled:cursor-not-allowed sm:h-8",
        end ? "bg-accent-ink font-medium text-white" : modifiers.range_middle ? "" : "enabled:hover:bg-border/50",
        DEFAULTS.day,
        className,
      )}
      {...props}
    />
  );
}

// The parts react-day-picker is given to draw with. They are defined once, here, and never
// inside `Calendar`: a part made anew on every render is a different component to React, which
// would then rebuild the whole calendar each time (dropping the keyboard's focus with it).
const COMPONENTS: Partial<CustomComponents> = {
  Root: ({ className, rootRef, ...props }) => <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />,
  Chevron: ({ className, orientation }) => <ChevronIcon direction={orientation ?? "right"} className={className} />,
  DayButton: CalendarDayButton,
};

// The classes of each part, likewise worked out once.
const CLASS_NAMES: Partial<ClassNames> = {
  root: cn("w-full sm:w-fit", DEFAULTS.root),
  months: cn("relative flex gap-4", DEFAULTS.months),
  month: cn("flex w-full flex-col sm:w-56", DEFAULTS.month),
  // Over the months' names, an arrow at each end. Only the arrows take the pointer.
  nav: cn("pointer-events-none absolute inset-x-0 top-0 flex justify-between", DEFAULTS.nav),
  button_previous: cn(NAV_BUTTON, DEFAULTS.button_previous),
  button_next: cn(NAV_BUTTON, DEFAULTS.button_next),
  month_caption: cn("flex h-8 items-center justify-center text-xs font-medium", DEFAULTS.month_caption),
  caption_label: cn("select-none", DEFAULTS.caption_label),
  month_grid: cn("w-full border-collapse text-center text-xs", DEFAULTS.month_grid),
  weekdays: cn("flex", DEFAULTS.weekdays),
  weekday: cn("flex h-7 flex-1 select-none items-center justify-center font-normal text-muted", DEFAULTS.weekday),
  week: cn("flex w-full", DEFAULTS.week),
  // The cell carries the band of a range, from cell to cell; the button inside is the day itself.
  day: cn("group/day relative flex-1 select-none p-0", DEFAULTS.day),
  range_start: cn("rounded-l-md bg-accent/10", DEFAULTS.range_start),
  range_middle: cn("bg-accent/10", DEFAULTS.range_middle),
  range_end: cn("rounded-r-md bg-accent/10", DEFAULTS.range_end),
  today: cn("font-semibold", DEFAULTS.today),
  outside: cn("text-muted", DEFAULTS.outside),
  disabled: cn("text-muted opacity-40", DEFAULTS.disabled),
  hidden: cn("invisible", DEFAULTS.hidden),
};

/** The month's name alone heads each month: there are no month or year dropdowns and no week
 *  numbers, so those parts have no classes here. */
function Calendar({ className, classNames, showOutsideDays = false, locale, formatters, components, ...props }: ComponentProps<typeof DayPicker>) {
  const parts = useMemo(() => ({ ...COMPONENTS, ...components }), [components]);
  const names = useMemo(() => (classNames ? { ...CLASS_NAMES, ...classNames } : CLASS_NAMES), [classNames]);
  const language = locale?.code ?? "en-US";
  const formats = useMemo(
    () => ({
      // One letter a day: S M T W T F S.
      formatWeekdayName: (date: Date) => date.toLocaleDateString(language, { weekday: "narrow" }),
      ...formatters,
    }),
    [language, formatters],
  );

  return <DayPicker showOutsideDays={showOutsideDays} className={cn("group/calendar", className)} locale={locale} formatters={formats} classNames={names} components={parts} {...props} />;
}

export { Calendar, CalendarDayButton };
