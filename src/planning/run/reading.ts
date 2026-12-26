import { reading } from '../../logic/planning/reading.js';

/**
 * Rule 253 of docs/stages/05/design.md: `readInput(today, alive)`, which says in src/logic/planning/reading.ts what it reads and what it answers. The source text goes behind `QUANTITIES` and
 * `DAYS`, and nothing else of the app is in it.
 *
 * It is a text because the job of the run still is one: src/planning/run/run.ts.
 */
export const READING = `
const readInput = (${reading})({ api: ctx.api, whole, askedQuantity, dayOf });
`;
