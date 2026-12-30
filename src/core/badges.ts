// Ported from Chatterino7 (messages/MessageBuilder.cpp and the badge providers). See THIRD_PARTY.md.
import twitchBadges from "../data/twitch-badges.json";
import { ffzImages, parseSeventvImages, type ImageSet } from "./emotes";

export interface Badge {
  title: string;
  images: ImageSet;
  /** Background color; FrankerFaceZ badges are transparent shapes. */
  color?: string;
}

export interface TwitchBadgeRef {
  key: string;
  value: string;
}

const FFZ_MOD_COLOR = "#34ae0a";
const SUBSCRIPTION = new Set(["subscriber", "founder"]);
const TWITCH: Record<string, Record<string, string[]>> = twitchBadges;

function badgeImages(srcset: ImageSet["srcset"], size = 18): ImageSet {
  return { srcset, animated: false, width: size, height: size };
}

/** Parses "subscriber/12,premium/1" from the `badges` and `badge-info` tags. */
export function parseBadgeTag(tag: string | undefined): TwitchBadgeRef[] {
  return (tag ?? "").split(",").flatMap((badge) => {
    const slash = badge.indexOf("/");
    return slash < 0 ? [] : [{ key: badge.slice(0, slash), value: badge.slice(slash + 1) }];
  });
}

function globalTwitchBadge(key: string, value: string): Badge | null {
  const versions = TWITCH[key];
  // The channel's own subscriber badges need a Twitch login; without one, show the generic star.
  const version = versions?.[value] ?? (SUBSCRIPTION.has(key) ? versions?.["0"] : undefined);
  if (!version) return null;
  const [title, path] = version as [string, string];
  return {
    title,
    images: badgeImages([1, 2, 3].map((size) => ({
      url: `https://static-cdn.jtvnw.net/badges/v1/${path}/${size}`,
      density: size === 3 ? 4 : size,
    }))),
  };
}

export class BadgeStore {
  private twitchChannel = new Map<string, Badge>();
  private twitchGlobal = new Map<string, Badge>();
  private users = {
    chatterino: new Map<string, Badge>(),
    ffz: new Map<string, Badge[]>(),
    bttv: new Map<string, Badge>(),
  };
  private ffzById = new Map<number, Badge>();
  private ffzRoomUsers: any = {};
  private ffzChannel = new Map<string, Badge[]>();
  private customMod: Badge | null = null;
  private customVip: Badge | null = null;
  private readonly seventvById = new Map<string, Badge>();
  private readonly seventvUsers = new Map<string, string>();
  /** Twitch ids of Kick users, known from 7TV. Other services know users only by their Twitch id. */
  private readonly twitchIds = new Map<string, string>();

  constructor(private readonly platform: "twitch" | "kick" = "twitch") {}

  linkAccounts(kickId: string, twitchId: string): void {
    this.twitchIds.set(kickId, twitchId);
  }

  /** Reads Twitch's "Get Channel Chat Badges" or "Get Global Chat Badges"; null removes them. */
  loadTwitch(scope: "channel" | "global", json: any): void {
    const badges = new Map<string, Badge>();
    for (const set of json?.data ?? []) {
      for (const version of set?.versions ?? []) {
        const srcset = [1, 2, 4].map((density) => ({ url: String(version[`image_url_${density}x`]), density }))
          .filter(({ url }) => url.startsWith("https://"));
        if (srcset.length) badges.set(`${set.set_id}/${version.id}`, { title: String(version.title ?? ""), images: badgeImages(srcset) });
      }
    }
    if (scope === "channel") this.twitchChannel = badges;
    else this.twitchGlobal = badges;
  }

  loadChatterino(json: any): void {
    this.users.chatterino.clear();
    for (const badge of json?.badges ?? []) {
      const srcset = [badge.image1, badge.image2, badge.image3]
        .map((url, i) => ({ url: String(url), density: 2 ** i }))
        .filter(({ url }) => url.startsWith("https://"));
      const parsed: Badge = { title: String(badge.tooltip ?? ""), images: badgeImages(srcset) };
      for (const user of badge.users ?? []) this.users.chatterino.set(String(user), parsed);
    }
  }

  loadBttv(json: any): void {
    this.users.bttv.clear();
    for (const user of Array.isArray(json) ? json : []) {
      const url = user?.badge?.svg;
      if (typeof url !== "string") continue;
      this.users.bttv.set(String(user.providerId), {
        title: String(user.badge.description ?? "BTTV"),
        images: badgeImages([{ url, density: 1 }]),
      });
    }
  }

