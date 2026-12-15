import type { ReactNode } from "react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// The app's own page furniture, built on the primitives in components/ui.

export function PageShell({ title, actions, children }: { title?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-content flex-1 px-4 py-8">
      {(title || actions) && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          {title && <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>}
          {actions}
        </div>
      )}
      {children}
    </main>
  );
}

/** A page that is one thing to read and act on (an invite, a challenge): one narrow column between the header and the footer, a little above the
 *  middle (more room is kept under it than over it): dead centre reads as too low. */
export function NarrowPage({
  children,
  busy = false,
  fromTop = false,
  className,
}: {
  children: ReactNode;
  busy?: boolean;
  /** Set down from the header by a share of the window instead of centred, so that the start of the
   *  column stays put whatever its length. */
  fromTop?: boolean;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "mx-auto flex w-full max-w-content flex-1 flex-col items-center px-6",
        fromTop ? "pt-[clamp(2rem,6vh,6rem)] sm:pb-10" : "justify-center pb-24 pt-8 [@media(max-height:900px)]:pb-12",
      )}
      aria-busy={busy || undefined}
    >
      <div className={cn("w-full max-w-sm", className)}>{children}</div>
    </main>
  );
}

/** A card with a heading line: the title on the left and, on the right, `aside` (a control, a
 *  legend). A card with neither is just `Card` from components/ui/card. */
export function TitledCard({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      {(title || aside) && (
        <CardHeader>
          {title && <CardTitle>{title}</CardTitle>}
          {aside}
        </CardHeader>
      )}
      {children}
    </Card>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted">{children}</p>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="py-6 text-center text-sm text-danger">
      {children}
    </p>
  );
}
