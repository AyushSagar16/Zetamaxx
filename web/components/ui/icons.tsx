// The app's own hand-drawn glyphs, as the primitives in this folder use them. They replace the
// lucide icons shadcn's components ship with, which are a different weight and would change the look.

import { cn } from "@/lib/utils";

type Props = { className?: string };

/** The tick of a checkbox or a chosen menu item, on the checkbox's 18px grid. */
export function CheckIcon({ className, drawn }: Props & { /** The tick draws itself as it appears. */ drawn?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.75 9.5l2.75 2.75 5.75-6" className={drawn ? "tick-draw" : undefined} />
    </svg>
  );
}

/** The cross that closes a window. */
export function CloseIcon({ className }: Props) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true" className={className}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

const CHEVRONS = {
  left: "M8.5 3 4.5 7l4 4",
  right: "m5.5 3 4 4-4 4",
  up: "m3 8.5 4-4 4 4",
  down: "m3 5.5 4 4 4-4",
};

/** The arrow of a pager, a calendar or a menu that opens further. */
export function ChevronIcon({ direction = "right", className }: Props & { direction?: keyof typeof CHEVRONS }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={CHEVRONS[direction]} />
    </svg>
  );
}

/** Three dots: pages left out of a pager. */
export function DotsIcon({ className }: Props) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
      <circle cx="3" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="13" cy="8" r="1.25" />
    </svg>
  );
}

/** A flame: a streak. */
export function FlameIcon({ className }: Props) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6.3.6c.3 1.9-.5 2.9-1.5 3.9C3.7 5.6 2.5 6.7 2.5 8.3A3.5 3.5 0 0 0 6 11.7a3.5 3.5 0 0 0 3.5-3.5c0-1.2-.5-2.2-1.1-3-.2.7-.6 1.2-1.1 1.5C7.6 4.6 7.4 2.3 6.3.6Z" />
    </svg>
  );
}

/** A ring with an arc going round it: something is being waited for. With reduced motion it
 *  turns slowly rather than not at all, since the turning is what it says. */
export function SpinnerIcon({ className }: Props) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      className={cn("shrink-0 animate-spin [animation-duration:700ms] motion-reduce:[animation-duration:2s]", className)}
    >
      <circle cx="8" cy="8" r="6" opacity="0.3" />
      <path d="M8 2a6 6 0 0 1 6 6" />
    </svg>
  );
}

/** The Enter key's symbol, as a hint on a button that Enter presses it. */
export function EnterIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="opacity-70"
    >
      <path d="M13 3.5v4a2 2 0 0 1-2 2H3.5" />
      <path d="M6 7 3.5 9.5 6 12" />
    </svg>
  );
}
