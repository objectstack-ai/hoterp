import { DAYS } from '../../posting/days.js';
import { QUANTITIES } from '../../posting/quantities.js';
import { CALCULATE } from '../calculate.js';
import { PLACES } from '../places.js';
import { PROTOCOL } from './protocol.js';
import { READING } from './reading.js';
import { WRITING } from './writing.js';

/**
 * The body of the job that works a run: rule 262 of docs/stages/05/design.md. A trial or a test gives it another calculation or another reading than those of the app.
 *
 * It takes a run, reads, calculates, and writes. If something was accepted since it began to read, it reads again; the third time it keeps the plan to itself first, so that nothing
 * can be accepted, and reads then.
 *
 * A reading or a calculation that cannot go on answers `{ refused: [key, params] }`: why, as a sentence of src/hooks/planning-run.hook.ts. The old plan stays.
 */
export const workRun = ({ calculate = CALCULATE, reading = READING }: { calculate?: string; reading?: string } = {}) => `${QUANTITIES}${DAYS}${PLACES}${PROTOCOL}${WRITING}${calculate}${reading}
const run = await takeRun();
if (!run) return;
try {
  const alive = aliveFor(run);
  const today = dayOf(run.started_at);
  for (let round = 1; ; round++) {
    const { accepted_count } = await thePlan();
    const keepsIt = round === 3;
    if (keepsIt && !(await beginToWrite(run))) throw new Error('The plan is kept by another run.');
    run.read_at = now();
    const { input, refused } = await readInput(today, alive);
    const plan = refused ? { refused } : await calculate(input, alive);
    if (plan.refused) {
      await giveUp(run, say(run, ...plan.refused), true); // another try would find the same
      return;
    }
    if (!keepsIt && !(await beginToWrite(run, accepted_count))) continue;
    await writePlan(run, input, plan);
    return;
  }
} catch (error) {
  if (error === GIVEN_UP || error?.givenUp) return; // another attempt has the run
  ctx.log.error('A planning run ended with an error', { run: run.run_number, tries: run.tries, error: String(error?.message ?? error) });
  await giveUp(run, say(run, 'error', { error: String(error?.message ?? error) }));
}
`;
