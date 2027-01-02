import type { AppObjectName } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { accountsClosedThrough } from '../accounts/closed.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { pressedBy } from '../pressed.js';
import { inChunks, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import { closedThrough } from '../stock/posting.js';

/**
 * **Correct**: rules 408 to 410 of docs/stages/07/design.md, for every document that can be reversed and that a person enters. It is *Reverse*, with a draft written after it in the same transaction:
 * where one is refused, neither is there. Each Reverse takes an `AfterReverse` for that.
 *
 * ⛔ What a person entered comes along, and what the app wrote stays behind: number, approvals, who accepted something, costs. Whoever adds a field to one of these documents that a person fills in adds
 * it to the fields that are copied here. test/correct/fields.test.ts says which one is forgotten.
 */

/** What Reverse has done, for what comes after it in its transaction. */
export interface Reversed {
  original: Row;
  lines: Row[];
  /** The date of the reversal, and the day it is where the company is. */
  date: string;
  today: string;
  /** The number of the reversal. */
  reversal: string;
  /** Rule 22a, as Reverse answers it. */
  count_again?: string;
  /** Rule 77 of docs/stages/03/design.md: goods that left since, and the day that the right receipt has to have. */
  left_since?: string;
  right_date?: string;
}
/** What it answers, the button answers in the place of what Reverse does. */
export type AfterReverse<Done extends Reversed = Reversed> = (done: Done) => Promise<Answer>;
export interface Answer {
  redirectUrl: string;
  openIn: 'self';
}

/** What a button asks with, and where it is pressed. */
interface Correcting {
  object: AppObjectName;
  /** The field with the date of the document. */
  dated: string;
  /** Who may reverse the document and create one like it. */
  capabilities: [reverse: string, enter: string];
  /** The date that was entered, or nothing for the one that is proposed. */
  wanted?: string;
}
type OnDocument = Pick<ActionContext<AppObjectName>, 'user' | 'record' | 'recordLoadDenied'> & Ctx & { recordId?: string | null };

/** Goods that the reversal cannot take out again are gone already. What is left to do then is said beside what is missing. */
const withTheWayOn = (refusal: { code?: string; reason?: string; reasons?: Finding[]; params?: Record<string, string> }) => {
  if (!['NOT_ENOUGH_STOCK', 'NOT_ENOUGH_STOCK_THEN'].includes(refusal.code!)) return refusal;
  const { code, reason, params, reasons = [{ reason: reason!, params }] } = refusal;
  // What waits for inspection or is held is there still, and the message says whom to ask. So is what lies on another shelf: the finding after it says where (rule 383).
  const there = (one: Finding, i: number) => /^(waiting|held|elsewhere|loose|more)/.test(one.reason) || /^(elsewhere|loose)/.test(reasons[i + 1]?.reason ?? '');
  if (reasons.every(there)) return refusal;
  return { code, params, reasons: [...reasons, { reason: 'correcting', params: {} }] };
};

const BUSY = ['STOCK_BUSY', 'DOCUMENT_BUSY', 'MONEY_BUSY'];

/**
 * Rule 409. Without a date it is that of the document, so that the mistake disappears from the day on which it was made, and today where Reverse is refused with that day: because the day is closed, because it
 * or a later one would be short, or for whatever else depends on the day. A document that is in an export is taken back today, since the accountant may have reported that month.
 *
 * The window says the same before anybody presses, as far as it can be told without reversing: `showCorrection` in proposing.ts. So where today is taken after a refusal, the answer says it.
 */
export const correct = async <T extends object>(ctx: OnDocument, { object, dated, capabilities, wanted }: Correcting, reverse: (date: string) => Promise<T>): Promise<T & { dated_today?: string }> => {
  for (const capability of capabilities) pressedBy(ctx, capability);
  const document = (await rowsOf(ctx, object).findOne({ where: { id: ctx.recordId! } })) as Row | null;
  if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
  const [today, day] = [dayText(document.today), dayText(document[dated])];
  const days = wanted ? [wanted] : document.accounting_export || day >= today ? [today] : [day, today];
  for (let otherDay = false; ; otherDay = true)
    try {
      const answer = await reverse(days.shift()!);
      return otherDay ? { ...answer, dated_today: today } : answer;
    } catch (thrown) {
      const refusal = thrown as { code?: string } | null;
      // The platform makes the sentence of a refusal. What has no code is no refusal.
      if (!refusal?.code) throw thrown;
      // Somebody else is at it: that says nothing about the day.
      if (BUSY.includes(refusal.code)) throw thrown;
      if (!days.length) throw withTheWayOn(refusal);
    }
};

export const NOT_CORRECTED = 'NOT_CORRECTED';
/** A decision about held goods is made anew on the hold (rule 213 of docs/stages/06-quality/design.md), and not by a copy of the line that carried it out. */
export const refuseHeld = async (ctx: Ctx, { original, lines }: Reversed, number: string) => {
  const line = lines.find(({ hold }) => hold);
  if (!line) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: line.hold } }))!;
  throw { code: NOT_CORRECTED, reason: 'held', params: { document: original[number], line: String(line.line_number), hold } };
};

