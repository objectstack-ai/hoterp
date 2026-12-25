import { defineStack } from '@objectstack/spec';
import hoterp from '../../../objectstack.config';
import { probed } from './probes';

/** The app as it is, with the probes in its buttons. `defineStack` has already put each action on its object. */
export default defineStack({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object),
  actions: hoterp.actions!.map(probed),
} as typeof hoterp);
