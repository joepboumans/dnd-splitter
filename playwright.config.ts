import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // Each spec launches the app, and the escape spec checks which window has the keyboard: apps running side by
  // side steal focus from each other.
  workers: 1,
  // Sharded runs (npm run test:e2e:parallel) split by test rather than by file, so the shards finish together.
  fullyParallel: true,
  reporter: 'list',
})
