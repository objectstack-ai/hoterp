import { defineStack } from '@objectstack/spec';
import hoterp from '../../kit/hoterp';
import { probed, unchecked } from './probes';

/** The app as it is, with the probes in its buttons and without what its hooks refuse until the cards are there. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: hoterp.actions!.map(probed),
  hooks: hoterp.hooks!.map(unchecked),
} as typeof hoterp);
