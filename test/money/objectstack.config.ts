import { defineStack } from '@objectstack/spec';
import hoterp from '../../objectstack.config';
import { MONEY_PROBES } from './probes';

/** The app as it is, with the probes of bills and payments. `defineStack` has already put each action on its object, and refuses to find it in both places. */
export default defineStack({ ...hoterp, objects: hoterp.objects?.map(({ actions: _, ...object }) => object), actions: [...hoterp.actions!, ...MONEY_PROBES] });
