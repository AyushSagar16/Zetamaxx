"use client";

import type { ComponentProps } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";
import { CloseIcon } from "@/components/ui/icons";

// The app's window: a card pinned near the top of the screen (not centred, so it sits in the
// same place on every screen height) over a dimmed page. It eases up into place as the page
// dims, and fades out a little faster (Base UI marks the first and last frames with
// data-starting-style and data-ending-style). No shadow: the border and the dimming set it apart.

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

/** The look of a window. The motion is on the window itself: on something inside it, the slide
 *  would overflow the window for a moment and flash a scrollbar. */
const DIALOG_CONTENT =
  "fixed left-1/2 top-[10vh] z-50 max-h-[calc(100dvh-10vh-1rem)] w-[calc(100%-2rem)] max-w-[26rem] -translate-x-1/2 overflow-y-auto rounded-card border border-border bg-surface p-5 text-text outline-none transition-[opacity,translate] duration-150 data-starting-style:translate-y-1.5 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-100 motion-reduce:transition-none";

/** The square button with the cross, placed in the window's top right corner. */
const DIALOG_CLOSE =
  "absolute right-3 top-3.5 flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-border/40 hover:text-text";

/** The window, with the dimmed page behind it and the close button in its corner. */
function DialogContent({ className, children, ...props }: DialogPrimitive.Popup.Props) {
  return (
    <DialogPrimitive.Portal data-slot="dialog-portal">
      <DialogPrimitive.Backdrop data-slot="dialog-overlay" className="fixed inset-0 z-50 bg-(--scrim) transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-100 motion-reduce:transition-none" />
      <DialogPrimitive.Popup data-slot="dialog-content" className={cn(DIALOG_CONTENT, className)} {...props}>
        {children}
        <DialogPrimitive.Close data-slot="dialog-close" aria-label="Close" className={DIALOG_CLOSE}>
          <CloseIcon />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

/** The title's line. Leaves room on the right for the close button. */
function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="dialog-header" className={cn("flex flex-wrap items-center gap-x-2.5 gap-y-1 pr-9", className)} {...props} />;
}

/** The buttons at the foot, on the right; on a very narrow screen they wrap. */
function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="dialog-footer" className={cn("flex flex-wrap items-center justify-end gap-x-2 gap-y-3 pt-3", className)} {...props} />;
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn("text-base font-semibold", className)} {...props} />;
}

export { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle };
