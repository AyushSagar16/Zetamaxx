"use client";

import type { CSSProperties, ReactNode } from "react";
import { Toaster as Sonner, toast as sonnerToast, type ToasterProps } from "sonner";
import { cn } from "@/lib/utils";

// The app's toasts, on sonner: small bordered boxes at the bottom centre of the window, three
// at most, each for five seconds, the newest lowest. sonner's own look is not used at all: each
// toast is drawn here, and globals.css ("Toasts") centres them and shortens sonner's motion.

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      position="bottom-center"
      visibleToasts={3}
      duration={5000}
      // Every toast in full, one above the other, rather than a pile that opens on hover.
      expand
      gap={8}
      offset={16}
      mobileOffset={16}
      // The widest a toast gets (max-w-md).
      style={{ "--width": "28rem" } as CSSProperties}
      {...props}
    />
  );
}

/** Shows a toast. An error is in the danger colour. Returns sonner's id for it. */
function toast(message: ReactNode, kind: "info" | "error" = "info") {
  return sonnerToast.custom(() => (
    <div
      data-slot="toast"
      data-kind={kind}
      className={cn("pointer-events-auto max-w-md rounded-lg border bg-surface px-4 py-2.5 font-sans text-sm", kind === "error" ? "border-danger text-danger" : "border-border text-text")}
    >
      {message}
    </div>
  ));
}

export { Toaster, toast };
