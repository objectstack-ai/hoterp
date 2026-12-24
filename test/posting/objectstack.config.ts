import { defineStack } from '@objectstack/spec';
import hoterp from '../../objectstack.config';
import { Probe } from './probe';

/**
 * The app as it is, with the probe of the posting routine, for several people at once.
 * `defineStack` has already put each action on its object, and refuses to find it in both places.
 */
export default defineStack({ ...hoterp, objects: hoterp.objects?.map(({ actions: _, ...object }) => object), actions: [...hoterp.actions!, Probe] });
