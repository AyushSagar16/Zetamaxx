"use client";

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** A button that stays pressed. On its own it looks like a choice in one of the app's small
 *  lists (the dates window's presets): quiet text, and when pressed a pale fill with a hairline
 *  edge. Inside a `ToggleGroup` it is one segment of that control instead. */
const toggleVariants = cva(
  "inline-flex items-center justify-center gap-1.5 text-xs transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "rounded-lg px-2 text-muted hover:bg-bg hover:text-text data-pressed:bg-bg data-pressed:font-medium data-pressed:text-text data-pressed:shadow-[0_0_0_1px_var(--border)]",
        // A segment: as tall as the group lets it be, white with a hairline edge when chosen.
        segment: "rounded-md px-2.5 text-muted hover:text-text data-pressed:bg-surface data-pressed:text-text data-pressed:shadow-[0_0_0_1px_var(--border)]",
        // One of a row of choices joined edge to edge in a single bordered box (the settings
        // window's durations, in a `ToggleGroup variant="joined"`): square but for the row's two
        // ends, the chosen one tinted blue. Its focus ring is drawn inside it, clear of its
        // neighbours. No radius is set on the square corners, so the ring keeps the 4px corners
        // every focus ring has (globals.css).
        joined:
          "hover:text-text nums px-3 text-sm text-text first:rounded-l-[7px] last:rounded-r-[7px] hover:bg-border/40 focus-visible:-outline-offset-2 data-pressed:bg-accent/10 data-pressed:text-accent-ink data-pressed:shadow-none data-pressed:hover:bg-accent/10",
      },
      size: {
        default: "h-8 pointer-coarse:h-9",
        /** Whatever height the row around it gives. */
        fill: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Toggle({ className, variant = "default", size = "default", ...props }: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return <TogglePrimitive data-slot="toggle" className={cn(toggleVariants({ variant, size }), className)} {...props} />;
}

export { Toggle, toggleVariants };
