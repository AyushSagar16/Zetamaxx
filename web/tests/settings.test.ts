import { describe, expect, it } from "vitest";
import { cloneSettings, settingsChanges, STANDARD } from "@/lib/settings";

describe("settingsChanges", () => {
  it("has nothing to say about the standard settings", () => {
    expect(settingsChanges(STANDARD)).toEqual([]);
  });

  it("gives every change with the standard value beside it", () => {
    const s = cloneSettings(STANDARD);
    s.duration = 60;
    s.ops.add = false;
    s.ops.sub = false;
    s.mul = { a: [2, 20], b: [2, 20] };
    expect(settingsChanges(s)).toEqual([
      { label: "Time", value: "60 seconds", standard: "120 seconds" },
      { label: "Addition", value: "Off", standard: "On" },
      { label: "Subtraction", value: "Off", standard: "On" },
      { label: "×÷ ranges", value: "2–20 and 2–20", standard: "2–12 and 2–100" },
    ]);
  });

  it("names only the operation that is on, and skips ranges nothing used", () => {
    const s = cloneSettings(STANDARD);
    s.ops.add = false;
    s.add.a = [1, 9];
    expect(settingsChanges(s)).toEqual([
      { label: "Addition", value: "Off", standard: "On" },
      { label: "− ranges", value: "1–9 and 2–100", standard: "2–100 and 2–100" },
    ]);
    s.ops.sub = false;
    expect(settingsChanges(s).map((c) => c.label)).toEqual(["Addition", "Subtraction"]);
  });
});
