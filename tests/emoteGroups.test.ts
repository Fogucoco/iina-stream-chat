import { describe, expect, it } from "vitest";
import { emoteGroups, nativeSets, ownersOf } from "../src/core/emoteGroups";
import { EmoteStore } from "../src/core/emotes";

const LIST = [
  { id: "25", name: "Kappa", emote_type: "globals", owner_id: "0" },
  { id: "1", name: "zedHi", emote_type: "subscriptions", owner_id: "11" },
  { id: "2", name: "annB", emote_type: "subscriptions", owner_id: "12" },
  { id: "3", name: "annA", emote_type: "follower", owner_id: "12" },
  { id: "4", name: "roomHi", emote_type: "bitstier", owner_id: "13" },
];
const OWNERS = new Map([["11", "Zed"], ["12", "Ann"], ["13", "Room"]]);

describe("emote menu", () => {
  const store = new EmoteStore();
  store.nativeSets = nativeSets(LIST, OWNERS, "13");
  const show = (tab: "subs" | "channel" | "global", search = "") =>
    emoteGroups(store, tab, search, "7").map(({ title, emotes }) => [title, emotes.map(({ name }) => name).join()]);

  it("asks only for real owners", () => {
    expect(ownersOf(LIST)).toEqual(["11", "12", "13"]);
  });

  it("puts the current channel first, then sorts by owner", () => {
    expect(show("subs")).toEqual([["Room (Bits)", "roomHi"], ["Ann", "annA,annB"], ["Zed", "zedHi"]]);
    expect(show("global")).toEqual([["Twitch", "Kappa"]]);
    expect(show("channel")).toEqual([]);
  });

  it("searches all tabs, ignoring case", () => {
    expect(show("channel", "HI")).toEqual([["Room (Bits)", "roomHi"], ["Zed", "zedHi"]]);
    expect(show("subs", "kapp")).toEqual([["Twitch", "Kappa"]]);
  });
});
