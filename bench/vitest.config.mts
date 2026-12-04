import { defineConfig } from "vitest/config";

// Benchmarks, kept out of `npm test`: npx vitest run -c bench/vitest.config.ts
export default defineConfig({
  test: { include: ["bench/**/*.test.ts"], environment: "node", testTimeout: 600_000 },
});
