import { spawn } from 'node:child_process';
import { join } from 'node:path';

interface Leftovers {
  directory: string;
  database: { server: string; name: string };
  processGroup: number;
}

/** Removes what a started app leaves behind: on `run`, and also when the test run is interrupted or killed before that. */
export const startCleanup = () => {
  const cleaner = spawn(process.execPath, [join(import.meta.dirname, 'cleanup-process.mjs')], {
    detached: true, // Ctrl+C in the terminal reaches the test run and not this
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  const ended = new Promise<number | null>((done, fail) => cleaner.once('error', fail).once('exit', done));
  return {
    add: <Kind extends keyof Leftovers>(kind: Kind, what: Leftovers[Kind]) => {
      cleaner.stdin.write(`${JSON.stringify([kind, what])}\n`);
    },
    run: async () => {
      cleaner.stdin.end();
      if ((await ended) !== 0) throw new Error('The test cleanup left something behind. Its message is above.');
    },
  };
};
