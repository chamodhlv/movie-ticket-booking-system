import { describe, expect, it } from "vitest";
import { formatManualCode, normalizeManualCode } from "./manualCode";

describe("normalizeManualCode (what staff type at the door)", () => {
  it("accepts the printed form", () => {
    expect(normalizeManualCode("K7M2-9QXP")).toBe("K7M29QXP");
  });

  it("accepts lowercase, spaces and dashes in any place", () => {
    expect(normalizeManualCode("k7m2 9qxp")).toBe("K7M29QXP");
    expect(normalizeManualCode("  k7m29qxp  ")).toBe("K7M29QXP");
    expect(normalizeManualCode("K-7-M-2-9-Q-X-P")).toBe("K7M29QXP");
  });

  it("rejects codes of the wrong length", () => {
    expect(normalizeManualCode("K7M2-9QX")).toBeNull(); // 7 characters
    expect(normalizeManualCode("K7M2-9QXPA")).toBeNull(); // 9 characters
    expect(normalizeManualCode("")).toBeNull();
  });

  it("rejects the look-alike characters that are never used (I, L, O, 0, 1)", () => {
    for (const bad of ["I", "L", "O", "0", "1"]) {
      expect(normalizeManualCode(`K7M2-9QX${bad}`)).toBeNull();
    }
  });

  it("rejects a QR token typed into the code box", () => {
    // A booking id is 24 characters, far too long, and contains look-alike characters.
    expect(normalizeManualCode("65f1c0a1b2c3d4e5f6a7b8c9.sig")).toBeNull();
  });
});

describe("formatManualCode", () => {
  it("puts a dash in the middle so it is easy to read aloud", () => {
    expect(formatManualCode("K7M29QXP")).toBe("K7M2-9QXP");
  });

  it("is the reverse of normalizeManualCode", () => {
    expect(normalizeManualCode(formatManualCode("K7M29QXP"))).toBe("K7M29QXP");
  });
});
