import { defineConfig } from 'vite-plus';

const GENERATED = ['src/net/schema.ts', 'src/gfx/fonts/m*.ts', 'src/plays/completed.json'];

export default defineConfig({
  server: {
    // The FastAPI server (server/, `vp run dev` from the root starts both).
    // FB_API_PORT points elsewhere, so a second stack can run beside yours.
    proxy: {
      '/api': { target: `http://localhost:${process.env.FB_API_PORT ?? '8000'}`, ws: true },
    },
  },
  fmt: {
    ignorePatterns: GENERATED,
    singleQuote: true,
  },
  lint: {
    ignorePatterns: GENERATED,
    jsPlugins: [
      { name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
      { name: 'house', specifier: '../tools/lint/house.js' },
    ],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'house/no-class': 'error',
    },
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
  },
  run: {
    tasks: {
      'gen:api': {
        command: 'node scripts/gen-api.ts',
        dependsOn: ['server#gen:api'],
        cache: false,
      },
      'gen:fonts': {
        command: 'node scripts/gen-fonts.ts',
        cache: false,
      },
    },
  },
});
