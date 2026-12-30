import { describe, expect, it } from "vitest";
import { MessageStore, newMessage } from "../src/core/messages";

const chat = (id: string, time: number) => newMessage({ kind: "chat", id, time });
const system = (time: number, fields = {}) => newMessage({ kind: "system", time, ...fields });
const ids = (store: MessageStore) => store.messages.map((m) => m.id || "-");

describe("MessageStore", () => {
  it("keeps only the newest messages", () => {
    const store = new MessageStore(2);
    ["a", "b", "c"].forEach((id, i) => store.add(chat(id, i)));
    expect(ids(store)).toEqual(["b", "c"]);
  });

  it("puts history first and skips messages that already arrived live", () => {
    const store = new MessageStore(10);
    store.add(chat("c", 3));
    store.addHistory([chat("a", 1), chat("b", 2), chat("c", 3)]);
    expect(ids(store)).toEqual(["a", "b", "c"]);
  });

  it("fills a gap at the right place in time", () => {
    const store = new MessageStore(10);
    store.add(chat("a", 1));
    store.add(system(2));
    store.add(chat("d", 5));
    store.fillGap([chat("a", 1), chat("b", 3), chat("c", 4), chat("e", 6)]);
    expect(ids(store)).toEqual(["a", "-", "b", "c", "d", "e"]);
  });

  it("replaces a disconnect line when the connection is back", () => {
    const store = new MessageStore(10);
    store.add(system(1, { connection: "disconnected" }));
    store.addConnected(system(2, { text: "connected" }), system(2, { text: "reconnected" }));
    expect(store.messages.map((m) => m.text)).toEqual(["reconnected"]);
  });

  it("raises the revision of changed messages only", () => {
    const store = new MessageStore(10);
    store.add(chat("a", 1));
    store.add(chat("b", 2));
    store.update((m) => m.id === "b", (m) => (m.disabled = true));
    expect(store.messages.map((m) => m.revision)).toEqual([0, 1]);
  });
});
