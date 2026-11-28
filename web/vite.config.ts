import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
  test: {
    environment: 'jsdom',
    setupFiles: './src/testSetup.ts',
    // Ant Design interaction tests are CPU-heavy in jsdom. Keep the local
    // timeout generous so a loaded machine does not fail a slow interaction,
    // and bound concurrency on CI runners.
    testTimeout: 10_000,
    ...(process.env.CI ? { maxWorkers: 2, testTimeout: 15_000 } : {}),
  },
});