  loadFfz(json: any): void {
    this.ffzById.clear();
    this.users.ffz.clear();
    for (const badge of json?.badges ?? []) {
      this.ffzById.set(badge.id, {
        title: String(badge.title ?? ""),
        images: badgeImages(ffzImages(badge.urls)),
        color: badge.color ?? undefined,
      });
    }
    this.assignFfz(json?.users, this.users.ffz);
    this.assignFfz(this.ffzRoomUsers, this.ffzChannel);
  }

  loadFfzRoom(room: any): void {
    this.ffzRoomUsers = room?.user_badge_ids ?? {};
    this.ffzChannel.clear();
    this.assignFfz(this.ffzRoomUsers, this.ffzChannel);
    const mod = ffzImages(room?.mod_urls);
    const vip = ffzImages(room?.vip_badge);
    this.customMod = mod.length ? { title: "Moderator", images: badgeImages(mod), color: FFZ_MOD_COLOR } : null;
    this.customVip = vip.length ? { title: "VIP", images: badgeImages(vip) } : null;
  }

  private assignFfz(usersByBadge: any, target: Map<string, Badge[]>): void {
    for (const [id, users] of Object.entries<any>(usersByBadge ?? {})) {
      const badge = this.ffzById.get(Number(id));
      if (!badge) continue;
      for (const user of users ?? []) {
        const badges = target.get(String(user)) ?? [];
        if (!badges.includes(badge)) target.set(String(user), [...badges, badge]);
      }
    }
  }

  registerSeventv(json: any): void {
    const images = parseSeventvImages(json?.host);
    if (!images) return;
    const scale = 18 / images.height;
    this.seventvById.set(String(json.id), {
      title: String(json.tooltip ?? json.name ?? ""),
      images: { ...images, width: images.width * scale, height: 18 },
    });
  }

  assignSeventv(badgeId: string, userId: string): void {
    this.seventvUsers.set(userId, badgeId);
  }

  removeSeventv(badgeId: string, userId: string): void {
    if (this.seventvUsers.get(userId) === badgeId) this.seventvUsers.delete(userId);
  }

  clearChannel(): void {
    this.loadFfzRoom(null);
    this.seventvById.clear();
    this.seventvUsers.clear();
  }

  twitch(badges: TwitchBadgeRef[], infos: TwitchBadgeRef[]): Badge[] {
    return badges.flatMap(({ key, value }) => {
      if (key === "moderator" && this.customMod) return [this.customMod];
      if (key === "vip" && this.customVip) return [this.customVip];
      const id = `${key}/${value}`;
      const badge = this.twitchChannel.get(id) ?? this.twitchGlobal.get(id) ?? globalTwitchBadge(key, value);
      if (!badge) return [];
      const info = infos.find((item) => item.key === key)?.value;
      if (key === "bits") return [{ ...badge, title: `Twitch cheer ${value}` }];
      if (info && SUBSCRIPTION.has(key)) {
        const tier = value.length > 3 ? value[0] : "1";
        return [{ ...badge, title: `${badge.title} (${tier === "1" ? "" : `Tier ${tier}, `}${info} months)` }];
      }
      // Twitch escapes commas inside a prediction's name as U+2E1D.
      if (info && key === "predictions") return [{ ...badge, title: `Predicted ${info.replace(/⸝/g, ",")}` }];
      return [badge];
    });
  }

  /** Badges from Chatterino, FrankerFaceZ, BetterTTV and 7TV, in Chatterino's order. */
  thirdParty(userId: string): Badge[] {
    const seventv = this.seventvById.get(this.seventvUsers.get(userId) ?? "");
    if (this.platform === "kick") {
      const chatterino = this.users.chatterino.get(this.twitchIds.get(userId) ?? "");
      return [chatterino, seventv].filter((badge) => badge !== undefined);
    }
    const chatterino = this.users.chatterino.get(userId);
    const bttv = this.users.bttv.get(userId);
    return [
      ...(chatterino ? [chatterino] : []),
      ...(this.users.ffz.get(userId) ?? []),
      ...(this.ffzChannel.get(userId) ?? []),
      ...(bttv ? [bttv] : []),
      ...(seventv ? [seventv] : []),
    ];
  }
}
