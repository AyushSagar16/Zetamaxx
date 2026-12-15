import { describe, expect, it } from "vitest";
import { formatChance } from "@/lib/format";

describe("formatChance", () => {
  it("gives a whole percentage", () => {
    expect(formatChance(0.2)).toBe("20%");
    expect(formatChance(0.126)).toBe("13%");
    expect(formatChance(0.006)).toBe("1%");
  });

  it("never says never or always", () => {
    expect(formatChance(0)).toBe("<1%");
    expect(formatChance(0.004)).toBe("<1%");
    expect(formatChance(1)).toBe(">99%");
    expect(formatChance(0.997)).toBe(">99%");
  });
});
