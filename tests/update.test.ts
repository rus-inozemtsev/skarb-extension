/**
 * @see https://bun.com/docs/test/writing-tests
 */
import { expect, test } from "bun:test";

Object.assign(globalThis, { chrome: {} });
const { isNewer } = await import("../src/update");

test("compares versions by their numbers", () => {
  expect(isNewer("0.10.0", "0.9.9")).toBe(true);
  expect(isNewer("1.0.0", "0.10.0")).toBe(true);
  expect(isNewer("0.2.0", "0.2.0")).toBe(false);
  expect(isNewer("0.2.0", "0.10.0")).toBe(false);
});
