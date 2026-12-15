"use client";

import { useId, useRef, useState } from "react";
import { CheckIcon } from "@/components/FriendButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Something to pass on, in a field that cannot be edited, with the button that copies it. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The clipboard is closed to the page: the text is selected instead, ready to copy by hand.
      field.current?.focus();
      field.current?.select();
    }
  };
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input ref={field} id={id} readOnly value={value} onFocus={(event) => event.target.select()} className="bg-bg" />
        {/* As wide for "Copy" as for "Copied", so the field beside it keeps its width. */}
        <Button onClick={copy} className="w-24 shrink-0 gap-1.5 px-0">
          {copied && <CheckIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <span role="status" className="sr-only">
          {copied ? `${label} copied` : ""}
        </span>
      </div>
    </div>
  );
}
