import { relative } from 'node:path';
import { expect } from 'vitest';
import { secondsOf } from './parts';

/**
 * A test works its dates out from today, and so does the app, each at its own moment. When the day changes in between, they differ by one, and nothing is wrong (#585). Therefore a file begins only when
 * enough of the day is left for it, and waits for the next one otherwise: twice as long as it took in CI, and a minute to load the app. The days are those of UTC, as in the tests.
 *
 * ⚠ It waits four minutes at most, because a machine of CI has twenty for all its files. The stories that take longer than that can still see the day change.
 * ⛔ It changes no clock. A test that is about midnight sets its own.
 */
const DAY = 86_400_000;
const file = relative(process.cwd(), expect.getState().testPath!).replaceAll('\\', '/');
const needed = (Math.min(secondsOf(file, 100) * 2, 180) + 60) * 1000;
const left = DAY - (Date.now() % DAY);
if (left < needed) {
  console.log(`${file} waits ${Math.ceil(left / 1000)} seconds for the next day in UTC (test/kit/within-a-day.ts)`);
  await new Promise((done) => setTimeout(done, left + 1000));
}
