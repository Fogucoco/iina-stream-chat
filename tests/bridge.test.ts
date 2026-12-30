import { expect, it } from "vitest";
import { pack, unpack } from "../src/core/bridge";

it("round-trips text and leaves nothing that can end IINA's template literal", () => {
  const value = { text: "`${alert(1)}` \\ \"quotes\" привет 🎉" };
  const message = pack(value);
  expect(message.packed).not.toMatch(/[`$\\"]/);
  expect(unpack(message)).toEqual(value);
});
