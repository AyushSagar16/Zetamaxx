// Game settings: the same shape the API validates (api/app/game/settings.py).

export type Op = "add" | "sub" | "mul" | "div";
export const OPS: readonly Op[] = ["add", "sub", "mul", "div"];
export const DURATIONS = [30, 60, 120, 300] as const;
export const RANGE_MIN = 1;
export const RANGE_MAX = 9999;

export type Range = [number, number];
export type Ranges = { a: Range; b: Range };

/** Subtraction reuses the addition ranges and division the multiplication
 *  ranges, because they are those problems in reverse. */
export type GameSettings = {
  duration: number;
  ops: Record<Op, boolean>;
  add: Ranges;
  mul: Ranges;
};

export const STANDARD: GameSettings = {
  duration: 120,
  ops: { add: true, sub: true, mul: true, div: true },
  add: { a: [2, 100], b: [2, 100] },
  mul: { a: [2, 12], b: [2, 100] },
};

export const OP_LABELS: Record<Op, string> = {
  add: "Addition",
  sub: "Subtraction",
  mul: "Multiplication",
  div: "Division",
};

export const OP_SYMBOLS: Record<Op, string> = { add: "+", sub: "−", mul: "×", div: "÷" };

export function cloneSettings(s: GameSettings): GameSettings {
  return {
    duration: s.duration,
    ops: { ...s.ops },
    add: { a: [...s.add.a], b: [...s.add.b] },
    mul: { a: [...s.mul.a], b: [...s.mul.b] },
  };
}

export function sameSettings(x: GameSettings, y: GameSettings): boolean {
  const flat = (s: GameSettings) =>
    [s.duration, ...OPS.map((op) => s.ops[op]), ...s.add.a, ...s.add.b, ...s.mul.a, ...s.mul.b].join(",");
  return flat(x) === flat(y);
}

export function isStandard(s: GameSettings): boolean {
  return sameSettings(s, STANDARD);
}

/** Returns a message describing the first problem, or null when valid. */
export function validateSettings(s: GameSettings): string | null {
  if (!(DURATIONS as readonly number[]).includes(s.duration)) return "Pick a duration.";
  if (!OPS.some((op) => s.ops[op])) return "Enable at least one operation.";
  for (const range of [s.add.a, s.add.b, s.mul.a, s.mul.b]) {
    const [lo, hi] = range;
    if (!Number.isInteger(lo) || !Number.isInteger(hi)) return "Ranges must be whole numbers.";
    if (lo < RANGE_MIN || hi > RANGE_MAX) return `Ranges must stay between ${RANGE_MIN} and ${RANGE_MAX}.`;
    if (lo > hi) return "Each range must go from low to high.";
  }
  return null;
}

/** Settings rebuilt from data that cannot be trusted (what a browser stored): exactly the
 *  fields the server accepts, which refuses anything extra, or null if any is missing or invalid. */
export function parseSettings(value: unknown): GameSettings | null {
  const pair = (range: unknown): Range | null => (Array.isArray(range) && range.length === 2 ? [range[0], range[1]] : null);
  try {
    const v = value as GameSettings;
    const ranges = [pair(v.add.a), pair(v.add.b), pair(v.mul.a), pair(v.mul.b)];
    if (ranges.some((range) => range === null) || OPS.some((op) => typeof v.ops[op] !== "boolean")) return null;
    const [addA, addB, mulA, mulB] = ranges as Range[];
    const settings: GameSettings = {
      duration: v.duration,
      ops: { add: v.ops.add, sub: v.ops.sub, mul: v.ops.mul, div: v.ops.div },
      add: { a: addA, b: addB },
      mul: { a: mulA, b: mulB },
    };
    return validateSettings(settings) === null ? settings : null;
  } catch {
    return null; // not an object, or a part of it is missing
  }
}

/** A game's settings for display: its length, then one row per pair of operations that share
 *  ranges, with the signs of the ones switched on, e.g. { signs: "+ −", a: "2–100", b: "2–100" }.
 *  A pair with both operations off has no row. */
export function settingsSummary(s: GameSettings): { seconds: number; rows: { signs: string; a: string; b: string }[] } {
  const pairs = [
    { ops: ["add", "sub"], ranges: s.add },
    { ops: ["mul", "div"], ranges: s.mul },
  ] as const;
  const rows = pairs
    .filter((pair) => pair.ops.some((op) => s.ops[op]))
    .map((pair) => ({
      signs: pair.ops.filter((op) => s.ops[op]).map((op) => OP_SYMBOLS[op]).join(" "),
      a: pair.ranges.a.join("–"),
      b: pair.ranges.b.join("–"),
    }));
  return { seconds: s.duration, rows };
}

/** What makes a custom game custom, as short pieces for one line of text: only the settings
 *  that are not the standard ones. The length first ("30s"), then each pair of operations
 *  whose signs or ranges differ: the signs that are on, then the two ranges ("×÷ 2–20 and 2–20";
 *  the ranges are those of the addition or multiplication, which the reverse reuses), or
 *  "no +−" for a pair that is switched off. Nothing for the standard settings. */
export function settingsDifferences(s: GameSettings): string[] {
  const parts = s.duration === STANDARD.duration ? [] : [`${s.duration}s`];
  for (const [first, second] of [["add", "sub"], ["mul", "div"]] as const) {
    const ranges = s[first];
    const usual = STANDARD[first];
    const same = s.ops[first] && s.ops[second] && [...ranges.a, ...ranges.b].join() === [...usual.a, ...usual.b].join();
    if (same) continue;
    const signs = [first, second].filter((op) => s.ops[op]).map((op) => OP_SYMBOLS[op]).join("");
    parts.push(signs ? `${signs} ${ranges.a.join("–")} and ${ranges.b.join("–")}` : `no ${OP_SYMBOLS[first]}${OP_SYMBOLS[second]}`);
  }
  return parts;
}

/** The same differences written out in full, one to a line, each with what the standard game has
 *  there: for a saved custom game's own page. Ranges are left out when neither of the operations
 *  that use them was on. */
export function settingsChanges(s: GameSettings): { label: string; value: string; standard: string }[] {
  const changes = [];
  if (s.duration !== STANDARD.duration) {
    changes.push({ label: "Time", value: `${s.duration} seconds`, standard: `${STANDARD.duration} seconds` });
  }
  for (const pair of [["add", "sub"], ["mul", "div"]] as const) {
    for (const op of pair) if (!s.ops[op]) changes.push({ label: OP_LABELS[op], value: "Off", standard: "On" });
    const on = pair.filter((op) => s.ops[op]);
    const text = ({ a, b }: Ranges) => `${a.join("–")} and ${b.join("–")}`;
    const value = text(s[pair[0]]);
    const standard = text(STANDARD[pair[0]]);
    if (on.length > 0 && value !== standard) {
      changes.push({ label: `${on.map((op) => OP_SYMBOLS[op]).join("")} ranges`, value, standard });
    }
  }
  return changes;
}
