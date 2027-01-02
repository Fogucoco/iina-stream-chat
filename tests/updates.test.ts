import { describe, expect, it } from "vitest";
import info from "../Info.json";
import { isCheckDue, newVersion, parseUpdateState, readLatest } from "../src/core/updates";

const DAY = 24 * 60 * 60 * 1000;
const state = { checkedAt: 0, latest: 5, version: "2.0.0", hidden: 0 };

describe("updates", () => {
  it("tells only about newer versions that the user has not hidden", () => {
    expect(newVersion(state, 4)).toBe("2.0.0");
    expect(newVersion(state, 5)).toBeNull();
    expect(newVersion({ ...state, hidden: 5 }, 4)).toBeNull();
    expect(newVersion({ ...state, latest: 6, version: "2.1.0", hidden: 5 }, 4)).toBe("2.1.0");
  });

  it("checks once a day, also after the clock was set back", () => {
    const checked = { ...state, checkedAt: 10 * DAY };
    expect(isCheckDue(parseUpdateState("{}"), 10 * DAY)).toBe(true);
    expect(isCheckDue(checked, 11 * DAY - 1)).toBe(false);
    expect(isCheckDue(checked, 11 * DAY)).toBe(true);
    expect(isCheckDue(checked, 9 * DAY)).toBe(true);
  });

  it("reads the plugin's own Info.json and refuses anything else", () => {
    expect(readLatest(info)).toEqual({ latest: info.ghVersion, version: info.version });
    for (const wrong of [null, {}, "text", { ghVersion: "5", version: "2.0.0" }, { ghVersion: 5, version: "<b>new</b>" }]) {
      expect(readLatest(wrong)).toBeNull();
    }
  });

  it("starts anew if what was saved is broken", () => {
    const empty = { checkedAt: 0, latest: 0, version: "", hidden: 0 };
    for (const saved of ["oops", "null", undefined, '{"checkedAt":"x","latest":null,"version":3}']) expect(parseUpdateState(saved)).toEqual(empty);
    expect(parseUpdateState(JSON.stringify(state))).toEqual(state);
  });
});
