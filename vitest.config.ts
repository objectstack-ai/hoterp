import { configDefaults, defineConfig } from 'vitest/config';
import { BySeconds } from './test/kit/by-seconds';

// `pnpm test` runs every `*.test.ts` in this project. A test that boots the
// app (see app.test.ts) runs the real engine in this process, so two settings
// differ from vitest's defaults.
export default defineConfig({
  test: {
    globalSetup: './test/kit/build-scripts.ts',
    // A file begins only when enough of the day is left for it.
    setupFiles: './test/kit/within-a-day.ts',
    // These need a PostgreSQL server and have commands of their own: `pnpm test:postgres`, `pnpm test:company`, `pnpm test:browser`, `pnpm test:trials`.
    // In docs/ there are none: a pull request that changes only documents runs no tests (.github/workflows/ci.yml).
    exclude: [...configDefaults.exclude, 'docs/**', 'test/postgres/**', 'test/company/**', 'test/browser/**', 'test/trials/**'],
    // Each worker keeps one processor busy by itself. V8's helper threads (garbage collection, compiling) would only take time from the
    // other workers: without them the same tests are done in four fifths of the time.
    // Clock of the test: a job runs on a thread of its own (test/kit/clock.mjs).
    execArgv: ['--single-threaded', '--import', new URL('./test/kit/clock.mjs', import.meta.url).href],
    // Booting the stack takes a few seconds, longer on a busy CI runner, and
    // the boot runs in a `beforeAll` hook: allow it more than the default 10s.
    // One with the whole demo company takes half a minute there (test/kit/boot.ts).
    hookTimeout: 120_000,
    // Several files boot the app at the same time, which slows down the tests beside them, those that only compute too.
    testTimeout: 60_000,
    // How long a start waits for the example company before it goes on without the rest: 8 seconds, if nothing is said. The platform gives up on a
    // start after 30. The tests wait for the rest (test/kit/boot.ts).
    env: { OS_INLINE_SEED_BUDGET_MS: '20000' },
    // The stack logs while it boots and while it shuts down. A log line that
    // arrives while vitest is closing a test worker can fail a run in which
    // every test passed. Printing logs straight to the terminal, instead of
    // through vitest's console capture, removes that failure.
    disableConsoleIntercept: true,
    sequence: { sequencer: BySeconds },
    // A booted stack logs at `warn`: its warnings and errors print, its
    // per-item boot chatter does not, and a failing test still prints its
    // failure. To see the whole boot log, run `OS_LOG_LEVEL=info pnpm test`
    // (or `debug`).
  },
});
