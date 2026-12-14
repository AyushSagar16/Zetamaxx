"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { cn } from "@/lib/utils";
import { CheckIcon } from "@/components/ui/icons";

/** An 18px box that fills with the accent's ink and pops a white tick in when checked.
 *  `onCheckedChange` gives the new state. */
function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "peer relative flex h-[18px] w-[18px] shrink-0 rounded-[5px] border border-border bg-surface transition-colors duration-150 hover:border-muted data-checked:border-action data-checked:bg-action data-checked:hover:border-action data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator" className="pointer-events-none absolute -inset-px text-white transition-[opacity,scale] duration-150 data-starting-style:scale-50 data-starting-style:opacity-0 data-ending-style:scale-50 data-ending-style:opacity-0 motion-reduce:transition-none">
        <CheckIcon className="h-full w-full" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
