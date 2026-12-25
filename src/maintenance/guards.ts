import { UNIT_ENTERED } from '../posting/units-entered.js';
import { LOCKS } from './locks.js';

/**
 * What a person changes on a job, on its steps or on its parts changes only while the job is open or in progress. Source texts for the hooks, because a body
 * cannot import. ⛔ Never copy them by hand.
 *
 * Every such change takes the job first. So it waits for a Finish or a Cancel under way and is refused then, and because it is in one transaction with the change,
 * these wait for the change and see it (EX-06-55). ⛔ Whatever a card adds to one of these hooks comes after this text. `closedStates` refuses what comes later,
 * and what an action writes passes: it has taken the job by itself. The hooks run as the system, because the status is read-only for a person.
 */
export const BY_PERSON = `${LOCKS}
      const byPerson = Boolean(ctx.user && !ctx.session?.isSystem);
`;
/** After `BY_PERSON`, in the hooks of a job and of its steps and parts. */
export const UNFINISHED_JOB = `
      const takeUnfinishedJob = async (id) => {
        const job = await takeJob(id);
        if (job && ['done', 'cancelled'].includes(job.status)) throw { code: 'JOB_JUST_CLOSED', params: { job: job.job_number } };
        return job; // of a job that does not exist, the platform refuses the line
      };
`;

/** After `BY_PERSON`, in the hook of the job itself: a job is never deleted. Whom no permission set stops, such as the owner of the installation, this does. */
export const jobStays = `
      if (ctx.event === 'beforeDelete' && byPerson) throw { code: 'JOB_STAYS', params: { job: ctx.previous.job_number } };
`;

/** For the hook of the job itself, before update and delete. Leaves `before`, the job as it is now. ⛔ Whatever comes after this text takes that and not `ctx.previous`. */
export const unfinishedOnly = `
      const before = (ctx.previous && byPerson && (await takeUnfinishedJob(ctx.previous.id))) || ctx.previous;
`;

interface Lines {
  /** The object of the lines, and the field for what they are on. */
  object: string;
  field: 'maintenance_job' | 'maintenance_plan' | 'inspection_plan';
  /** Also the reason of LINE_STAYS. */
  called: 'job' | 'plan';
  /** What takes the job or the plan, by its name in `LOCKS` or in a text that stands before this one. */
  taken: 'takeJob' | 'takePlan' | 'takeInspectionPlan';
  /** The field of the job or the plan that counts the places it has given. */
  counter: 'last_step' | 'last_part' | 'last_check';
}
/**
 * For the hook of the steps or parts of a job or a plan, before insert, update and delete. A line stays where it is, and one that is saved without a place in the
 * list comes last. An action that makes lines gives them their places itself. Leaves `line`, the line as it will be, `on`, the job or the plan if it was taken, and
 * `before`: the line as it is now, undefined for a new one. ⛔ Whatever comes after this text takes `before` and not `ctx.previous`, which was read before the
 * wait: somebody else may have given the line another item since.
 */
export const lineOf = ({ object, field, called, taken, counter }: Lines) => `
      const line = { ...ctx.previous, ...ctx.input };
      if (ctx.previous && line.${field} !== ctx.previous.${field}) throw { code: 'LINE_STAYS', reason: '${called}' };
      const comesLast = ctx.event !== 'beforeDelete' && line.position == null;
      const on = line.${field} && (byPerson || comesLast) ? await ${called === 'job' ? `(byPerson ? takeUnfinishedJob : ${taken})` : taken}(line.${field}) : null;
      if (on && comesLast) {
        const [last] = await ctx.api.object('${object}').find({
          where: { ${field}: on.id, position: { $ne: null } }, orderBy: [{ field: 'position', order: 'desc' }], fields: ['id', 'position'], limit: 1,
        });
        // Rows of one import do not see each other: their hooks all run before the first is saved. So the ${called} counts the places it has given.
        ctx.input.position = line.position = Math.max(last ? Number(last.position) + 1 : 0, on.${counter} || 0);
        await ctx.api.object('erp_${field}').update({ ${counter}: line.position + 1 }, { multi: true, where: { id: on.id } });
      }
      let before = ctx.previous;
      if (before && byPerson) {
        before = (await ctx.api.object('${object}').findOne({ where: { id: before.id } })) || before;
        Object.assign(line, before, ctx.input);
      }
`;

/**
 * After `lineOf`, on a part: one that names no unit is in the item's base unit, and a unit that the item does not have is refused. Leaves `item`, which is undefined
 * when the part is deleted. An item that is not there the platform refuses.
 */
export const itemOfPart = `${UNIT_ENTERED}
      const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        line.unit ||= item.base_unit;
        line.line_number = Number(line.position) + 1; // what the message calls the line
        await refuseUnitEntered(item);
        ctx.input.unit = line.unit;
      }
`;

export const PLAN_STEPS = { object: 'erp_maintenance_plan_step', field: 'maintenance_plan', called: 'plan', taken: 'takePlan', counter: 'last_step' } as const;
export const PLAN_PARTS = { object: 'erp_maintenance_plan_part', field: 'maintenance_plan', called: 'plan', taken: 'takePlan', counter: 'last_part' } as const;
export const JOB_STEPS = { object: 'erp_maintenance_job_step', field: 'maintenance_job', called: 'job', taken: 'takeJob', counter: 'last_step' } as const;
export const JOB_PARTS = { object: 'erp_maintenance_job_part', field: 'maintenance_job', called: 'job', taken: 'takeJob', counter: 'last_part' } as const;

/**
 * When the hook of a job's steps or parts runs. Lines that the system copies pass it by, which saves a sandbox of 30 ms for each: it says so in `copied` and gives them
 * their places. A link that the system writes passes too, and so does the platform when it empties the link of a part whose draft is deleted, also on a done job
 * (rule 172). A person cannot pass: these fields are read-only, and the platform takes them out of what a person writes before it evaluates the condition.
 */
export const jobLineWrittenByHand = (link: 'repair' | 'movement_line') =>
  `previous == null ? !(has(record.copied) && record.copied == true) : (has(record.${link}) ? record.${link} : null) == (has(previous.${link}) ? previous.${link} : null)`;

/**
 * The same for the steps and parts of a plan, which *Copy to Other Equipment* copies: a plan with 20 steps goes to 100 machines in one press. The plan they come from has
 * room for them, and so has the copy. The demo plans bring their steps and parts so too.
 */
export const planLineWrittenByHand = 'previous != null || !(has(record.copied) && record.copied == true)';
