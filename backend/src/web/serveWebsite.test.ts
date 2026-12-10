import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCsp, serveWebsite, type CspMode } from "./serveWebsite";

// A tiny fake "built website" in a temporary folder.
let distDir: string;
beforeAll(() => {
  distDir = fs.mkdtempSync(path.join(os.tmpdir(), "web-dist-"));
  fs.mkdirSync(path.join(distDir, "assets"));
  fs.writeFileSync(
    path.join(distDir, "index.html"),
    '<html><body><div id="root"></div></body></html>',
  );
  fs.writeFileSync(
    path.join(distDir, "assets", "index-abc123.js"),
    "console.log('hi')",
  );
  fs.writeFileSync(
    path.join(distDir, "favicon.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
});
afterAll(() => fs.rmSync(distDir, { recursive: true, force: true }));

// Starts a real little server (port 0 = any free port) and gives back a function to call it.
// Node 22 has fetch built in, so no extra test library is needed.
async function startApp(cspMode: CspMode) {
  const app = express();
  app.use(helmet()); // like app.ts: this adds helmet's own strict CSP, which the website must replace
  app.get("/api/ping", (_req, res) => void res.json({ pong: true }));
  app.get("/health", (_req, res) => void res.json({ status: "ok" }));
  serveWebsite(app, {
    distDir,
    clientOrigin: "https://cinema.example.app",
    cspMode,
  });
  app.use(
    (_req, res) => void res.status(404).json({ message: "Route not found" }),
  ); // like app.ts
  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    get: (p: string, init?: RequestInit) => fetch(base + p, init),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

describe("serveWebsite", () => {
  it("serves index.html at / and never caches it", async () => {
    const s = await startApp("report-only");
    const res = await s.get("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(await res.text()).toContain('id="root"');
    await s.close();
  });

  it("a React route that is not a file (/movies/123) gets index.html", async () => {
    const s = await startApp("report-only");
    const res = await s.get("/movies/123/showtimes");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('id="root"');
    await s.close();
  });

  it("serves a hashed asset with a one-year immutable cache, other files with a short one", async () => {
    const s = await startApp("report-only");
    const asset = await s.get("/assets/index-abc123.js");
    expect(asset.status).toBe(200);
    expect(asset.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    const icon = await s.get("/favicon.svg");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("cache-control")).toBe("public, max-age=3600");
    await s.close();
  });

  it("a missing FILE is a 404, not index.html (a browser would try to run HTML as JavaScript)", async () => {
    const s = await startApp("report-only");
    const res = await s.get("/assets/missing-file.js");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ message: "Route not found" });
    await s.close();
  });

  it("the API keeps its own answers: real routes work and unknown /api URLs stay JSON 404s", async () => {
    const s = await startApp("report-only");
    expect(await (await s.get("/api/ping")).json()).toEqual({ pong: true });
    expect(await (await s.get("/health")).json()).toEqual({ status: "ok" });
    const unknown = await s.get("/api/does-not-exist");
    expect(unknown.status).toBe(404);
    expect(unknown.headers.get("content-type")).toMatch(/json/);
    const socket = await s.get("/socket.io/?EIO=4"); // never answered with the website
    expect(socket.status).toBe(404);
    await s.close();
  });

  it("only GET and HEAD get the website; a POST to a page URL is a 404", async () => {
    const s = await startApp("report-only");
    expect((await s.get("/", { method: "POST" })).status).toBe(404);
    const head = await s.get("/movies/1", { method: "HEAD" });
    expect(head.status).toBe(200);
    await s.close();
  });

  it("does not leak files outside the website folder", async () => {
    const s = await startApp("report-only");
    for (const evil of [
      "/..%2f..%2f..%2fetc%2fpasswd",
      "/%2e%2e/%2e%2e/etc/passwd",
      "/../../etc/passwd",
    ]) {
      const res = await s.get(evil);
      expect(await res.text()).not.toContain("root:");
    }
    await s.close();
  });

  describe("Content-Security-Policy", () => {
    it("report-only (default): helmet's strict policy is REPLACED, the browser only reports", async () => {
      const s = await startApp("report-only");
      for (const p of ["/", "/movies/1", "/assets/index-abc123.js"]) {
        const res = await s.get(p);
        expect(res.headers.get("content-security-policy"), p).toBeNull(); // nothing is blocked
        expect(res.headers.get("content-security-policy-report-only"), p).toBe(
          buildCsp("https://cinema.example.app"),
        );
      }
      await s.close();
    });

    it("enforce: the real header is used", async () => {
      const s = await startApp("enforce");
      const res = await s.get("/");
      expect(res.headers.get("content-security-policy")).toBe(
        buildCsp("https://cinema.example.app"),
      );
      expect(res.headers.get("content-security-policy-report-only")).toBeNull();
      await s.close();
    });

    it("off: no policy at all (helmet's default is removed too)", async () => {
      const s = await startApp("off");
      const res = await s.get("/");
      expect(res.headers.get("content-security-policy")).toBeNull();
      expect(res.headers.get("content-security-policy-report-only")).toBeNull();
      await s.close();
    });

    it("the API's own responses keep helmet's strict default policy", async () => {
      const s = await startApp("report-only");
      const res = await s.get("/api/ping");
      expect(res.headers.get("content-security-policy")).toContain(
        "default-src 'self'",
      );
      await s.close();
    });

    it("allows exactly what the site needs: Stripe, our own WebSocket, https images, the camera", () => {
      const csp = buildCsp("https://cinema.example.app");
      expect(csp).toContain("script-src 'self' https://js.stripe.com");
      expect(csp).toContain("connect-src 'self' wss://cinema.example.app");
      expect(csp).toContain(
        "frame-src https://js.stripe.com https://hooks.stripe.com",
      );
      expect(csp).toContain("img-src 'self' data: blob: https:");
      expect(csp).toContain("media-src 'self' blob:");
    });

    it("never allows inline scripts, plugins or being framed", () => {
      const csp = buildCsp("https://cinema.example.app");
      expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
      expect(csp).not.toMatch(/script-src[^;]*unsafe-eval/);
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("frame-ancestors 'none'");
    });

    it("uses ws:// for a plain-http address (local testing)", () => {
      expect(buildCsp("http://localhost:5000")).toContain(
        "connect-src 'self' ws://localhost:5000",
      );
    });
  });

  it("refuses to start when the folder has no index.html", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "empty-"));
    expect(() =>
      serveWebsite(express(), {
        distDir: empty,
        clientOrigin: "https://x.app",
        cspMode: "off",
      }),
    ).toThrow(/no index\.html/);
    fs.rmSync(empty, { recursive: true });
  });
});
