import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Plan } from '../objects/plan.object.js';

/** The one row of the plan, on every installation: a run and whoever accepts a suggestion meet there. */
export const plan: Seed[] = [defineSeed(Plan, { externalId: 'key', mode: 'ignore', records: [{ key: 'plan' }] })];
