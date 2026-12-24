import { statSync } from 'node:fs';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Deals the files out for `--shard` so that every part gets about the same number of bytes, which here goes with how long a file takes.
 * vitest's own way gives every part the same number of files, and with a few files of very different length one part gets the long ones.
 */
export class BySize extends BaseSequencer {
  async shard(files: TestSpecification[]) {
    const { index, count } = this.ctx.config.shard!;
    // Every part works out the same division, so each file is in exactly one: the order must depend on nothing but the files.
    const largestFirst = files
      .map((file) => ({ file, size: statSync(file.moduleId).size }))
      .sort((a, b) => b.size - a.size || (a.file.moduleId < b.file.moduleId ? -1 : 1));
    const parts = Array.from({ length: count }, () => ({ size: 0, files: [] as TestSpecification[] }));
    for (const { file, size } of largestFirst) {
      const smallest = parts.reduce((least, part) => (part.size < least.size ? part : least));
      smallest.size += size;
      smallest.files.push(file);
    }
    return parts[index - 1].files;
  }
}
