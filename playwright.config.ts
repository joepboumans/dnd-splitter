import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  // Each spec launches the app, and the escape spec checks which window has the keyboard: apps running side by
  // side steal focus from each other.
  workers: 1,
  reporter: 'list',
})
