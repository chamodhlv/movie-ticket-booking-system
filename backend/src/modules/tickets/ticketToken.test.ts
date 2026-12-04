import { afterEach, describe, expect, it, vi } from "vitest";
import { createTicketToken, readTicketToken } from "./ticketToken";

// Two real-looking Mongo ids (24 hex characters).
const idA = "65f1c0a1b2c3d4e5f6a7b8c9";
const idB = "65f1c0a1b2c3d4e5f6a7b8ca"; // differs from idA in the LAST character only

describe("ticket token (the text inside the QR code)", () => {
  it("has the shape <bookingId>.<signature>", () => {
    const token = createTicketToken(idA);
    expect(token.startsWith(`${idA}.`)).toBe(true);
    expect(token.split(".")).toHaveLength(2);
  });

  it("is deterministic: the same booking always gives the same token", () => {
    // This is why tokens are never stored in the database.
    expect(createTicketToken(idA)).toBe(createTicketToken(idA));
    expect(createTicketToken(idA)).not.toBe(createTicketToken(idB));
  });

  it("round trip: a genuine token gives back the booking id", () => {
    expect(readTicketToken(createTicketToken(idA))).toBe(idA);
  });

  it("ignores spaces around the token (scanners and copy-paste add them)", () => {
    expect(readTicketToken(`  ${createTicketToken(idA)}\n`)).toBe(idA);
  });

  it("rejects a token whose booking id was changed", () => {
    const [, signature] = createTicketToken(idA).split(".");
    // Same signature, but the id says idB: the signature was made for idA, so it must fail.
    expect(readTicketToken(`${idB}.${signature}`)).toBeNull();
  });

  it("rejects a signature copied from a DIFFERENT booking", () => {
    const signatureOfB = createTicketToken(idB).split(".")[1];
    expect(readTicketToken(`${idA}.${signatureOfB}`)).toBeNull();
  });

  it("rejects a token whose signature was tampered with", () => {
    const token = createTicketToken(idA);
    // Flip the last character to something different.
    const last = token.slice(-1);
    const flipped = token.slice(0, -1) + (last === "A" ? "B" : "A");
    expect(readTicketToken(flipped)).toBeNull();
  });

  it("rejects a signature of the wrong length without throwing", () => {
    // timingSafeEqual THROWS on different lengths. The code checks lengths first, so we get
    // a clean null instead of an exception that would become a 500 error at the door.
    expect(readTicketToken(`${idA}.abc`)).toBeNull();
    expect(readTicketToken(`${idA}.`)).toBeNull();
  });

  it("rejects text that is not a token at all", () => {
    expect(readTicketToken("")).toBeNull();
    expect(readTicketToken("hello")).toBeNull();
    expect(readTicketToken("a.b.c")).toBeNull(); // too many parts
    expect(readTicketToken("not-an-id.signature")).toBeNull(); // id is not 24 hex characters
    expect(readTicketToken(".")).toBeNull();
  });

  it("is case sensitive: an UPPERCASED id is a different message, so it fails", () => {
    const [, signature] = createTicketToken(idA).split(".");
    expect(readTicketToken(`${idA.toUpperCase()}.${signature}`)).toBeNull();
  });
});

describe("ticket token and the secret", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("a token signed with ANOTHER secret is not accepted", async () => {
    const genuine = createTicketToken(idA);

    // Load a second copy of ticketToken.ts that runs with a different TICKET_SECRET.
    // (config/env.ts reads process.env when it loads, so we change it and reload everything.)
    vi.resetModules();
    vi.stubEnv(
      "TICKET_SECRET",
      "a-completely-different-secret-0123456789abcdef",
    );
    const other = await import("./ticketToken.js");

    expect(other.readTicketToken(genuine)).toBeNull(); // the other secret rejects ours
    expect(other.readTicketToken(other.createTicketToken(idA))).toBe(idA); // but accepts its own
  });
});
