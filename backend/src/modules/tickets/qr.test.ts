import { describe, expect, it } from "vitest";
import { qrDataUrl, qrPngBuffer } from "./qr";

describe("QR image generation", () => {
  it("qrPngBuffer returns a real PNG file", async () => {
    const png = await qrPngBuffer("65f1c0a1b2c3d4e5f6a7b8c9.signature");
    // Every PNG file starts with these 8 bytes (the "magic number").
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("qrDataUrl returns something an <img src> can show", async () => {
    const url = await qrDataUrl("hello");
    expect(url.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("the same text always gives the same image", async () => {
    expect(await qrDataUrl("same")).toBe(await qrDataUrl("same"));
  });
});
