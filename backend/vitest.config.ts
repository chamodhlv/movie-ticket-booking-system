import { defineConfig } from "vitest/config";
import { testEnv } from "./src/test/testEnv";

// Vitest reads this file when you run `npm test`.
export default defineConfig({
  test: {
    // The fake environment from src/test/testEnv.ts (see the comments there).
    env: testEnv,
    // UNIT tests: files that end in .test.ts. They are PURE: no database, no Redis, no network.
    // (Integration tests will end in .int.test.ts and get their own config in Batch 2.)
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.int.test.ts", "node_modules", "dist"],
  },
});
