import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { SpinnerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/** Every button dips a little while it is pressed. The button look as a class string, for links that should look like buttons:
 *  `className={buttonVariants({ variant: "primary" })}`. */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:active:scale-100 data-disabled:active:scale-100 disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50",
  {
    variants: {
      variant: {
        // The main action of a form or a page: white on the dusty blue (`--action`).
        primary: "border border-action bg-action text-white hover:border-action-hover hover:bg-action-hover",
        // A lighter call to action than `primary`, for one that sits beside content rather than ending
        // a form: blue text on a faint blue tint. The tint stays at 8% so the text keeps 4.5:1 on the
        // page; hovering darkens the edge instead of the fill.
        accent: "border border-accent/30 bg-accent/8 text-accent-ink hover:border-accent-ink",
        secondary: "border border-border bg-surface text-text hover:border-muted",
        ghost: "border border-transparent text-muted hover:text-text",
        danger: "border border-border bg-surface text-danger hover:border-danger",
        // The borderless three, for a control in a line of a list, where a full button would
        // outweigh the name beside it: a grey one that fills pale under the pointer (and while the
        // menu it opens is open), the same in the accent's ink, and one that is tinted to begin with.
        quiet: "text-muted hover:bg-border/40 hover:text-text data-popup-open:bg-border/40 data-popup-open:text-text",
        "quiet-accent": "text-accent-ink hover:bg-accent/10",
        tint: "bg-accent/10 text-accent-ink hover:bg-accent/20",
        // Reads as a link: for a small side action beside a form's real buttons.
        link: "font-normal text-accent-ink underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        md: "h-10 px-4",
        /** The height of the small controls (32px), for a button that sits among them. */
        sm: "h-8 px-3",
        /** A small word in a line of a list (28px). */
        xs: "h-7 gap-1 rounded-md px-2",
        /** Square, for a button that holds only an icon. */
        icon: "h-10 w-10",
        "icon-sm": "h-8 w-8 pointer-coarse:h-9 pointer-coarse:w-9",
        // The 8px of padding is on purpose: it draws the icon at 12px in the 28px form, as it was.
        "icon-xs": "h-7 w-7 rounded-md px-2 pointer-coarse:h-9 pointer-coarse:w-9",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  },
);

/** `type` is "button" unless said otherwise (Base UI's default), so a button in a form does not submit it. */
function Button({
  className,
  variant = "secondary",
  size = "md",
  busy = false,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants> & { /** At work on the last press: a spinner before the label, and no more presses. It keeps its full colour, since it is not unavailable. */ busy?: boolean }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), busy && "disabled:cursor-progress disabled:opacity-100 data-disabled:cursor-progress data-disabled:opacity-100", className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {busy && <SpinnerIcon />}
      {children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
