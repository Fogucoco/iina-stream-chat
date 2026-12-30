// Ported from Chatterino7 (providers/bttv, providers/ffz, providers/seventv). See THIRD_PARTY.md.
import { CheerStore } from "./cheers";
import type { NativeSet } from "./emoteGroups";

export type EmoteProvider = "Twitch" | "Kick" | "BetterTTV" | "FrankerFaceZ" | "7TV";
export type EmoteScope = "Global" | "Channel" | "Shared" | "Personal" | "";

export interface ImageSet {
  /** Image URLs by pixel density. */
  srcset: { url: string; density: number }[];
  /** The same images without animation, if the provider has them. */
  still?: { url: string; density: number }[];
  animated: boolean;
  /** CSS size, or 0 when only the image itself knows it. */
  width: number;
  height: number;
  /** Scales an image of unknown size so that its shorter side has this many CSS pixels. */
  fit?: number;
}

export interface Emote extends ImageSet {
  id: string;
  name: string;
  /** The original name, if the channel renamed the emote. */
  baseName?: string;
  provider: EmoteProvider;
  scope: EmoteScope;
  author?: string;
  zeroWidth: boolean;
}

export type EmoteMap = Map<string, Emote>;

const BTTV_ZERO_WIDTH = new Set([
  "SoSnowy", "IceCold", "SantaHat", "TopHat", "ReinDeer", "CandyCane", "cvMask", "cvHazmat",
]);

const SEVENTV_ACTIVE_ZERO_WIDTH = 1 << 0;
const SEVENTV_TWITCH_DISALLOWED = 1 << 24;

function toMap(emotes: Iterable<Emote | null>): EmoteMap {
  const map: EmoteMap = new Map();
  for (const emote of emotes) if (emote) map.set(emote.name, emote);
  return map;
}

function list(value: any): any[] {
  return Array.isArray(value) ? value : [];
}

export function twitchEmote(id: string, name: string): Emote {
  const urls = (format: string) =>
    [["1.0", 1], ["2.0", 2], ["3.0", 4]].map(([scale, density]) => ({
      url: `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/${format}/dark/${scale}`,
      density: density as number,
    }));
  return {
    id, name, provider: "Twitch", scope: "", zeroWidth: false,
    srcset: urls("default"), still: urls("static"),
    animated: id.startsWith("emotesv2_"), width: 0, height: 0,
  };
}

export function kickEmote(id: string, name: string): Emote {
  return {
    id, name, provider: "Kick", scope: "", zeroWidth: false,
    srcset: [{ url: `https://files.kick.com/emotes/${encodeURIComponent(id)}/fullsize`, density: 1 }],
    animated: true, width: 0, height: 0, fit: 28,
  };
}

// BetterTTV

export function parseBttvEmote(json: any, scope: EmoteScope, author?: string): Emote | null {
  const id = String(json?.id ?? "");
  const name = String(json?.code ?? "");
  if (!id || !name) return null;
  return {
    id, name, provider: "BetterTTV", scope,
    author: json.user?.displayName ?? author,
    zeroWidth: scope === "Global" && BTTV_ZERO_WIDTH.has(name),
    srcset: [["1x", 1], ["2x", 2], ["3x", 4]].map(([size, density]) => ({
      url: `https://cdn.betterttv.net/emote/${encodeURIComponent(id)}/${size}.webp`,
      density: density as number,
    })),
    animated: Boolean(json.animated ?? json.imageType === "gif"),
    width: Number(json.width) || 0,
    height: Number(json.height) || 0,
  };
}

export const parseBttvGlobal = (json: any): EmoteMap =>
  toMap(list(json).map((emote) => parseBttvEmote(emote, "Global")));

export const parseBttvChannel = (json: any, channelName: string): EmoteMap =>
  toMap([
    ...list(json?.channelEmotes).map((emote) => parseBttvEmote(emote, "Channel", channelName)),
    ...list(json?.sharedEmotes).map((emote) => parseBttvEmote(emote, "Shared")),
  ]);

// FrankerFaceZ

