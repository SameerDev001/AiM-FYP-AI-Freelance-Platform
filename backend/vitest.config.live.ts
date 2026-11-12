import { defineConfig } from 'vitest/config';

// Runs the *.live.spec.ts integration tests (real Gemini / pricing service).
// Run with:  vitest run --config ./vitest.config.live.ts
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.live.spec.ts'],
    testTimeout: 60_000,
  },
});
