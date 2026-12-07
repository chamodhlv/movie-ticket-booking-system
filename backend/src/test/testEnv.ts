// THE ENVIRONMENT EVERY TEST RUNS WITH.
//
// Why not just use backend/.env?  Three reasons:
//   1. SAFETY. .env points at your DEVELOPMENT database (movie_booking). Integration tests wipe
//      collections between tests. They must never be able to touch your real dev data, so the
//      tests get their own database name (movie_booking_test) and their own Redis database (15).
//   2. REPEATABLE. Tests give the same result on your laptop, on a friend's laptop and later in
//      GitHub Actions, because nothing depends on a private .env file.
//   3. NO REAL SERVICES. The Stripe / Resend keys below are fake. Even if a test forgot to stub
//      Stripe, the call would fail instead of touching your real Stripe test account.
//
// HOW IT IS USED: vitest.config.ts copies these into process.env BEFORE any of our code loads.
// config/env.ts calls dotenv, but dotenv never overwrites a variable that already exists, so these
// values always win over whatever is in backend/.env.

// The names of the databases tests are allowed to wipe. Checked again in the safety guard
// (src/test/safety.ts, Batch 2) before anything is ever deleted.
export const TEST_DB_NAME = "movie_booking_test";
export const TEST_REDIS_DB = 15;

export const testEnv: Record<string, string> = {
  NODE_ENV: "test",
  PORT: "5099", // not used by tests (Supertest never opens a port), but the schema wants one
  // directConnection=true is needed for the single-node replica set in docker-compose.yml
  MONGO_URI: `mongodb://localhost:27017/${TEST_DB_NAME}?directConnection=true`,
  // The "/15" at the end selects Redis database number 15 (dev uses 0).
  REDIS_URL: `redis://localhost:6379/${TEST_REDIS_DB}`,
  CLIENT_ORIGIN: "http://localhost:5173",
  // Fake secrets. Two DIFFERENT ones, like in real life, so a test can prove that a ticket
  // signature is not accepted just because it was signed with some other secret.
  JWT_ACCESS_SECRET: "test-jwt-secret-test-jwt-secret-test-jwt-secret-0123",
  TICKET_SECRET: "test-ticket-secret-test-ticket-secret-test-ticket-9876",
  // Tests must not depend on the timezone of the machine that runs them.
  APP_TIMEZONE: "Asia/Colombo",
  STRIPE_SECRET_KEY: "sk_test_fake_key_used_only_in_tests",
  STRIPE_WEBHOOK_SECRET: "whsec_fake_secret_used_only_in_tests",
  RESEND_API_KEY: "re_fake_key_used_only_in_tests",
  EMAIL_FROM: "CineBook Tests <tests@example.com>",
  // Tests start the worker themselves when they need it, never behind our back.
  EMAIL_WORKER_IN_API: "false",
};
