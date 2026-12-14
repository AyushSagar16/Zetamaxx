"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** The app's small labels. None of them is a control, so none has a hover state. */
const badgeVariants = cva("", {
  variants: {
    variant: {
      // The pill that marks a personal record: white on the accent's ink.
      default: "inline-flex items-center gap-1.5 rounded-full bg-action px-3.5 py-1.5 text-xs font-medium leading-none text-white",
      // A count beside a tab or a heading.
      count: "nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-action px-1.5 text-[11px] font-medium text-white",
      // A filled chip with no border, saying what something is: blue for ranked...
      tint: "inline-flex h-6 cursor-default items-center gap-1.5 rounded-md bg-accent/10 px-2 text-xs font-medium text-accent-ink",
      // ...and grey for anything else.
      quiet: "inline-flex h-6 cursor-default items-center gap-1.5 rounded-md bg-border/50 px-2 text-xs font-medium text-muted",
      // A bordered chip in a line of text: what was custom about a game.
      chip: "rounded-md border border-border bg-bg px-1.5 py-0.5 text-[11px] leading-4",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

function Badge({ className, variant = "default", render, ...props }: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">({ className: cn(badgeVariants({ variant }), className) }, props),
    render,
    state: { slot: "badge", variant },
  });
}

export { Badge };
