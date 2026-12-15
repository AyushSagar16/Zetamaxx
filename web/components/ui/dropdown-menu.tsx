"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { POPUP_MOTION } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The app's small menu: a white box with a border and no shadow, as wide as its longest item,
// whose items are 32px lines that turn pale under the pointer or the arrow keys. It arrives
// and leaves like the app's other floating boxes (POPUP_MOTION).

const MENU_CONTENT = "max-h-(--available-height) overflow-y-auto rounded-lg border border-border bg-surface p-1 text-text outline-none";
const MENU_ITEM =
  "relative flex h-8 cursor-default select-none items-center gap-2 whitespace-nowrap rounded-md px-3 text-sm transition-colors duration-150 data-highlighted:bg-bg data-disabled:cursor-not-allowed data-disabled:opacity-50";

function DropdownMenu({ ...props }: MenuPrimitive.Root.Props) {
  return <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuContent({
  align = "start",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  className,
  ...props
}: MenuPrimitive.Popup.Props & Pick<MenuPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner className="z-50 outline-none" align={align} alignOffset={alignOffset} side={side} sideOffset={sideOffset}>
        <MenuPrimitive.Popup data-slot="dropdown-menu-content" className={cn(POPUP_MOTION, MENU_CONTENT, className)} {...props} />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

/** `variant="danger"` is for the item that removes or deletes. */
function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: MenuPrimitive.Item.Props & {
  variant?: "default" | "danger";
}) {
  return <MenuPrimitive.Item data-slot="dropdown-menu-item" data-variant={variant} className={cn(MENU_ITEM, "data-[variant=danger]:text-danger", className)} {...props} />;
}

/** An item that goes to a page: `render` is the link. */
function DropdownMenuLinkItem({ className, ...props }: MenuPrimitive.LinkItem.Props) {
  return <MenuPrimitive.LinkItem data-slot="dropdown-menu-link-item" closeOnClick className={cn(MENU_ITEM, className)} {...props} />;
}

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem };
