import { defineStack } from '@objectstack/spec';
import hoterp from '../kit/hoterp';
import { OFTEN } from './often';

const missing = OFTEN.filter((name) => !hoterp.jobs!.some((job) => job.name === name));
if (missing.length) throw new Error(`The app has no such job any more: ${missing.join(', ')}`);

/** The app as it is published, with seven jobs that look every three seconds (docs/company-test/design.md, *Jobs*). */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: hoterp.jobs!.map((job) => (OFTEN.includes(job.name) ? { ...job, schedule: { type: 'interval', intervalMs: 3_000 } } : job)),
} as typeof hoterp);
