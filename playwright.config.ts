import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // The PR pipeline draws without a graphics card, so its heaviest tests take over a minute.
  timeout: process.env.CI ? 120_000 : 60_000,
  // Each spec launches the app, and the escape spec checks which window has the keyboard: apps running side by
  // side steal focus from each other.
  workers: 1,
  // Sharded runs (npm run test:e2e:parallel) split by test rather than by file, so the shards finish together.
  fullyParallel: true,
  // Only the PR pipeline tries a failed test again, and its summary lists the ones that needed it (#469).
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
})
