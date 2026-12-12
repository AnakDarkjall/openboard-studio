import fs from 'node:fs/promises';
import path from 'node:path';
import type { AssetStorage } from './types';

export class LocalFileAssetStorage implements AssetStorage {
  readonly driver = 'local' as const;
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(storageKey: string): string {
    const cleaned = storageKey.replace(/[^a-zA-Z0-9._/-]/g, '_');
    const resolved = path.resolve(this.baseDir, cleaned);
    const relative = path.relative(this.baseDir, resolved);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Invalid asset storage key');
    }
    return resolved;
  }

  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, data);
  }

  async getObject(storageKey: string): Promise<Buffer | null> {
    const filePath = this.resolveSafePath(storageKey);
    try {
      return await fs.readFile(filePath);
    } catch {
      return null;
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    try {
      await fs.unlink(filePath);
    } catch {
      // Ignore already-deleted files
    }
  }
}
