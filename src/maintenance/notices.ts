/**
 * Who is told what: rule 174 of docs/stages/06-equipment/design.md. Source texts for bodies, because a body cannot import. ⛔ Never copy them by hand.
 *
 * A notice is a row of `erp_maintenance_notice`. It belongs to the transaction in which something happened, and the flow sends it once that is committed
 * (src/flows/maintenance-notice.flow.ts). Finish, Cancel and Ask for Parts give it its words, taken before their transaction. The hook of a job is always inside
 * one, where `ctx.text` waits for a second connection, and the maintenance check has no texts. So these two write a row without words,
 * only with the number of the job as its title and what the job is about as its message, and **the flow finds the words**.
 */
export interface Notices {
  /**
   * Writes one `erp_maintenance_notice` for each of these people. An empty place among them is nobody: a job that nobody reported or nobody has. Someone who is
   * banned or no longer a member is replaced by the administrators, as in rule 25, who get one notice however many they stand in for. Whoever pressed the button is
   * left out: nobody is told what they did themselves. What is overdue nobody did, and the maintenance check that tells of it is nobody.
   *
   * `about` says what happened, to what and when. It begins with `given|` or `overdue|` only when the row has no words: by that the flow knows which to give it.
   * `organization_id` is that of the job, and is read if it is not said.
   * The same thing told a second time is refused with DUPLICATE_RECORD, for all of these people at once. ⛔ Whatever can refuse comes before the first notice.
   */
  tell(people: (string | null | undefined)[], notice: { about: string; title: string; message: string; maintenance_job: string; stock_movement?: string; organization_id?: string }): Promise<void>;
}
/**
 * The source text for Finish, Cancel and Ask for Parts. A text below that needs it puts it in front of its own.
 *
 * The rows are numbered and do not name the person in their key: two servers that find one job overdue may see it assigned to two different people, and still only
 * one of them tells. They are written in one statement, so all of them are there or none.
 */
export const NOTICES = `
/** Each of these people who can read a notice about this job, and null for the others. */
const readers = async (meant, maintenance_job, itsOrganization) => {
  const organization_id = itsOrganization ?? (await ctx.api.object('erp_maintenance_job').findOne({ where: { id: maintenance_job }, fields: ['id', 'organization_id'] })).organization_id;
  const users = await ctx.api.object('sys_user').find({ where: { id: { $in: meant } }, fields: ['id', 'banned'] });
  const members = await ctx.api.object('sys_member').find({ where: { user_id: { $in: meant } }, fields: ['user_id', 'organization_id'] });
  // Someone who has left the organization finds nothing of it in the inbox.
  const canRead = (id) => users.some((user) => user.id === id && !user.banned) && members.some((member) => member.user_id === id && member.organization_id === organization_id);
  return meant.map((id) => (canRead(id) ? id : null));
};
const tell = async (people, { about, maintenance_job, stock_movement = null, title, message, organization_id }) => {
  const meant = [...new Set(people.filter((id) => id && id !== ctx.user?.id))];
  if (!meant.length) return;
  const recipients = [...new Set(await readers(meant, maintenance_job, organization_id))];
  await ctx.api.object('erp_maintenance_notice').insert(recipients.map((recipient, i) => ({ key: about + '|' + (i + 1), recipient, title, message, maintenance_job, stock_movement })));
};
`;

/**
 * For the hook of a job, after insert and update: whoever it is given to is told, unless they gave it to themselves. Who did it is known to the hook whatever
 * button they pressed. A job that is entered as done, as the sample data has them, is no news.
 *
 * Several who give it to the same person at one moment all compare with the job as it was before the first of them. So the key names that state and the person, and
 * whoever comes later finds the notice of the first: the job itself lets only one of them at it at a time.
 */
export const tellAssigned = `${NOTICES}
      const { id, assigned_to, status, job_number, subject, organization_id } = ctx.result;
      const about = 'given|' + id + '|' + assigned_to + '|' + (ctx.previous ? new Date(ctx.previous.updated_at).toISOString() : 'new');
      const told = async () => ctx.previous && (await ctx.api.object('erp_maintenance_notice').findOne({ where: { key: about + '|1' }, fields: ['id'] }));
      if (!['done', 'cancelled'].includes(status) && !(await told()))
        await tell([assigned_to], { organization_id, about, title: job_number, message: subject, maintenance_job: id });
`;

/** What the notice that a job is overdue says it is about, and which jobs are. It is told once for each time that the job became overdue. */
const OVERDUE = `
      const aboutOverdue = ({ id, overdue_since }) => 'overdue|' + id + '|' + new Date(overdue_since).toISOString();
      const isOverdue = { status: unfinished, overdue: true };
`;

