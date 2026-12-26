import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { dayText } from '../days.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';

const SHOWN = ['kind', 'item', 'warehouse', 'quantity', 'wanted_quantity', 'rests_on_day', 'rests_on_wanted'] as const;
const asRead = (field: string, value: unknown) => (value == null ? null : field.startsWith('rests_on') ? dayText(value) : value);

/**
 * Rule 261 of docs/stages/05/design.md: a message that was seen is hidden until the run finds something of it changed (`seenNoMore` in src/planning/run/writing.ts).
 *
 * A run that is writing holds the rows it changes. Whoever presses then is told to try again, and one that begins to write at that moment is waited for. The message then says something else than what was seen, so it is marked only while it still says what
 * it said when this began. One that somebody has marked already keeps their name.
 */
export const seeMessages = async (input: Ticked, ctx: ActionContext<'erp_plan_message', unknown>) => {
  const ids = [...new Set(tickedOf(input, ctx))].sort();
  mayPressOn(ctx, ids, 'erp_work_with_plan');
  const Messages = ctx.api.object('erp_plan_message');
  const messages: AppRecord<'erp_plan_message'>[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    messages.push(...(await Messages.find({ where: { id: { $in: ids.slice(i, i + 500) }, seen_at: null }, fields: ['id', ...SHOWN], orderBy: [{ field: 'id', order: 'asc' }], limit: 500 })));
  }
  // It would wait for the run until its time is over.
  if ((await ctx.api.object('erp_plan').findOne({ where: { key: 'plan' }, fields: ['id', 'writing_run'] }))?.writing_run) throw { code: 'PLAN_IS_BEING_WRITTEN' };
  const seen = { seen_by: ctx.user.id, seen_at: new Date().toISOString() };
  await ctx.api.transaction(async () => {
    for (const message of messages) {
      const said = Object.fromEntries(SHOWN.map((field) => [field, asRead(field, message[field])]));
      await Messages.update(seen, { multi: true, where: { id: message.id, seen_at: null, ...said } });
    }
  }, { require: true });
};
