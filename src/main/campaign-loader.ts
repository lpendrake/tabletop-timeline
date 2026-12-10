import { t } from '../shared/i18n/index.js';
import type { WebContents } from 'electron';

export type LoadingTask = (
  onProgress: (completed: number, total: number) => void,
) => Promise<string | void>;

export interface NamedTask {
  name: string;
  task: LoadingTask;
}

export class CampaignLoader {
  constructor(private readonly tasks: NamedTask[]) {}

  async run(webContents: WebContents): Promise<string[]> {
    const progress = this.tasks.map(() => ({ completed: 0, total: 0 }));
    const summaries: string[] = [];

    const sendProgress = (taskName: string) => {
      const totalCompleted = progress.reduce((sum, p) => sum + p.completed, 0);
      const totalCount = progress.reduce((sum, p) => sum + p.total, 0);
      const percentage = totalCount > 0 ? Math.round((totalCompleted / totalCount) * 100) : 0;
      webContents.send('campaign:loadProgress', { percentage, taskName });
    };

    try {
      for (let i = 0; i < this.tasks.length; i++) {
        const { name, task } = this.tasks[i];
        const result = await task((completed, total) => {
          progress[i] = { completed, total };
          sendProgress(name);
        });
        if (result) {
          summaries.push(result);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      webContents.send('campaign:loadError', { message });
      throw err;
    }

    webContents.send('campaign:loadComplete');
    return summaries;
  }
}

const SUMMARY_LIST_CAP = 5;

/** A heading line followed by up to `SUMMARY_LIST_CAP` detail lines, for the "Campaign loaded" notice. */
export function summarizeList(heading: string, lines: string[]): string {
  const shown = lines.slice(0, SUMMARY_LIST_CAP);
  if (lines.length > SUMMARY_LIST_CAP) {
    shown.push(t('main:loading.andMore', { count: lines.length - SUMMARY_LIST_CAP }));
  }
  return [heading, ...shown].join('\n');
}
