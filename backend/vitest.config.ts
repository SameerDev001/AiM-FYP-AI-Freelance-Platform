import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // *.live.spec.ts make real AI API calls; run them explicitly, not in the
    // default offline suite: `vitest run src/integrations/gemini/gemini.live.spec.ts`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.live.spec.ts'],
  },
});
