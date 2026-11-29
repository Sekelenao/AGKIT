import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { RenderedFile } from '../rendered-file.js';

export class RenderedFileWriter {
  async writeAll(
    targetDir: string,
    files: readonly RenderedFile[],
  ): Promise<readonly RenderedFile[]> {
    for (const file of files) {
      await this.writeFile(join(targetDir, file.relativePath), file.content, file.mode);
    }

    return files;
  }

  async writeFile(absolutePath: string, content: string, mode?: number): Promise<void> {
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, content, 'utf8');
    if (mode !== undefined && process.platform !== 'win32') {
      await chmod(absolutePath, mode);
    }
  }
}
