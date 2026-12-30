import { describe, expect, it } from "vitest";
import { parseIrc } from "../src/core/irc";

describe("parseIrc", () => {
  it("parses a chat message with tags", () => {
    const message = parseIrc(
      "@badges=;color=#FF0000;display-name=Some\\sName;emotes= :user!user@user.tmi.twitch.tv PRIVMSG #channel :hi there: :)",
    )!;
    expect(message.command).toBe("PRIVMSG");
    expect(message.prefix).toBe("user!user@user.tmi.twitch.tv");
    expect(message.params).toEqual(["#channel", "hi there: :)"]);
    expect(message.tags.get("display-name")).toBe("Some Name");
    expect(message.tags.get("badges")).toBe("");
  });

  it("unescapes tag values", () => {
    const message = parseIrc("@a=\\:\\s\\\\\\r\\n\\x\\;b CMD")!;
    expect(message.tags.get("a")).toBe("; \\\r\nx");
    expect(message.tags.get("b")).toBe("");
  });

  it("parses lines without tags or prefix", () => {
    expect(parseIrc("PING :tmi.twitch.tv")).toMatchObject({ command: "PING", params: ["tmi.twitch.tv"] });
  });

  it("keeps an empty trailing parameter", () => {
    expect(parseIrc(":a CLEARCHAT #c :")?.params).toEqual(["#c", ""]);
  });
});
