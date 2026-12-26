import type { HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';

/**
 * Who is told what: rule 174 of docs/stages/06-equipment/design.md.
 *
 * A notice is a row of `erp_maintenance_notice`. It belongs to the transaction in which something happened, and the flow sends it once that is committed
 * (src/flows/maintenance-notice.flow.ts). Finish, Cancel and Ask for Parts give it its words, taken before their transaction. The hook of a job is always inside
 * one, where `ctx.text` waits for a second connection, and the maintenance check has no texts. So these two write a row without words,
 * only with the number of the job as its title and what the job is about as its message, and **the flow finds the words**.
 */
export interface Notice {
  /** What happened, to what and when. It begins with `given|` or `overdue|` only when the row has no words: by that the flow knows which to give it. */
  about: string;
  title: string;
  message: string;
  maintenance_job: string;
  stock_movement?: string | null;
  /** That of the job. It is read if it is not said. */
  organization_id?: string | null;
}

/** Each of these people who can read a notice about this job, and null for the others. */
export const readers = async (ctx: Ctx, meant: string[], maintenance_job: string, itsOrganization?: string | null) => {
  const organization_id = itsOrganization ?? (await ctx.api.object('erp_maintenance_job').findOne({ where: { id: maintenance_job }, fields: ['id', 'organization_id'] }))!.organization_id;
  const users = await ctx.api.object('sys_user').find({ where: { id: { $in: meant } }, fields: ['id', 'banned'] });
  const members = await ctx.api.object('sys_member').find({ where: { user_id: { $in: meant } }, fields: ['user_id', 'organization_id'] });
  // Someone who has left the organization finds nothing of it in the inbox.
  const canRead = (id: string) => users.some((user) => user.id === id && !user.banned) && members.some((member) => member.user_id === id && member.organization_id === organization_id);
  return meant.map((id) => (canRead(id) ? id : null));
};

/**
 * Writes one `erp_maintenance_notice` for each of these people. An empty place among them is nobody: a job that nobody reported or nobody has. Someone who is
 * banned or no longer a member is replaced by the administrators, as in rule 25, who get one notice however many they stand in for. Whoever pressed the button is
 * left out: nobody is told what they did themselves. What is overdue nobody did, and the maintenance check that tells of it is nobody.
 *
 * The same thing told a second time is refused with DUPLICATE_RECORD, for all of these people at once. ⛔ Whatever can refuse comes before the first notice.
 *
 * The rows are numbered and do not name the person in their key: two servers that find one job overdue may see it assigned to two different people, and still only
 * one of them tells. They are written in one statement, so all of them are there or none.
 */
export const tell = async (ctx: Ctx, people: (string | null | undefined)[], { about, maintenance_job, stock_movement = null, title, message, organization_id }: Notice) => {
  const meant = [...new Set(people.filter((id): id is string => Boolean(id) && id !== ctx.user?.id))];
  if (!meant.length) return;
  const recipients = [...new Set(await readers(ctx, meant, maintenance_job, organization_id))];
  await ctx.api.object('erp_maintenance_notice').insert(recipients.map((recipient, i) => ({ key: about + '|' + (i + 1), recipient, title, message, maintenance_job, stock_movement })));
};

/**
 * For the hook of a job, after insert and update: whoever it is given to is told, unless they gave it to themselves. Who did it is known to the hook whatever
 * button they pressed. A job that is entered as done, as the sample data has them, is no news.
 *
 * Several who give it to the same person at one moment all compare with the job as it was before the first of them. So the key names that state and the person, and
 * whoever comes later finds the notice of the first: the job itself lets only one of them at it at a time.
 */
export const tellAssigned = async (ctx: HookContext<'erp_maintenance_job', 'afterInsert' | 'afterUpdate'>) => {
  const { id, assigned_to, status, job_number, subject, organization_id } = ctx.result;
  const about = 'given|' + id + '|' + assigned_to + '|' + (ctx.previous ? new Date(ctx.previous.updated_at!).toISOString() : 'new');
  const told = async () => ctx.previous && (await ctx.api.object('erp_maintenance_notice').findOne({ where: { key: about + '|1' }, fields: ['id'] }));
  if (!['done', 'cancelled'].includes(status!) && !(await told()))
    await tell(ctx, [assigned_to], { organization_id, about, title: job_number!, message: subject, maintenance_job: id });
};
