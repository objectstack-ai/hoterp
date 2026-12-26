import measured from './seconds.json' with { type: 'json' };

/** How long a file took in CI (`seconds.json`, written by `scripts/measure-tests.mjs`), or `unmeasured` for one that is not measured yet, or has another name now. */
export const secondsOf = (file: string, unmeasured: number): number => (measured as Record<string, number | undefined>)[file] ?? unmeasured;

/**
 * Deals the test files out to the machines of CI, so that every part gets about the same size. A test runner's own way gives every part the same number of
 * files or of tests, and then one part gets the long ones. `size` stands for how long a file takes.
 *
 * Every part works out the same division, so each file is in exactly one: the order must depend on nothing but the files.
 */
export const partBySize = <File>(files: File[], { index, count }: { index: number; count: number }, name: (file: File) => string, size: (file: File) => number): File[] => {
  const largestFirst = files.map((file) => ({ file, size: size(file) })).sort((a, b) => b.size - a.size || (name(a.file) < name(b.file) ? -1 : 1));
  const parts = Array.from({ length: count }, () => ({ size: 0, files: [] as File[] }));
  for (const { file, size } of largestFirst) {
    const smallest = parts.reduce((least, part) => (part.size < least.size ? part : least));
    smallest.size += size;
    smallest.files.push(file);
  }
  return parts[index - 1].files;
};
