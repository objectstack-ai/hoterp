/**
 * Rule 262 of docs/stages/05/design.md: who works a run, who may still write, and how a run and somebody who accepts a suggestion keep out of each other's way
 * (*Order of writes*). The source text goes in front of the job, and `PLAN_ROW` also in front of what accepts.
 *
 * - **One run at a time.** `slot` of `erp_planning_run` is 'waiting', 'running' or empty, and unique. The database refuses the second one.
 * - **`attempt`** is raised by everybody who takes a run, takes it over or gives it up, on condition of the number that they have read. Every write of an attempt is
 *   behind a write to the run on condition of its own number. So one that was given up, and does not know, can write nothing any more.
 * - **The one row of `erp_plan`** says which attempt of which run is writing, and counts how many times something was accepted. A run puts itself there on condition
 *   that nothing was accepted since it began to read. Whoever accepts takes the row on condition that nobody is writing.
 * - **A server that stops** leaves the run as it was. Without a sign of life for ten minutes somebody else takes it over, and lets go of `erp_plan` in the same transaction.
 *   A server that stops while it writes the plan leaves nothing, because that is one transaction.
 */

/** `thePlan()`: the one row. The seed in src/data/plan.ts makes it, and this does when somebody has deleted it. ⛔ Not inside a transaction: a second one would end it. */
export const PLAN_ROW = `
const PlanRow = ctx.api.object('erp_plan');
const thePlan = async () => {
  const there = await PlanRow.findOne({ where: { key: 'plan' } });
  if (there) return there;
  try {
    await PlanRow.insert({ key: 'plan' });
  } catch (error) {
    if (error.code !== 'DUPLICATE_RECORD') throw error; // somebody else was first
  }
  return PlanRow.findOne({ where: { key: 'plan' } });
};
`;

/**
 * For whoever accepts: `takePlan()` is the first write of the transaction, before any suggestion is looked at. Until the transaction ends no run can begin to write, and the run that is
 * reading now will read again. Of two who accept at once the second waits here for the first. ⛔ It goes behind `PLAN_ROW`, and `thePlan()` comes before the transaction.
 */
export const TAKE_PLAN = `
const takePlan = async () => {
  for (let tries = 1; ; tries++) {
    const { writing_run, accepted_count } = await PlanRow.findOne({ where: { key: 'plan' } });
    if (writing_run) throw { code: 'PLAN_IS_BEING_WRITTEN' };
    if ((await PlanRow.update({ accepted_count: accepted_count + 1 }, { multi: true, where: { key: 'plan', writing_run: null, accepted_count } })) === 1) return;
    if (tries === 100) throw { code: 'PLAN_IS_BEING_WRITTEN' };
  }
};
`;

export const PROTOCOL = `${PLAN_ROW}
const Run = ctx.api.object('erp_planning_run');
const LONGEST_SILENCE = 10 * 60_000;
const MOST_TRIES = 3;
/** Thrown by an attempt that is no longer the one in force. It just stops. */
const GIVEN_UP = { givenUp: true };
const now = () => new Date().toISOString();
const inForce = (run) => ({ id: run.id, slot: 'running', attempt: run.attempt });
/** Only if this attempt is there: another one keeps its place. */
const letGo = (run) => PlanRow.update({ writing_run: null, writing_attempt: null }, { multi: true, where: { key: 'plan', writing_run: run.id, writing_attempt: run.attempt } });

/** Ends the attempt. After the third one, or when another would find the same, the run has failed. */
const giveUp = (run, why, forGood) =>
  ctx.api.transaction(async () => {
    const attempt = run.attempt + 1;
    const over = forGood || run.tries >= MOST_TRIES;
    const changes = over ? { attempt, slot: null, status: 'failed', ended_at: now(), why_it_failed: why } : { attempt, sign_of_life: null };
    if ((await Run.update(changes, { multi: true, where: inForce(run) })) === 1) await letGo(run);
  }, { require: true });

/** The run to work on, taken for this job, or null when there is nothing to do or somebody else is at it. */
const takeRun = async () => {
  const running = await Run.findOne({ where: { slot: 'running' } });
  if (running) {
    const silent = !running.sign_of_life || Date.now() - new Date(running.sign_of_life) > LONGEST_SILENCE;
    if (!silent) return null;
    if (running.tries >= MOST_TRIES) {
      await giveUp(running, say(running, 'stopped'));
      return null;
    }
    const attempt = running.attempt + 1;
    const tries = running.tries + 1;
    const taken = await ctx.api.transaction(async () => {
      const count = await Run.update({ attempt, tries, sign_of_life: now() }, { multi: true, where: inForce(running) });
      if (count === 1) await letGo(running);
      return count;
    }, { require: true });
    return taken === 1 ? { ...running, attempt, tries } : null;
  }
  const waiting = await Run.findOne({ where: { slot: 'waiting' } });
  if (!waiting) return null;
  const attempt = waiting.attempt + 1;
  const started_at = now();
  try {
    const taken = await Run.update(
      { slot: 'running', status: 'running', attempt, tries: 1, started_at, sign_of_life: started_at },
      { multi: true, where: { id: waiting.id, slot: 'waiting', attempt: waiting.attempt } },
    );
    return taken === 1 ? { ...waiting, attempt, tries: 1, started_at } : null;
  } catch (error) {
    if (error.code === 'DUPLICATE_RECORD') return null; // another one has begun to run
    throw error;
  }
};

/** Stops an attempt that is no longer in force. Inside a transaction it holds the run until that ends, so nobody gives it up meanwhile. */
const holdRun = async (run) => {
  if ((await Run.update({ sign_of_life: now() }, { multi: true, where: inForce(run) })) !== 1) throw GIVEN_UP;
};
/** A sign of life after a step, and every five seconds at most while something is worked out. */
const aliveFor = (run) => {
  let last = Date.now();
  return async () => {
    if (Date.now() - last < 5000) return;
    await holdRun(run);
    last = Date.now();
  };
};

/** From here to the end of the attempt nothing is accepted. False when something was since \`counted\` was read; without that number it is not asked. */
const beginToWrite = (run, counted) =>
  ctx.api.transaction(async () => {
    await holdRun(run);
    const where = { key: 'plan', writing_run: null, ...(counted === undefined ? {} : { accepted_count: counted }) };
    return (await PlanRow.update({ writing_run: run.id, writing_attempt: run.attempt }, { multi: true, where })) === 1;
  }, { require: true });
`;
