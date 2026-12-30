import { describe, expect, it } from "vitest";
import { channelFromInput, channelFromPlayback, channelFromUrl } from "../src/core/channel";

const twitch = (name: string) => ({ platform: "twitch", name });
const kick = (name: string) => ({ platform: "kick", name });

describe("channelFromUrl", () => {
  it.each([
    ["https://www.twitch.tv/Some_Channel", twitch("some_channel")],
    ["https://twitch.tv/some_channel/?referrer=raid", twitch("some_channel")],
    ["https://m.twitch.tv/some_channel#x", twitch("some_channel")],
    ["https://www.twitch.tv/popout/some_channel/chat?popout=", twitch("some_channel")],
    ["https://player.twitch.tv/?parent=a.com&channel=some_channel", twitch("some_channel")],
    ["https://kick.com/Some-Channel", kick("some-channel")],
    ["https://player.kick.com/some_channel?autoplay=true", kick("some_channel")],
  ])("finds the channel in %s", (url, expected) => {
    expect(channelFromUrl(url)).toEqual(expected);
  });

  it.each([
    "https://www.twitch.tv/videos/123456789",
    "https://www.twitch.tv/some_channel/clip/Abc",
    "https://www.twitch.tv/directory",
    "https://player.twitch.tv/?video=v123",
    "https://kick.com/some-channel/videos/0b1c",
    "https://kick.com/browse",
    "https://nottwitch.tv/some_channel",
    "https://twitch.tv.example.com/some_channel",
    "https://www.youtube.com/watch?v=abc",
    "/Users/someone/Movies/twitch.tv/film.mkv",
    "file:///Movies/film.mkv",
    "",
  ])("finds no live channel in %s", (url) => {
    expect(channelFromUrl(url)).toBeNull();
  });
});

describe("channelFromInput", () => {
  it("accepts a bare Twitch name or a URL without a scheme", () => {
    expect(channelFromInput("  Some_Channel ")).toEqual(twitch("some_channel"));
    expect(channelFromInput("kick.com/some-channel")).toEqual(kick("some-channel"));
  });

  it("rejects text that cannot be a channel", () => {
    expect(channelFromInput("two words")).toBeNull();
    expect(channelFromInput("")).toBeNull();
  });
});

describe("channelFromPlayback", () => {
  const opts = "other=1,iina-stream-chat-url=https://www.twitch.tv/some_channel,more=2";

  it("uses the URL being played", () => {
    expect(channelFromPlayback("https://kick.com/some-channel", null)).toEqual(kick("some-channel"));
  });

  it("uses the launcher's option for a piped stream", () => {
    expect(channelFromPlayback("-", opts)).toEqual(twitch("some_channel"));
    expect(channelFromPlayback("-", "other=1")).toBeNull();
    expect(channelFromPlayback("-", null)).toBeNull();
  });

  it("ignores a leftover option once something else is playing", () => {
    expect(channelFromPlayback("/Movies/film.mkv", opts)).toBeNull();
    expect(channelFromPlayback(null, opts)).toBeNull();
  });
});