export const taken = (row: Row, fields: readonly string[]) => Object.fromEntries(fields.map((field) => [field, row[field] ?? null]));

/** Writes the draft and its lines, which come with their numbers, so that the hook of the lines passes them by. Rule 410: the two documents name each other. */
export const insertDraft = async (
  ctx: Ctx, { object, field, original, header, lines, insert = (values) => rowsOf(ctx, object).insert(values) as Promise<Row> }: {
    object: AppObjectName; field: string; original: Row; header: Row | Record<string, unknown>; lines: (draft: Row) => Record<string, unknown>[]; insert?: (values: Record<string, unknown>) => Promise<Row>;
  },
): Promise<Row> => {
  const draft = await insert({ ...header, last_line_number: original.last_line_number ?? 0, corrects: original.id });
  for (const some of inChunks(lines(draft), 100)) await rowsOf(ctx, `${object}_line`).insert(some.map((line) => ({ ...line, [field]: draft.id })));
  await rowsOf(ctx, object).update({ id: original.id, corrected_by: draft.id });
  return draft;
};

/** Whether this day is closed for stock or for accounts. */
export const isClosed = async (ctx: Ctx, day: string): Promise<boolean> =>
  [await closedThrough(ctx), await accountsClosedThrough(ctx)].some((closed) => closed && day <= closed);

/**
 * Rule 77 of docs/stages/03/design.md: goods of a receipt that left before it was corrected get their cost from the draft only when that has the day of the receipt. ⛔ It only says so: the draft has the date of
 * the reversal (rule 409), and whoever has it open changes that. Where the day is closed no draft can have it, and nothing else would give what left its cost, so the document is not corrected (rule 408).
 */
export const leftSinceThen = async (ctx: Ctx, { original, date, left_since, right_date }: Reversed, number: string): Promise<Record<string, string | undefined>> => {
  if (!left_since || right_date === date) return {};
  if (await isClosed(ctx, right_date!)) throw { code: NOT_CORRECTED, reason: 'left_since', params: { document: original[number], goods: left_since, day: right_date! } };
  return { left_since, right_date };
};

/** What the button answers. The draft is opened, and the dialog stands over it and says what else there is to say. */
export const answerDraft = (
  object: AppObjectName, draft: Row, number: string, { date, reversal, count_again }: Reversed, more: Record<string, string | undefined> = {},
): Answer & Record<string, unknown> => ({
  drafts: [{ number: draft[number], date, reversal }], count_again, ...more,
  redirectUrl: `/apps/app.objectstack.hoterp/${object}/record/${draft.id}`, openIn: 'self',
});

/**
 * Rule 76: what a posted cost entry added to a line of the document is no more on the new one. The numbers of these entries, to be reversed and entered again. ⛔ Not for a supplier's bill: Reverse refuses it
 * while an entry names a line of it.
 */
export const costEntriesOn = async (ctx: Ctx, lineField: 'receipt_line' | 'movement_line', lines: Row[]): Promise<string | undefined> => {
  const entries: string[] = [];
  for (const some of inChunks(lines.map(({ id }) => id as string), 100))
    entries.push(...(await ctx.api.object('erp_cost_entry_line').find({ where: { [lineField]: { $in: some } }, fields: ['id', 'cost_entry'], limit: 5000 })).map(({ cost_entry }) => cost_entry!));
  const posted = [...(await rowsById(ctx, 'erp_cost_entry', entries, ['entry_number', 'status'])).values()].filter(({ status }) => status === 'posted');
  return posted.map(({ entry_number }) => entry_number as string).sort().join(', ') || undefined;
};
