import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: { bindings: { FIREBASE_PROJECT_ID: 'flowboard-test' } },
    }),
  ],
  test: { include: ['test/**/*.test.ts'], maxWorkers: 1, minWorkers: 1 },
});
