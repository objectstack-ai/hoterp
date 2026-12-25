import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { partBySize } from './parts';
import measured from './seconds.json' with { type: 'json' };

/** A file that is not measured yet, or has another name now. Longer than most, so that a part does not get several long ones unnoticed. */
const NOT_MEASURED = 100;
/** Starting a worker and loading the app, which `seconds.json` leaves out. */
const START = 7;

const nameOf = ({ project, moduleId }: TestSpecification) => relative(project.config.root, moduleId).replaceAll('\\', '/');
const secondsOf = (file: TestSpecification) => {
  const seconds: unknown = (measured as Record<string, unknown>)[nameOf(file)];
  return START + (typeof seconds === 'number' ? seconds : NOT_MEASURED);
};

/**
 * For `--shard`, which only CI uses: by how long each file took there (`seconds.json`, written by `scripts/measure-tests.mjs`). ⛔ Not by the number of bytes: a random
 * story is one of the shortest files and takes the longest.
 */
export class BySeconds extends BaseSequencer {
  async shard(files: TestSpecification[]) {
    return partBySize(files, this.ctx.config.shard!, nameOf, secondsOf);
  }
  /** The longest first: one that is started last keeps the machine waiting, while the other workers have nothing left to do. */
  async sort(files: TestSpecification[]) {
    if (!this.ctx.config.shard) return super.sort(files);
    return [...files].sort((a, b) => secondsOf(b) - secondsOf(a) || (nameOf(a) < nameOf(b) ? -1 : 1));
  }
}
