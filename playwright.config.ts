// SPDX-License-Identifier: GPL-3.0-or-later
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  // One retry on CI separates rare runner flakes from real failures; flaky tests stay visible as
  // "flaky" in the report (two known CI-only flakes carry diagnostics, see core.spec.ts).
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
});
