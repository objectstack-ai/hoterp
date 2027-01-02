import { defineStack } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import hoterp from '../kit/hoterp';
import { logicText } from '../kit/logic-texts';
import { workRun } from '../../src/planning/run/run';
import { refusals } from '../../src/posting/refusals';
import { ONE_PIECE_EACH } from './one-piece-each';

/** How long a run may be silent here, in place of ten minutes, so that a test can wait for it. */
export const SILENCE = 8_000;

/**
 * One piece of every item, which a test steers while the servers run: by the description of the item STEER, as JSON. `busy` is how many milliseconds the calculation takes, `silent` that it gives
 * no sign of life meanwhile, and `quantity` what it suggests of each item, so that a test can tell the plans apart. `total`
 * is how many suggestions there are, more than one of an item, and `late` by how many days each is. `only` names the one server that works runs.
 */
const STEERED = `${ONE_PIECE_EACH.replace('const calculate =', 'const onePieceEach =')}
const calculate = async (input, pause) => {
  const steer = await ctx.api.object('erp_item').findOne({ where: { code: 'STEER' }, fields: ['id', 'description'] });
  const { busy = 0, silent = false, quantity = 1, total, late = null } = JSON.parse(steer?.description || '{}');
  for (const until = Date.now() + busy; Date.now() < until; ) {
    for (const step = Math.min(until, Date.now() + 200); Date.now() < step; );
    if (!silent) await pause();
  }
  const plan = await onePieceEach(input, pause);
  const suggestions = plan.suggestions.map((suggestion) => ({ ...suggestion, quantity: quantity * 100000, late_by: late }));
  return { ...plan, suggestions: total ? Array.from({ length: total }, (_, i) => suggestions[i % suggestions.length]) : suggestions };
};
`;

/** What *Order* does as far as a run is concerned, for one suggestion: takes the plan, then the suggestion, and makes a draft. The buttons of the app would refuse here: the plan of a test says what nobody needs. */
const AcceptOne = defineAction({
  name: 'test_accept',
  label: 'Accept',
  objectName: 'erp_suggestion',
  type: 'script',
  locations: ['record'],
  refusals: refusals('PLAN_IS_BEING_WRITTEN', 'DOCUMENT_NOT_FOUND'),
  body: {
    language: 'js',
    source: `${logicText({ withCtx: { 'planning/plan-row': ['thePlan', 'takePlan'] } })}
      await thePlan();
      return ctx.api.transaction(async () => {
        await takePlan();
        const Suggestion = ctx.api.object('erp_suggestion');
        if ((await Suggestion.update({ status: 'accepted' }, { multi: true, where: { id: ctx.recordId, status: 'open' } })) !== 1) throw { code: 'DOCUMENT_NOT_FOUND' };
        const accepted_at = new Date().toISOString();
        const request = await ctx.api.object('erp_purchase_request').insert({ note: 'accepted' });
        return { request: request.id, accepted_at };
      }, { require: true });
    `,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30_000,
  },
});

const steeredRun = (server: string) => `
  const steering = await ctx.api.object('erp_item').findOne({ where: { code: 'STEER' }, fields: ['id', 'description'] });
  if (![undefined, '${server}'].includes(JSON.parse(steering?.description || '{}').only)) return;
  ${workRun({ calculate: STEERED }).replace('const LONGEST_SILENCE = 10 * 60_000;', `const LONGEST_SILENCE = ${SILENCE};`)}`;

const everySecond = (source: (own: string) => string) => ({
  ...hoterp,
  objects: hoterp.objects?.map(({ actions: _, ...object }) => object), // `defineStack` has already put each action on its object, and refuses to find it in both places
  // Without the plan of the night: at every tenth minute it asks for a run of its own, and *Calculate*, which a test presses in that moment, is refused because one waits already.
  jobs: hoterp.jobs?.filter(({ name }) => name !== 'erp_ask_for_nightly_plan').map((job) =>
    job.name === 'erp_work_planning_run'
      ? { ...job, schedule: { type: 'interval' as const, intervalMs: 1_000 }, body: { ...job.body!, source: source(job.body!.source) } }
      : job,
  ),
});

/**
 * The app as it is, with the job that works a run every second in place of every minute, a calculation that a test steers, and an action that accepts one
 * suggestion as it is. The server has a name, so that a test knows which one to stop.
 */
export const planningOn = (server: 'first' | 'second') => defineStack({ ...everySecond(() => steeredRun(server)), actions: [...hoterp.actions!, AcceptOne] });

/** The app with its own calculation, which it looks for every second. For the run `later` days have passed, as the description of the item STEER says it, if there is one. */
export const calculatingEverySecond = () => {
  const today = /const today ?= ?dayOf\(run\.started_at\);/; // the build takes out blanks
  return defineStack(everySecond((own) => {
    if (!today.test(own)) throw new Error(`The run does not say any more: ${today}`);
    return own.replace(today, `const steer = await ctx.api.object('erp_item').findOne({ where: { code: 'STEER' }, fields: ['id', 'description'] });
      const today = dayOf(new Date(run.started_at).getTime() + 86_400_000 * (JSON.parse(steer?.description || '{}').later ?? 0));`);
  }));
};
