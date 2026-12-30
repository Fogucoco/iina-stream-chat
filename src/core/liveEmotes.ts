// Ported from Chatterino7 (providers/seventv/eventapi, providers/bttv/liveupdates). See THIRD_PARTY.md.
import type { BadgeStore } from "./badges";
import { parseBttvEmote, parseSeventvEmote, type EmoteMap, type EmoteStore } from "./emotes";
import type { PaintStore } from "./paints";

const PERSONAL_SET_FLAGS = (1 << 2) | (1 << 3);
const SUBSCRIBE = 35;

export interface LiveEvents {
  emote(change: "added" | "removed", provider: string, actor: string, name: string): void;
  renamed(provider: string, actor: string, oldName: string, newName: string): void;
  /** The streamer switched to another 7TV emote set, which has to be loaded. */
  setSwitched(setId: string, actor: string): void;
  /** Personal emotes, a badge or a paint changed for these users. */
  usersChanged(userIds: string[]): void;
}

export interface SeventvChannel {
  roomId: string;
  platform: "TWITCH" | "KICK";
  userId: string;
  setId: string;
  /** Which of the 7TV user's linked accounts this channel is. */
  connectionIndex: number;
}

const items = (value: any): any[] => (Array.isArray(value) ? value : []);

export class SeventvEvents {
  constructor(
    private readonly channel: SeventvChannel,
    private readonly emotes: EmoteStore,
    private readonly badges: BadgeStore,
    private readonly paints: PaintStore,
    private readonly events: LiveEvents,
  ) {}

  subscriptions(): string[] {
    const { roomId, platform, userId, setId } = this.channel;
    const inChannel = { ctx: "channel", platform, id: roomId };
    const wanted: [string, object][] = [
      ...(userId ? [["user.update", { object_id: userId }] as [string, object]] : []),
      ...(setId ? [["emote_set.update", { object_id: setId }] as [string, object]] : []),
      ["cosmetic.create", inChannel],
      ["entitlement.create", inChannel],
      ["entitlement.delete", inChannel],
      ["emote_set.*", inChannel],
    ];
    return wanted.map(([type, condition]) => JSON.stringify({ op: SUBSCRIBE, d: { type, condition } }));
  }

  dispatch(type: string, body: any): void {
    switch (type) {
      case "emote_set.create": {
        const set = body?.object;
        if (set?.id && set.flags & PERSONAL_SET_FLAGS && !this.emotes.personalSets.has(set.id)) {
          this.emotes.personalSets.set(set.id, new Map());
        }
        return;
      }
      case "emote_set.update": return this.updateSet(body);
      case "user.update": return this.updateUser(body);
      case "cosmetic.create":
        if (body?.object?.kind === "BADGE") this.badges.registerSeventv(body.object.data);
        if (body?.object?.kind === "PAINT") this.paints.add(body.object.data);
        return;
      case "entitlement.create": return this.entitle(body?.object, true);
      case "entitlement.delete": return this.entitle(body?.object, false);
    }
  }

  private updateSet(body: any): void {
    const setId = String(body?.id ?? "");
    const actor = String(body?.actor?.display_name ?? "");
    const personal = this.emotes.personalSets.get(setId);
    if (!personal && setId !== this.channel.setId) return;
    const map: EmoteMap = personal ?? this.emotes.channel.seventv;
    const scope = personal ? "Personal" : "Channel";
    const emoteChanges = (list: any) => items(list).filter((change) => change?.key === "emotes");

    for (const { value } of emoteChanges(body.pushed)) {
      const emote = parseSeventvEmote(value, scope);
      if (!emote) continue;
      map.set(emote.name, emote);
      if (!personal) this.events.emote("added", "7TV", actor, emote.name);
    }
    for (const { value, old_value } of emoteChanges(body.updated)) {
      const old = map.get(old_value?.name);
      if (!old || old.id !== value?.id || !value.name || value.name === old.name) continue;
      map.delete(old.name);
      map.set(value.name, { ...old, name: value.name, baseName: old.baseName ?? old.name });
      if (!personal) this.events.renamed("7TV", actor, old.name, value.name);
    }
    for (const { old_value } of emoteChanges(body.pulled)) {
      if (map.get(old_value?.name)?.id !== old_value?.id || !map.delete(old_value?.name)) continue;
      if (!personal) this.events.emote("removed", "7TV", actor, old_value.name);
    }
    if (personal) {
      const users = [...this.emotes.personalUsers].filter(([, sets]) => sets.includes(setId)).map(([id]) => id);
      if (users.length) this.events.usersChanged(users);
    }
  }

  private updateUser(body: any): void {
    for (const change of items(body?.updated)) {
      if (change?.key !== "connections" || change.index !== this.channel.connectionIndex) continue;
      const set = items(change.value).find((value) => value?.key === "emote_set");
      if (set?.value?.id) {
        this.channel.setId = String(set.value.id);
        this.events.setSwitched(this.channel.setId, String(body.actor?.display_name ?? ""));
      }
    }
  }

  private entitle(object: any, added: boolean): void {
    const ref = String(object?.ref_id ?? "");
    const users = items(object?.user?.connections).filter((c) => c?.platform === this.channel.platform);
    const twitchId = items(object?.user?.connections).find((c) => c?.platform === "TWITCH")?.id;
    for (const user of users) {
      if (this.channel.platform === "KICK" && twitchId) this.badges.linkAccounts(String(user.id), String(twitchId));
      const id = String(user.id);
      const login = String(user.username).toLowerCase();
      if (object.kind === "BADGE") this.badges[added ? "assignSeventv" : "removeSeventv"](ref, id);
      if (object.kind === "PAINT") this.paints[added ? "assign" : "remove"](ref, login);
      if (object.kind === "EMOTE_SET") {
        const sets = (this.emotes.personalUsers.get(id) ?? []).filter((set) => set !== ref);
        this.emotes.personalUsers.set(id, added ? [...sets, ref] : sets);
      }
    }
    if (users.length) this.events.usersChanged(users.map((user) => String(user.id)));
  }
}

/** Applies a message from BetterTTV's socket. */
export function applyBttvEvent(message: any, roomId: string, map: EmoteMap, events: LiveEvents): void {
  const { name, data } = message ?? {};
  if (data?.channel !== `twitch:${roomId}`) return;
  const byId = (id: string) => [...map.values()].find((emote) => emote.id === id);
  if (name === "emote_create") {
    const emote = parseBttvEmote(data.emote, "Shared");
    if (!emote) return;
    map.set(emote.name, emote);
    events.emote("added", "BTTV", "", emote.name);
  } else if (name === "emote_update") {
    const old = byId(data.emote?.id);
    const newName = data.emote?.code;
    if (!old || !newName || newName === old.name) return;
    map.delete(old.name);
    map.set(newName, { ...old, name: newName });
    events.renamed("BTTV", "", old.name, newName);
  } else if (name === "emote_delete") {
    const old = byId(data.emoteId);
    if (!old) return;
    map.delete(old.name);
    events.emote("removed", "BTTV", "", old.name);
  }
}