export function ffzImages(urls: any): { url: string; density: number }[] {
  return [1, 2, 4].flatMap((density) => {
    const url = urls?.[density];
    return typeof url === "string" ? [{ url: url.replace(/^(?:https?:)?\/\//, "https://"), density }] : [];
  });
}

function parseFfzEmote(json: any, scope: EmoteScope): Emote | null {
  const still = ffzImages(json?.urls);
  if (!json?.name || still.length === 0) return null;
  return {
    id: String(json.id), name: String(json.name), provider: "FrankerFaceZ", scope,
    author: json.owner?.display_name,
    zeroWidth: false,
    srcset: json.animated ? ffzImages(json.animated) : still,
    still,
    animated: Boolean(json.animated),
    width: Number(json.width) || 28,
    height: Number(json.height) || 28,
  };
}

export const parseFfzGlobal = (json: any): EmoteMap =>
  toMap(
    list(json?.default_sets).flatMap((id) =>
      list(json.sets?.[id]?.emoticons).map((emote) => parseFfzEmote(emote, "Global")),
    ),
  );

export const parseFfzChannel = (json: any): EmoteMap =>
  toMap(
    Object.values<any>(json?.sets ?? {}).flatMap((set) =>
      list(set?.emoticons).map((emote) => parseFfzEmote(emote, "Channel")),
    ),
  );

// 7TV

/** Reads the `host` object that 7TV uses for emotes and badges. */
export function parseSeventvImages(host: any): ImageSet | null {
  const base = String(host?.url ?? "").replace(/^(?:https?:)?\/\//, "https://");
  const files = list(host?.files).filter((file) => file?.format === "WEBP").slice(0, 4);
  const first = files[0];
  if (!base || !first?.width) return null;
  // 7TV's 3x size has no counterpart at the other providers, so prefer 4x.
  const chosen = files.length === 4 ? [files[0], files[1], files[3]] : files;
  const urls = (key: string) =>
    chosen.map((file) => ({
      url: `${base}/${file[key] || file.name}`,
      density: Math.round(file.width / first.width) || 1,
    }));
  return {
    srcset: urls("name"), still: urls("static_name"),
    animated: files.some((file) => file.frame_count > 1),
    width: Number(first.width), height: Number(first.height) || 32,
  };
}

export function parseSeventvEmote(json: any, scope: EmoteScope): Emote | null {
  const data = json?.data;
  if (!json?.id || !json.name || !data?.listed) return null;
  if (scope === "Personal" && !list(data.state).includes("PERSONAL")) return null;
  if (data.flags & SEVENTV_TWITCH_DISALLOWED) return null;
  const images = parseSeventvImages(data.host);
  if (!images) return null;
  return {
    ...images,
    id: String(json.id), name: String(json.name), provider: "7TV", scope,
    baseName: data.name && data.name !== json.name ? String(data.name) : undefined,
    author: data.owner?.display_name,
    zeroWidth: Boolean(json.flags & SEVENTV_ACTIVE_ZERO_WIDTH),
  };
}

export const parseSeventvSet = (json: any, scope: EmoteScope): EmoteMap =>
  toMap(list(json?.emotes).map((emote) => parseSeventvEmote(emote, scope)));

/** All emotes that a word can turn into, apart from native ones. */
export class EmoteStore {
  global = { ffz: new Map() as EmoteMap, bttv: new Map() as EmoteMap, seventv: new Map() as EmoteMap };
  channel = { ffz: new Map() as EmoteMap, bttv: new Map() as EmoteMap, seventv: new Map() as EmoteMap };
  /** Twitch emotes that the user may send. Only for writing: Twitch marks those in messages itself. */
  nativeSets: NativeSet[] = [];
  readonly cheers = new CheerStore();
  /** Personal 7TV sets by set id, and the ids of the sets each user has. */
  readonly personalSets = new Map<string, EmoteMap>();
  readonly personalUsers = new Map<string, string[]>();

  clearChannel(): void {
    this.channel = { ffz: new Map(), bttv: new Map(), seventv: new Map() };
    this.personalSets.clear();
    this.personalUsers.clear();
  }

  /** The emotes that the user can type; for equal names the first provider wins, as in `find`. */
  usable(userId: string): EmoteMap {
    const { channel, global } = this;
    const personal = (this.personalUsers.get(userId) ?? []).flatMap((id) => this.personalSets.get(id) ?? []);
    const all: EmoteMap = new Map();
    for (const map of [
      ...this.nativeSets.map(({ emotes }) => toMap(emotes)), ...personal, channel.ffz, channel.bttv, channel.seventv, global.ffz, global.bttv, global.seventv,
    ]) {
      for (const [name, emote] of map) if (!all.has(name)) all.set(name, emote);
    }
    return all;
  }

  find(name: string, userId: string): Emote | undefined {
    for (const setId of this.personalUsers.get(userId) ?? []) {
      const emote = this.personalSets.get(setId)?.get(name);
      if (emote) return emote;
    }
    const { channel, global } = this;
    return (
      channel.ffz.get(name) ?? channel.bttv.get(name) ?? channel.seventv.get(name) ??
      global.ffz.get(name) ?? global.bttv.get(name) ?? global.seventv.get(name)
    );
  }
}
