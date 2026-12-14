"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CheckIcon } from "@/components/FriendButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api, errorMessage } from "@/lib/api";
import { inviteLink } from "@/lib/groups";
import type { GroupDetail, GroupSummary } from "@/lib/types";

/** Longest name the API takes. */
const NAME_MAX = 40;

/** Something to pass on, in a field that cannot be edited, with the button that copies it. */
function CopyField({ label, value }: { label: string; value: string }) {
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

/** The way into a group: its invite link, to send to someone. */
function InviteLinkField({ code }: { code: string }) {
  return (
    <div className="mt-4 space-y-4">
      <CopyField label="Invite link" value={inviteLink(window.location.origin, code)} />
      <p className="text-xs text-muted">Anyone with the link can join, and everyone in a group can invite and remove people.</p>
    </div>
  );
}

/** The window's last line when all that is left is to close it. Takes focus when it arrives. */
function DoneFooter() {
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Two frames on: when the focused control goes (the form this replaces), the window takes
    // focus itself for the next frame (Base UI), and would win.
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => done.current?.focus()));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <DialogFooter>
      <DialogClose render={<Button ref={done} size="sm" variant="primary" />}>Done</DialogClose>
    </DialogFooter>
  );
}

type WindowProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** A field for a group's name over Cancel and the button that saves it. */
function NameForm({
  initial = "",
  action,
  busy,
  error,
  onSubmit,
}: {
  initial?: string;
  action: string;
  busy: boolean;
  error: unknown;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  return (
    <form
      className="mt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed && !busy) onSubmit(trimmed);
      }}
    >
      <Label htmlFor="group-name">Group name</Label>
      <Input id="group-name" value={name} maxLength={NAME_MAX} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      {/* Always there, one line tall even when empty, so nothing moves when it is needed. */}
      <p role="alert" className="mt-2 min-h-5 text-sm text-danger">
        {error ? errorMessage(error) : null}
      </p>
      <DialogFooter>
        <DialogClose render={<Button size="sm" className="hover:bg-bg" />}>Cancel</DialogClose>
        <Button size="sm" type="submit" variant="primary" disabled={!trimmed || busy || trimmed === initial}>
          {action}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Asks for a name, creates the group, then shows its invite link. */
function NewGroupSteps({ onCreated }: { onCreated: (group: GroupDetail) => void }) {
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: (name: string) => api<GroupDetail>("/groups", { method: "POST", body: { name } }),
    onSuccess: (group) => {
      // Listed and shown at once, from what the server answered; the list then reloads in its
      // proper order.
      queryClient.setQueryData(["group", group.id], group);
      queryClient.setQueryData<{ groups: GroupSummary[] }>(["groups"], (old) =>
        old ? { groups: [...old.groups, { id: group.id, name: group.name, member_count: group.members.length }] } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["groups"] });
      onCreated(group);
    },
  });

  if (create.data) {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">Invite people to {create.data.name}</DialogTitle>
        </DialogHeader>
        <p className="mt-1 text-sm text-muted">The group is ready. Send this link to whoever should be in it.</p>
        <InviteLinkField code={create.data.invite_code} />
        <DoneFooter />
      </>
    );
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>New group</DialogTitle>
      </DialogHeader>
      <NameForm action="Create group" busy={create.isPending} error={create.error} onSubmit={(name) => create.mutate(name)} />
    </>
  );
}

/** The window that creates a group. `onCreated` runs as soon as the group exists, while the
 *  window goes on to show its invite link. */
export function NewGroupDialog({ onCreated, ...dialog }: WindowProps & { onCreated: (group: GroupDetail) => void }) {
  return (
    <Dialog {...dialog}>
      <DialogContent>
        {/* Mounted only while open, so it always starts from an empty name. */}
        <NewGroupSteps onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({ group, onDone }: { group: Pick<GroupDetail, "id" | "name">; onDone: () => void }) {
  const queryClient = useQueryClient();
  const rename = useMutation({
    mutationFn: (name: string) => api(`/groups/${group.id}`, { method: "PATCH", body: { name } }),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["groups"] }), queryClient.invalidateQueries({ queryKey: ["group", group.id], exact: true })]);
      onDone();
    },
    // Not found: the player is out of the group, or it is gone. Reading it again moves the page on.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) void queryClient.invalidateQueries({ queryKey: ["group", group.id] });
    },
  });
  return <NameForm initial={group.name} action="Rename" busy={rename.isPending} error={rename.error} onSubmit={(name) => rename.mutate(name)} />;
}

export function RenameGroupDialog({ group, ...dialog }: WindowProps & { group: Pick<GroupDetail, "id" | "name"> }) {
  return (
    <Dialog {...dialog}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename group</DialogTitle>
        </DialogHeader>
        <RenameForm group={group} onDone={() => dialog.onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** The group's invite link to copy by hand, for a browser that would not let Invite copy it. */
export function InviteLinkDialog({ group, ...dialog }: WindowProps & { group: Pick<GroupDetail, "name" | "invite_code"> }) {
  return (
    <Dialog {...dialog}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">Invite people to {group.name}</DialogTitle>
        </DialogHeader>
        <p className="mt-1 text-sm text-muted">Your browser would not copy the link, so here it is.</p>
        <InviteLinkField code={group.invite_code} />
        <DoneFooter />
      </DialogContent>
    </Dialog>
  );
}

/** Asks before something that cannot be taken back. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy,
  onConfirm,
  ...dialog
}: WindowProps & { title: string; children: ReactNode; confirmLabel: string; busy: boolean; onConfirm: () => void }) {
  return (
    <Dialog {...dialog}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="[overflow-wrap:anywhere]">{title}</DialogTitle>
        </DialogHeader>
        <p className="mt-2 text-sm text-muted">{children}</p>
        <DialogFooter className="pt-5">
          <DialogClose render={<Button size="sm" className="hover:bg-bg" />}>Cancel</DialogClose>
          <Button size="sm" variant="danger" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
