import { describe, expect, it } from "vitest";
import { cloneSettings, STANDARD } from "@/lib/settings";
import { gameLinkText, shareText } from "@/lib/share";

const SITE = "https://zetamaxx.example";

describe("shareText", () => {
  it("gives the score, then the site link on its own line", () => {
    expect(shareText({ score: 47, settings: STANDARD }, SITE)).toBe(
      `I scored 47 in 120 seconds of mental math on Zetamaxx. Can you beat it?\n${SITE}`,
    );
  });

  it("says so when the game set a new PR", () => {
    expect(shareText({ score: 47, settings: STANDARD, isPr: true }, SITE)).toBe(
      `I just set a new PR of 47 in 120 seconds of mental math on Zetamaxx. Can you beat it?\n${SITE}`,
    );
  });

  it("says a custom game was one, without its settings", () => {
    const custom = { ...cloneSettings(STANDARD), duration: 60 as const };
    expect(shareText({ score: 20, settings: custom }, SITE)).toBe(
      `I scored 20 in a custom game of mental math on Zetamaxx. Can you beat it?\n${SITE}`,
    );
  });

  it("names the player when someone else shares the game", () => {
    expect(shareText({ score: 47, settings: STANDARD, player: "ada" }, SITE)).toBe(
      `ada scored 47 in 120 seconds of mental math on Zetamaxx. Can you beat it?\n${SITE}`,
    );
    // A record is the player's to announce; a custom game is only called that.
    expect(shareText({ score: 47, settings: STANDARD, player: "ada", isPr: true }, SITE)).toMatch(/^ada scored 47 in 120 seconds/);
    expect(shareText({ score: 20, settings: { ...STANDARD, duration: 60 }, player: "ada" }, SITE)).toMatch(/^ada scored 20 in a custom game/);
  });
});

describe("gameLinkText", () => {
  const user = { username: "ada", display_name: null, avatar_url: null };
  it("names the player and gives the score and the time", () => {
    expect(gameLinkText({ user, score: 31, duration_s: 120 })).toEqual({
      title: "ada scored 31 on Zetamaxx",
      description: "31 problems in 120 seconds. Think you can do better?",
    });
    expect(gameLinkText({ user, score: 1, duration_s: 30 }).description).toMatch(/^1 problem in/);
  });
});
