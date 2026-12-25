import { defineStack } from '@objectstack/spec';
import hoterp from '../kit/hoterp';
import { withCalculation } from './probes';

/** The app with a calculation in the costing job, which runs every three seconds instead of every ten minutes. */
export default defineStack({
  ...hoterp,
  // `defineStack` has already put each action on its object, and refuses to find it in both places.
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  jobs: withCalculation(hoterp.jobs!, 3_000),
} as typeof hoterp);
