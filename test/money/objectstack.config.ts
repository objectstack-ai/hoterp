import { defineStack } from '@objectstack/spec';
import hoterp from '../fixtures/config';
import { MONEY_PROBES } from './probes';

/** The app without its demo company, with the probes of bills and payments. `defineStack` has already put each action on its object, and refuses to find it in both places. */
export default defineStack({ ...hoterp, objects: hoterp.objects?.map(({ actions: _, ...object }) => object), actions: [...hoterp.actions!, ...MONEY_PROBES] });
