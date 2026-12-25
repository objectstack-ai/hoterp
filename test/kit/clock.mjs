/**
 * The body of a job runs on a thread of its own, which `vi.useFakeTimers` and `vi.setSystemTime` do not reach. This gives that thread the clock of the test: Node loads
 * this file into every process of the tests and every thread they start (`execArgv` in vitest.config.ts). ⛔ It changes no clock that a test has not set.
 */
import { syncBuiltinESMExports } from 'node:module';
import threads from 'node:worker_threads';

const now = Date.now;
if (threads.isMainThread) {
  threads.Worker = class extends threads.Worker {
    constructor(...from) {
      process.env.CLOCK_OF_THE_TEST = String(Date.now() - now()); // the thread starts with a copy of it
      super(...from);
    }
  };
  syncBuiltinESMExports();
} else if (Number(process.env.CLOCK_OF_THE_TEST)) {
  Date.now = () => now() + Number(process.env.CLOCK_OF_THE_TEST);
}