/**
 * For the maintenance check, after it has written what is overdue. A job is told of once for each time it became overdue, so somebody who is given it later reads
 * only that it is theirs. It looks for what has no notice and not for what this check has written, so the next check makes up for a server that stopped.
 *
 * Before that, a notice that was not sent within ten minutes is written again, whatever it is about, because it is sent when it is written (rule 25). The old row
 * first gives up its key, and only one server gets to do that. It goes last, so that a server which stops in between leaves something for the next check to find.
 */
export const tellOverdue = `${NOTICES}
      const Notices = ctx.api.object('erp_maintenance_notice');
      const unlessThere = async (write) => {
        try {
          await write();
        } catch (error) {
          if (error?.code !== 'DUPLICATE_RECORD') throw error; // another server was first
        }
      };
      const LOST = '|lost';
      await inPages('erp_maintenance_notice', { told: false, created_at: { $lt: new Date(Date.now() - 600_000).toISOString() } },
        ['key', 'recipient', 'title', 'message', 'maintenance_job', 'stock_movement'], async (lost) => {
          for (const { id, key, recipient, title, message, maintenance_job, stock_movement } of lost) {
            const untold = { id: { $in: [id] }, told: false };
            if (!key.endsWith(LOST) && (await Notices.update({ key: key + LOST }, { multi: true, where: { ...untold, key } })) !== 1) continue;
            const [reader] = recipient ? await readers([recipient], maintenance_job) : [null]; // they may have left since
            await unlessThere(() => Notices.insert({ key: key.replace(LOST, ''), recipient: reader, title, message, maintenance_job, stock_movement }));
            await Notices.delete({ multi: true, where: untold });
          }
        });

${OVERDUE}      await inPages('erp_maintenance_job', isOverdue, ['overdue_since', 'equipment'], async (jobs) => {
        const there = await Notices.find({ where: { key: { $in: jobs.map((job) => aboutOverdue(job) + '|1') } }, fields: ['id', 'key'], limit: 1000 });
        const known = new Set(there.map(({ key }) => key));
        const untold = jobs.filter((job) => !known.has(aboutOverdue(job) + '|1'));
        if (!untold.length) return;
        const machines = await ctx.api.object('erp_equipment').find({ where: { id: { $in: [...new Set(untold.map((job) => job.equipment))] } }, fields: ['id', 'responsible'], limit: 1000 });
        const responsibleFor = new Map(machines.map((machine) => [machine.id, machine.responsible]));
        for (const { id } of mixed(untold)) {
          const job = await Jobs.findOne({ where: { id, ...isOverdue } });
          if (!job) continue; // finished since
          if (await Notices.findOne({ where: { key: aboutOverdue(job) + '|1' }, fields: ['id'] })) continue; // another server was faster
          const { assigned_to, equipment, organization_id, job_number: title, subject: message } = job;
          await unlessThere(() => tell([assigned_to, responsibleFor.get(equipment)], { about: aboutOverdue(job), organization_id, title, message, maintenance_job: id }));
        }
      });
`;

/**
 * For the maintenance check, at its very end: since when a notice is over. From then on nothing comes about with its key again, and 90 days later the platform deletes it
 * (src/objects/maintenance-notice.object.ts). Only what is overdue is looked for again, so such a notice counts as long as the job is overdue since the same moment. Every
 * other key names a moment that has passed, or a draft that is made once: the flow that sends such a notice says at once that it is over
 * (src/flows/maintenance-notice.flow.ts), and here come only those from before it did.
 *
 * What does not fit into the time of the check waits for the next one: nothing depends on it.
 */
export const endNotices = `${OVERDUE}
      await inPages('erp_maintenance_notice', { told: true, over_since: null }, ['key', 'maintenance_job'], async (sent) => {
        if (Date.now() - begun > 540_000) return;
        const about = sent.filter(({ key }) => key.startsWith('overdue|')).map((notice) => notice.maintenance_job);
        const jobs = about.length ? await Jobs.find({ where: { id: { $in: [...new Set(about)] }, ...isOverdue }, fields: ['id', 'overdue_since'], limit: 1000 }) : [];
        const counts = new Set(jobs.map(aboutOverdue));
        const over = sent.filter(({ key }) => !counts.has(key.slice(0, key.lastIndexOf('|')))).map(({ id }) => id);
        if (over.length) await ctx.api.object('erp_maintenance_notice').update({ over_since: new Date().toISOString() }, { multi: true, where: { id: { $in: over }, over_since: null } });
      });
`;
