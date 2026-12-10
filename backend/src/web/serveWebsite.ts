import fs from "node:fs";
import path from "node:path";
import express, { type Express } from "express";

// Lets the API serve the BUILT React website, so ONE process (and one public address) is enough.
// Used by the `app` Docker image (see backend/Dockerfile). In development Vite serves the site, and
// in the Docker stack with nginx, nginx does, so this stays switched off there (WEB_DIST_DIR unset).

export type CspMode = "report-only" | "enforce" | "off";

type Options = {
  distDir: string; // the folder that contains index.html and assets/
  clientOrigin: string; // the public address of the site, e.g. https://cinema.up.railway.app
  cspMode: CspMode;
};

// Paths that belong to the API, never to the website. An unknown /api/... must stay a JSON 404.
// (Socket.IO is attached to the HTTP server itself and never reaches Express, but it is listed
// so that a stray request to it can't be answered with the website either.)
const RESERVED = /^\/(api|socket\.io|health|ready)(\/|$)/;

// CONTENT-SECURITY-POLICY: a list of rules telling the browser WHERE the page may load things from.
// If an attacker ever got a <script> into a page, this stops the browser from running it or from
// sending data to the attacker's server. It must allow what the site really needs:
//   - Stripe (the payment form is loaded from js.stripe.com and talks to api.stripe.com)
//   - the live seat map (a WebSocket back to our own address)
//   - movie posters (admins paste ANY https address, so images may come from any https host)
//   - the camera scanner (a video stream and a canvas, which need blob:)
export function buildCsp(clientOrigin: string): string {
  // https://site -> wss://site   (http://localhost -> ws://localhost). A WebSocket has its own scheme.
  const websocketOrigin = clientOrigin.replace(/^http/, "ws");
  return [
    "default-src 'self'",
    "script-src 'self' https://js.stripe.com",
    // React writes some inline style="..." attributes, which need 'unsafe-inline' for styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${websocketOrigin} https://api.stripe.com https://*.stripe.com https://*.stripe.network`,
    "frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://*.stripe.network",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // Nobody may put our site inside a frame on their own page (clickjacking).
    "frame-ancestors 'none'",
  ].join("; ");
}

export function serveWebsite(app: Express, options: Options): void {
  const distDir = path.resolve(options.distDir);

  // FAIL FAST, like the env check: a wrong path would otherwise show up as a blank site later.
  if (!fs.existsSync(path.join(distDir, "index.html"))) {
    throw new Error(
      `WEB_DIST_DIR is "${options.distDir}" but there is no index.html in it. ` +
        "Build the frontend first (npm run build --workspace frontend).",
    );
  }

  const csp = buildCsp(options.clientOrigin);

  // Runs for every website response (not for the API).
  const applyCsp = (res: express.Response) => {
    // helmet() (app.ts) already added its own, very strict, default policy. That default would
    // block Stripe, so it is replaced by the policy above.
    res.removeHeader("Content-Security-Policy");
    if (options.cspMode === "off") return;
    res.setHeader(
      options.cspMode === "enforce"
        ? "Content-Security-Policy"
        : "Content-Security-Policy-Report-Only",
      csp,
    );
  };

  // 1) The built files. Vite puts a hash of the content in every file name inside /assets
  //    (index-3f9a1c.js), so such a file never changes under the same name and may be cached for a year.
  app.use(
    express.static(distDir, {
      index: false, // index.html is handled below, with its own rules
      setHeaders(res, filePath) {
        applyCsp(res);
        const inAssets = filePath.includes(`${path.sep}assets${path.sep}`);
        res.setHeader(
          "Cache-Control",
          inAssets
            ? "public, max-age=31536000, immutable"
            : "public, max-age=3600",
        );
      },
    }),
  );

  // 2) SINGLE-PAGE-APP FALLBACK: /movies/123 is not a file, it is a page React draws. Any other URL
  //    that is not part of the API gets index.html and React's router takes over.
  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    if (RESERVED.test(req.path)) return next();
    // A URL with a file extension is a request for a FILE. If the static handler above did not
    // have it, answer 404, not an HTML page that the browser would try to run as JavaScript.
    if (/\.[a-zA-Z0-9]+$/.test(req.path)) return next();

    applyCsp(res);
    res.setHeader("Cache-Control", "no-cache"); // index.html must always be re-checked
    res.sendFile("index.html", { root: distDir }, (err) => {
      if (err) next(err);
    });
  });
}
