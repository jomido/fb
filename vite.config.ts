import { defineConfig } from 'vite-plus';

/** Paths as one shell-safe argument list. */
const args = (files: readonly string[]): string => files.map((f) => JSON.stringify(f)).join(' ');

// Root config holds only the pre-commit formatting (`vp staged`, run by
// .vite-hooks/pre-commit). Each half formats with its own tools and config,
// then the results are re-staged. Unstaged changes are set aside meanwhile,
// so a partly staged file commits only what was staged.
export default defineConfig({
  staged: {
    // web's ignorePatterns keep its generated files (schema.ts, fonts, completed.json) as generated.
    'web/**/*.{ts,js,json,css,html}': (files) => `sh tools/staged/fmt-web.sh ${args(files)}`,
    'server/**/*.py': (files) => [
      `uv run --directory server ruff check --fix ${args(files)}`,
      `uv run --directory server ruff format ${args(files)}`,
    ],
  },
});
