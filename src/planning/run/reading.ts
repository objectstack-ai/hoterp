import { reading } from '../../logic/planning/reading.js';

/**
 * Rule 253 of docs/stages/05/design.md: `readInput(today, alive)`, which says in src/logic/planning/reading.ts what it reads and what it answers. The source text goes behind `QUANTITIES` and
 * `DAYS`, and nothing else of the app is in it.
 *
 * It is a text because the job of the run is one: a function cannot ask for the 256 MB that a large plan needs.
 */
export const READING = `
const readInput = (${reading})({ api: ctx.api, whole, baseQuantity, dayOf });
`;
