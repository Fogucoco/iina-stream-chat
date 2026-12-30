import { expect, it } from "vitest";
import info from "../Info.json";
import lock from "../package-lock.json";
import pkg from "../package.json";

it("has the same version everywhere and the fields that IINA needs for updates", () => {
  expect([pkg.version, lock.version, lock.packages[""].version]).toEqual(Array(3).fill(info.version));
  expect(info.ghRepo).toMatch(/^[\w-]+\/[\w-]+$/);
  expect(Number.isInteger(info.ghVersion)).toBe(true);
});
