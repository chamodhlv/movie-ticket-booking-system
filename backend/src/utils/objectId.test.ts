import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { HttpError } from "./httpError";
import { parseObjectId } from "./objectId";

describe("parseObjectId", () => {
  it("turns a valid 24-character hex string into an ObjectId", () => {
    const id = parseObjectId("65f1c0a1b2c3d4e5f6a7b8c9");
    expect(id).toBeInstanceOf(Types.ObjectId);
    expect(id.toString()).toBe("65f1c0a1b2c3d4e5f6a7b8c9");
  });

  // Every bad shape must become a 404 "Not found" (not a 500 and not a 400), so a stranger
  // cannot tell the difference between "bad id" and "id of something that doesn't exist".
  it.each([
    ["too short", "abc"],
    ["not hex", "zzzzzzzzzzzzzzzzzzzzzzzz"],
    ["too long", "65f1c0a1b2c3d4e5f6a7b8c9ff"],
    ["empty", ""],
    ["undefined", undefined],
    ["an array (Express 5 can give string[])", ["65f1c0a1b2c3d4e5f6a7b8c9"]],
  ])("answers 404 for %s", (_name, value) => {
    try {
      parseObjectId(value as string | string[] | undefined);
      expect.unreachable("parseObjectId should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).status).toBe(404);
    }
  });
});
