import { defineConfig } from '@playwright/test';
import { BASELINE_DIR, SCRATCH_PROJECT, SPECS_PROJECT } from './e2e/launch-plan.js';

export default defineConfig({
  outputDir: 'e2e/output/test-results',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  timeout: 60_000,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ...(process.env.CI ? ([['github']] as const) : []),
  ],
  projects: [
    {
      name: SPECS_PROJECT,
      testDir: 'e2e/specs',
      testMatch: '**/*.spec.ts',
      snapshotPathTemplate: `${BASELINE_DIR}/{testFilePath}/{arg}{ext}`,
    },
    {
      // Never compared with or recorded as baselines (see checkAgainstBaseline in e2e/launch.ts).
      name: SCRATCH_PROJECT,
      testDir: 'e2e/scratch',
      testMatch: '**/*.spec.ts',
      snapshotPathTemplate: 'e2e/output/scratch/{testFilePath}/{arg}{ext}',
    },
  ],
});
