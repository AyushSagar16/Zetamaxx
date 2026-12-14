import { cn } from "@/lib/utils";

/** The Zetamaxx mark: a z inside a clock's ring that is running down, in the accent, on no
 *  tile. The ring starts at twelve and has 72% of its time left; the part already spent is the
 *  same ring, faint. The same drawing as app/icon.svg (the favicon) and scripts/brand.mjs,
 *  which makes the link card and the other icons from it. */
export function Logo({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="2 2 28 28"
      fill="none"
      stroke="var(--accent)"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("shrink-0", className)}
    >
      <circle cx="16" cy="16" r="12.4" strokeWidth="3.2" strokeOpacity=".25" />
      <circle cx="16" cy="16" r="12.4" strokeWidth="3.2" pathLength="100" strokeDasharray="72 100" transform="rotate(-90 16 16)" />
      <path d="M11.6 11.6h8.8l-8.8 8.8h8.8" strokeWidth="2.7" />
    </svg>
  );
}
