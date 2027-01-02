import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Turn } from '../objects/turn.object.js';

/** The one row that closings take their turn by, on every installation: `takeTurn` in src/logic/accounts/taking-turns.ts. */
export const turn: Seed[] = [defineSeed(Turn, { externalId: 'key', mode: 'ignore', records: [{ key: 'closing' }] })];
