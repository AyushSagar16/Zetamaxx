/** Whether a key was pressed on a control, which then has its own use for it. */
export function isOtherControl(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest("button, a, input, select, textarea") !== null;
}
