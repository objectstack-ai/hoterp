import type { JobContext } from '@objectstack/spec/system';
import { many } from './pages.js';

/**
 * A job that one server does at a time, whatever starts it: the servers share nothing but the database, so whose turn it is stands there, in a row of `erp_job_turn` (#925).
 *
 * - A run takes the turn, moves it on while it works and gives it back at the end. One that finds it taken has nothing to do. A server that ended in the middle keeps it for three minutes, then the next run takes it.
 * - ⛔ A server that only slept may wake up after that. So whatever the job writes is in a transaction that begins with the row: it is still this run's turn, and nobody can take it before the transaction is over. When it is
 *   not, nothing is written, and the run has failed.
 */
const HELD = 3 * 60_000;
/** So often it is moved on while the job only reads. */
const MOVED_ON = 30_000;

type Api = JobContext['api'];
type Method = (...given: any[]) => Promise<any>;

const taken = () => ({ code: 'TURN_TAKEN', message: 'Another server has taken this job over, because nothing was heard of this run for three minutes.' });

/**
 * Does `work` when no other run has the turn, with a `ctx` whose every write asks for the turn first. ⛔ In it, one thing after the other: two writes at once would take each other's transaction for their own.
 *
 * `again` says that this run was asked to look at more than usual. When another one is at work, the next one is told so instead.
 */
export const onOneServer = async (ctx: JobContext, key: string, again: boolean, work: (ctx: JobContext, again: boolean) => Promise<void>) => {
  const Turns = ctx.api.object('erp_job_turn');
  const read = () => Turns.findOne({ where: { key } });
  // Of two servers that begin at the same time, the second one's row is refused.
  const turn = (await read()) ?? (await Turns.insert({ key }).catch(read));
  if (!turn) throw new Error('The row that says which server does the job cannot be written.');
  const until = () => new Date(Date.now() + HELD).toISOString();
  const { holder: before = null, held_until = null } = turn;
  const holder = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  const ends = held_until ? new Date(held_until as string).getTime() : 0;
  // Further ahead than any run writes it: by a server whose clock is wrong, and nobody waits for that.
  const ahead = ends > Date.now() + 2 * HELD;
  const free = !before || ends < Date.now() || ahead;
  // ⛔ *Asked Again* ends here and not with the run: one that is ended from outside by what only the night tries would leave it to every run after it, and each of them would end the same way.
  // As it was read, or somebody has taken it or moved it on since.
  if (!free || (await Turns.update({ holder, held_until: until(), taken_at: new Date().toISOString(), asked_again: false }, many({ key, holder: before, held_until }))) !== 1) {
    if (again) await Turns.update({ asked_again: true }, many({ key }));
    return;
  }
  if (before && ahead) ctx.log.warn(`The job was held until ${held_until}, further ahead than any run holds it, so this one has taken it. Do the clocks of the servers agree?`);

  let moved = Date.now();
  let inside = false;
  let lost = false;
  const hold = async () => {
    if (lost || (await Turns.update({ held_until: until() }, many({ key, holder }))) !== 1) {
      lost = true;
      throw taken();
    }
    moved = Date.now();
  };
  const transaction: Api['transaction'] = async (callback, options) => {
    if (inside) return ctx.api.transaction(callback, options);
    if (lost) throw taken();
    return ctx.api.transaction(async (...given) => {
      inside = true;
      try {
        await hold();
        return await callback(...given);
      } finally {
        inside = false;
      }
    }, { ...options, require: true });
  };
  const object = (name: string) => {
    const real = ctx.api.object(name as 'erp_item') as unknown as Record<string, Method>;
    const reads = (method: string): Method => async (...given) => {
      if (!inside && (lost || Date.now() - moved > MOVED_ON)) await hold();
      return real[method]!(...given);
    };
    const writes = (method: string): Method => async (...given) => (inside ? real[method]!(...given) : transaction(() => real[method]!(...given)));
    return {
      find: reads('find'), findOne: reads('findOne'), count: reads('count'), aggregate: reads('aggregate'),
      insert: writes('insert'), update: writes('update'), updateById: writes('updateById'), updateEach: writes('updateEach'), delete: writes('delete'),
    };
  };
  // Once the turn is lost, everything that is still to do fails for that one reason, which the run says in the end.
  const log = { ...ctx.log, error: (...given: Parameters<JobContext['log']['error']>) => (lost ? undefined : ctx.log.error(...given)) };
  try {
    await work({ ...ctx, log, api: { object, transaction } as unknown as Api }, again || Boolean(turn.asked_again));
    if (lost) throw taken();
  } finally {
    if (!lost) await Turns.update({ holder: null, held_until: null }, many({ key, holder }));
  }
};
