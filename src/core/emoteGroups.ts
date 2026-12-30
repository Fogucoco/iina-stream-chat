// Ported from Chatterino7 (widgets/dialogs/EmotePopup.cpp, providers/twitch/TwitchEmotes.cpp). See THIRD_PARTY.md.
import { compareNames } from "./completion";
import { twitchEmote, type Emote, type EmoteMap, type EmoteStore } from "./emotes";

/** Twitch emotes of one owner that the user can send. */
export interface NativeSet {
  title: string;
  /** Comes with a subscription, a follow or Bits, unlike emotes that everybody has. */
  personal: boolean;
  emotes: Emote[];
}

export const EMOTE_TABS = ["subs", "channel", "global"] as const;
export type EmoteTab = (typeof EMOTE_TABS)[number];

export interface EmoteGroup {
  title: string;
  emotes: Emote[];
}

const PERSONAL_TYPES = new Set(["subscriptions", "follower", "bitstier"]);

export const ownersOf = (list: any[]): string[] =>
  [...new Set(list.map((emote) => String(emote?.owner_id ?? "")))].filter((id) => /^[1-9]\d*$/.test(id));

/** Groups the answer of Twitch's "Get User Emotes" by owner, the current channel first. */
export function nativeSets(list: any[], owners: Map<string, string>, roomId: string): NativeSet[] {
  const sets = new Map<string, NativeSet & { owner: string }>();
  for (const item of list) {
    const owner = String(item?.owner_id ?? "");
    const type = String(item?.emote_type ?? "");
    const bits = type === "bitstier";
    const personal = PERSONAL_TYPES.has(type);
    const name = owners.get(owner);
    const title = name ? `${name}${bits ? " (Bits)" : ""}` : "Twitch";
    const key = `${title}/${personal}`;
    let set = sets.get(key);
    if (!set) sets.set(key, (set = { owner, title, personal, emotes: [] }));
    set.emotes.push(twitchEmote(String(item.id), String(item.name)));
  }
  const other = (set: { owner: string }) => Number(set.owner !== roomId);
  return [...sets.values()].sort((a, b) => other(a) - other(b) || compareNames(a.title, b.title));
}

/** What a tab of the emote menu shows; with a search, all tabs together. */
export function emoteGroups(store: EmoteStore, tab: EmoteTab, search: string, userId: string): EmoteGroup[] {
  const { channel, global } = store;
  const map = (title: string, emotes: EmoteMap): EmoteGroup => ({ title, emotes: [...emotes.values()] });
  const native = (personal: boolean) => store.nativeSets.filter((set) => set.personal === personal);
  const tabs: Record<EmoteTab, EmoteGroup[]> = {
    subs: [
      ...native(true),
      ...(store.personalUsers.get(userId) ?? []).map((id) => map("7TV (Personal)", store.personalSets.get(id) ?? new Map())),
    ],
    channel: [map("BetterTTV", channel.bttv), map("FrankerFaceZ", channel.ffz), map("7TV", channel.seventv)],
    global: [...native(false), map("BetterTTV", global.bttv), map("FrankerFaceZ", global.ffz), map("7TV", global.seventv)],
  };
  const text = search.trim().toLowerCase();
  const groups = text ? [...tabs.subs, ...tabs.channel, ...tabs.global] : tabs[tab];
  return groups.map(({ title, emotes }) => ({
    title,
    emotes: emotes.filter(({ name }) => name.toLowerCase().includes(text)).sort((a, b) => compareNames(a.name, b.name)),
  })).filter(({ emotes }) => emotes.length > 0);
}
