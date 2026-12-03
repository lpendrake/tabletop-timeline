import * as fs from 'node:fs';
import * as path from 'node:path';
import type { WebContents } from 'electron';
import * as chokidar from 'chokidar';
import { indexSingleEntity, ASSET_EXTENSIONS } from './entity-index.js';
import { getRelationshipsStore } from './relationships-store.js';
import type { RelationshipFileInput, StoreChangeResult } from './relationships-store.js';

export function shouldNotify(result: StoreChangeResult): boolean {
  return (
    result.touched.length > 0 ||
    result.invalidChanged ||
    result.knownNotesChanged ||
    result.titleChanged
  );
}

export class FileWatcher {
  private watcher: chokidar.FSWatcher | null = null;
  private campaignPath = '';
  private renderer: WebContents | null = null;

  public async start(campaignPath: string, renderer: WebContents) {
    this.stop();
    this.renderer = renderer;
    this.campaignPath = campaignPath;

    if (!fs.existsSync(campaignPath)) {
      fs.mkdirSync(campaignPath, { recursive: true });
    }

    this.watcher = chokidar.watch(campaignPath, {
      ignored: /(^|[/\\])\../,
      persistent: true,
      ignoreInitial: true,
      // Prevents duplicate events on Windows when editors write files in stages.
      awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 },
    });

    this.watcher
      .on('add', (filePath: string) => {
        this.send('fs:changed', { event: 'add', path: filePath });
        this.pushUpsertDeltas(filePath, 'add');
      })
      .on('change', (filePath: string) => {
        this.send('fs:changed', { event: 'change', path: filePath });
        this.pushUpsertDeltas(filePath, 'update');
      })
      .on('unlink', (filePath: string) => {
        this.send('fs:changed', { event: 'unlink', path: filePath });
        const rel = path.relative(this.campaignPath, filePath).replace(/\\/g, '/');
        const ext = path.extname(filePath).toLowerCase();
        const tracked = ext === '.md' || ASSET_EXTENSIONS.has(ext);
        if (tracked && (rel.startsWith('notes/') || rel.startsWith('timeline/'))) {
          this.send('entity:indexDelta', { op: 'remove', path: rel });
        }
        this.pushRelationshipsRemoval(rel, ext);
      });

    console.log(`[FileWatcher] Started watching ${campaignPath}`);
  }

  /**
   * Reads an added/changed file once and updates both the entity index and
   * the relationship store from that single read — `indexSingleEntity`
   * appends the relationship input it derives from the same parse into
   * `relationshipInputs` instead of the caller reading the file again.
   */
  private pushUpsertDeltas(filePath: string, op: 'add' | 'update') {
    const ext = path.extname(filePath).toLowerCase();
    if (ext !== '.md' && !ASSET_EXTENSIONS.has(ext)) return;

    const relationshipInputs: RelationshipFileInput[] = [];
    const entry = indexSingleEntity(filePath, this.campaignPath, relationshipInputs);
    if (entry) {
      this.send('entity:indexDelta', { op, entry });
    }

    const input = relationshipInputs[0];
    if (!input) return;
    const result = getRelationshipsStore().updateFile(input);
    if (shouldNotify(result)) {
      this.send('relationships:changed', { paths: [input.path] });
    }
  }

  /** Keeps the relationship store current as a note/event is deleted; notifies the renderer only when something actually changed. */
  private pushRelationshipsRemoval(rel: string, ext: string) {
    if (ext !== '.md') return;
    const isNote = rel.startsWith('notes/');
    const isEvent = rel.startsWith('timeline/');
    if (!isNote && !isEvent) return;

    const result = getRelationshipsStore().removeFile(rel);
    if (shouldNotify(result)) {
      this.send('relationships:changed', { paths: [rel] });
    }
  }

  private send(channel: string, payload: unknown) {
    if (!this.renderer || this.renderer.isDestroyed()) return;
    this.renderer.send(channel, payload);
  }

  public stop() {
    this.renderer = null;
    if (this.watcher) {
      this.watcher.close();
      this.watcher = null;
    }
  }
}
