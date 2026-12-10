import "dotenv/config";
import { DateTime } from "luxon";
import { z } from "zod";

// Describe what a valid environment looks like.
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  // process.env values are always strings, so coerce turns "5000" into 5000
  PORT: z.coerce.number().default(5000),
  MONGO_URI: z.string().min(1),
  REDIS_URL: z.string().min(1),
  CLIENT_ORIGIN: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
  // The timezone cinemas operate in (IANA name). Used to decide what "today" means.
  // Fail fast if someone types a timezone that doesn't exist.
  APP_TIMEZONE: z
    .string()
    .default("Asia/Colombo")
    .refine(
      (tz) => DateTime.local().setZone(tz).isValid,
      "must be a valid IANA timezone, e.g. Asia/Colombo",
    ),
  // Stripe (payments). Test-mode keys look like sk_test_... and whsec_...
  // The secret key lets the SERVER create payments: it must never reach the browser or git.
  STRIPE_SECRET_KEY: z
    .string()
    .startsWith("sk_", "must be a Stripe secret key (sk_test_...)"),
  // Used to check that a webhook request really came from Stripe (see webhook.ts).
  STRIPE_WEBHOOK_SECRET: z
    .string()
    .startsWith(
      "whsec_",
      "must be a Stripe webhook signing secret (whsec_...)",
    ),
  // Signs the QR code on every ticket (see modules/tickets/ticketToken.ts). It is a DIFFERENT secret
  // from JWT_ACCESS_SECRET on purpose: if one leaks, the other still protects its own job.
  TICKET_SECRET: z.string().min(32, "must be at least 32 characters"),
  // Resend sends the ticket e-mails. Create a key at resend.com -> API Keys ("Sending access").
  RESEND_API_KEY: z
    .string()
    .startsWith("re_", "must be a Resend API key (re_...)"),
  // The "From" of every e-mail. Until you verify your own domain in Resend, the only value that
  // works is "CineBook <onboarding@resend.dev>", and then Resend delivers ONLY to the e-mail
  // address you signed up to Resend with. After verifying a domain use e.g.
  // "CineBook <tickets@yourdomain.com>".
  EMAIL_FROM: z.string().min(3),

  // WHERE the ticket e-mail worker runs.
  //   "true" (default): inside the API process, so ONE command (npm run dev:backend) does everything.
  //   "false": the API only QUEUES e-mails and you run the worker as its own process
  //            (npm run dev:worker, or node dist/worker.js in production).
  // process.env values are strings, so we accept the two words and turn them into a real boolean.
  EMAIL_WORKER_IN_API: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),

  // HOW MANY reverse proxies (nginx, a cloud load balancer) sit between the internet and this API.
  //   0 (default): the API is reached directly (npm run dev:backend). req.ip is the real client.
  //   1: one proxy in front (our nginx container). Express then reads the real client address
  //      from the X-Forwarded-For header that the proxy adds.
  // Why it matters: the login rate limit counts requests PER IP. Behind a proxy without this,
  // every visitor looks like the proxy's IP, so 20 login attempts by ONE person would lock out
  // EVERYONE. Never set it higher than the real number of proxies: a visitor could then fake
  // their IP by sending their own X-Forwarded-For header.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  // SERVING THE WEBSITE FROM THE API (single-container deployment, e.g. Railway's free plan).
  // WEB_DIST_DIR: folder with the BUILT React site (it contains index.html). When it is set, this
  // API also serves the website, so the browser talks to ONE address. Leave it unset in development
  // (Vite serves the site) and in the Docker stack with nginx. The `app` Docker image sets it.
  WEB_DIST_DIR: z.string().min(1).optional(),
  // The Content-Security-Policy of the website pages (what the browser is allowed to load).
  //   "report-only" (default): the browser only REPORTS violations in its console, nothing breaks.
  //   "enforce": the browser BLOCKS violations. Switch to this after a test payment shows no violations.
  //   "off": no policy at all.
  WEB_CSP_MODE: z
    .enum(["report-only", "enforce", "off"])
    .default("report-only"),
});

const parsed = schema.safeParse(process.env);

// FAIL FAST: if a variable is missing, crash right now with a clear message,
// instead of crashing later with a confusing error in the middle of a booking.
if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.issues);
  process.exit(1);
}

export const env = parsed.data;

// `env.ts` loads environment variables from the `.env` file, validates them using Zod, and exports the validated configuration for use throughout the backend.
