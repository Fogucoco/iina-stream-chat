// Ported from Chatterino7 (providers/twitch/TwitchChannel.cpp). See THIRD_PARTY.md.
import type { Emote } from "./emotes";

export interface Cheer {
  prefix: string;
  bits: number;
  emote: Emote;
  color: string;
}

interface Tier {
  minBits: number;
  color: string;
  emote: Emote;
}

const items = (value: any): any[] => (Array.isArray(value) ? value : []);

function images(urls: any): Emote["srcset"] {
  return [1, 2, 4].flatMap((density) => {
    const url = urls?.[density];
    return typeof url === "string" && url.startsWith("https://") ? [{ url, density }] : [];
  });
}

/** The channel's Cheer emotes, such as "Cheer100". */
export class CheerStore {
  private sets: { prefix: string; tiers: Tier[] }[] = [];

  /** Reads the answer of Twitch's "Get Cheermotes"; null empties the store. */
  load(json: any): void {
    this.sets = items(json?.data).map((set) => {
      const prefix = String(set?.prefix ?? "");
      const tiers = items(set?.tiers).flatMap((tier): Tier[] => {
        // Chatterino uses the images for dark backgrounds everywhere.
        const srcset = images(tier?.images?.dark?.animated);
        const still = images(tier?.images?.dark?.static);
        if (!srcset.length || !still.length) return [];
        return [{
          minBits: Number(tier.min_bits) || 0,
          color: /^#[0-9a-f]{6}$/i.test(tier.color) ? tier.color : "",
          emote: {
            id: `${prefix}${tier.id}`, name: `${prefix}${tier.id}`, provider: "Twitch", scope: "",
            zeroWidth: false, srcset, still, animated: true, width: 28, height: 28,
          },
        }];
      });
      return { prefix, tiers: tiers.sort((a, b) => b.minBits - a.minBits) };
    }).filter(({ prefix }) => prefix);
  }

  find(word: string): Cheer | undefined {
    const lower = word.toLowerCase();
    for (const { prefix, tiers } of this.sets) {
      if (!lower.startsWith(prefix.toLowerCase())) continue;
      const amount = word.slice(prefix.length);
      if (!/^[1-9]\d*$/.test(amount)) continue;
      const bits = Number(amount);
      const tier = tiers.find(({ minBits }) => bits >= minBits);
      if (tier) return { prefix, bits, emote: tier.emote, color: tier.color };
    }
    return undefined;
  }
}
