import { rmSync } from 'node:fs';
import path from 'node:path';
import type { FullConfig } from '@playwright/test';
import { buildIfStale } from './launch.js';
import { BASELINE_DIR } from './launch-plan.js';

export default function globalSetup(config: FullConfig): void {
  if (config.updateSnapshots === 'all') {
    rmSync(path.resolve(path.dirname(config.configFile!), BASELINE_DIR), {
      recursive: true,
      force: true,
    });
  }
  buildIfStale();
}
