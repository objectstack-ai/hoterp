import { rowsOf, type Ctx, type Row } from '../context.js';
import { companyCurrency, organizationOf, rateOn } from '../exchange-rates.js';
import { inCompanyCurrency } from '../money/currency.js';
import { decidedOnce } from '../money/decided-once.js';
import { approversAmong, mayDecide } from './people.js';
import type { Asked, Version } from './versions.js';
import { askedNames, askedNow, namesOf, openRequest, ours, peopleOf, refuseHeld, refuseWaiting } from './waiting.js';

/**
 * Rules 341 to 350 of docs/stages/07/design.md for the asking buttons: *Confirm*, *Submit* and *Post*.
 *
 * ```ts
 * return withApproval(ctx, PURCHASE_ORDER, id, shown, (press) => ctx.api.transaction(async () => {
 *   …                                                        // takes the document, reads it and makes all its checks
 *   const wentOn = await approvalAtPress(ctx, press, { … });  // the last check. ⛔ Before anything that takes stock
 *   …                                                        // writes, with `wentOn` on the document
 * }, { require: true }));
 * ```
 *
 * Where somebody has to be asked, `approvalAtPress` ends the transaction, so that nothing of it stays, and `withApproval` asks in a second one.
 */
export type Kind = 'purchase_order' | 'sales_order' | 'purchase_request' | 'issue' | 'transfer';
interface Document {
  object: string;
  /** The field with its number. */
  number: string;
}
/** Why the last answer did not count: whoever gave it wrote the document or asked for it, or is no approver, or one of the first two handed the request on as an administrator. */
type NotCounted = { why: 'by_writer' | 'by_no_approver' } | { why: 'handed_on'; by: string };
interface ToAsk {
  /** Whom. */
  people: string[];
  version: Version;
  /** What the document and its lines are, of what somebody is asked about. */
  as_read: string;
  read(): Promise<string>;
  /** What the approver is told beside the document. */
  also: Record<string, unknown>;
  /** The last answer, where it does not count. */
  not_counted?: { person: string } & NotCounted;
}
/** What the window of the button named, as the page had it: `field` is the total with tax of an order, or the number of lines (rule 345). A press on ticked rows, or over the API, can come without it. */
export interface Shown {
  field: 'total_with_tax' | 'line_count';
  value: unknown;
  last_changed: unknown;
}
/** What one press finds out, for `withApproval`. */
export interface Press {
  shown: Shown;
  /** Nobody has changed the document since the page was read. */
  unchanged?: boolean;
  /** Writes on the draft what Confirm has worked out, where the window named something else. */
  keep?: () => Promise<unknown>;
  ask?: ToAsk;
  /** The document is *pending*, and nobody is asked: the server stopped in between. */
  nobodyAsked?: boolean;
  /** Whoever presses has approved it by that. */
  approvedByPressing?: boolean;
  /** An AI agent presses. It asks, also when it works for an approver. */
  byAgent?: boolean;
}

/** What the asking button writes on the document when that goes on. */
export type WentOn = Record<string, unknown>;

interface AtPress {
  kind: Kind;
  document: Row;
  of: Document;
  version: Version;
  /** Whether this version, of what was approved or of what went on, covers the document as it is. */
  covers(before: Version): boolean;
  /** What went on last, where the document has kept none. */
  wentOnBefore?(): Promise<Version | undefined>;
  /** The amount that the rows are compared with, or null when nobody can say. Not for a kind without a price. */
  amount?: { total: number; currency: string; day: string } | null;
  /** What would refuse the document only when it is written: nobody is asked about one that cannot go on. */
  lastCheck?(): Promise<void>;
  /**
   * What the window has to name for a press that approves, and what writes that on the draft where it is not there. Nothing writes the number of lines: the platform counts them, and a draft from before
   * there was that field gets it from `os migrate summary-nulls --apply`.
   */
  shows: { value: number; keep?(last_changed: unknown): Promise<unknown> };
  /** Rule 348: fields of the document that tell the approver what whoever asks has ticked. */
  tell?(): Promise<Record<string, unknown>>;
  /** What the button read of the document and its lines, and what they are when it is called. */
  as_read: string;
  read(): Promise<string>;
}

type Rule = Row & { above: number; approvers: string[] };
/** Rule 342: the row that counts, of those that are active. */
const rowFor = async (ctx: Ctx, kind: Kind, amount: AtPress['amount']): Promise<Rule | undefined> => {
  const organization_id = organizationOf(ctx);
  const rules = (await rowsOf(ctx, 'erp_approval_rule').find({ where: { kind, active: true, ...(organization_id ? { organization_id } : {}) }, orderBy: [{ field: 'above', order: 'desc' }], limit: 200 }))
    .map((rule) => ({ ...rule, above: Number(rule.above), approvers: peopleOf(rule.approvers) })) as Rule[];
  if (!rules.length || amount === undefined) return rules[0];
  const { total, currency, day } = amount ?? {};
  const company = amount && (await companyCurrency(ctx, organization_id));
  const rate = !company ? null : currency === company ? 1 : await rateOn(ctx, currency!, day!, organization_id);
  if (rate == null) return rules[0];
  const worth = inCompanyCurrency(total!, currency!, rate, company!);
  return rules.find(({ above }) => above < worth || above === 0);
};

/** The last request of ours about the document. */
const lastRequest = async (ctx: Ctx, object: string, id: string, where: object = {}): Promise<Row | undefined> =>
  ((await rowsOf(ctx, 'sys_approval_request').find({ where: { object_name: object, record_id: id, ...ours(object), ...where }, orderBy: [{ field: 'created_at', order: 'desc' }], limit: 1 })) as Row[])[0];

/** Whether what was approved counts as things are now (rule 345), or why not. */
const whyNotCounted = async (ctx: Ctx, { object, id, approver, asked_by, own }: { object: string; id: string; approver: string } & Pick<Asked, 'asked_by' | 'own'>, writers: Set<string>): Promise<NotCounted | undefined> => {
  const wrote = (person: string) => writers.has(person) || person === asked_by;
  if (wrote(approver) && !own?.includes(approver)) return { why: 'by_writer' };
  // The switch is for an approver: an administrator without the position does not decide what they wrote or asked for.
  if (!(wrote(approver) ? (await approversAmong(ctx, [approver])).length > 0 : await mayDecide(ctx, approver))) return { why: 'by_no_approver' };
  // Without one, it was approved by pressing.
  const request = asked_by && (await lastRequest(ctx, object, id, { status: 'approved' }));
  if (!request) return undefined;
  const handed = (await rowsOf(ctx, 'sys_approval_action').find({
    where: { request_id: request.id, action: 'reassign', actor_id: { $in: [...writers, asked_by] } }, orderBy: [{ field: 'created_at', order: 'asc' }], limit: 1000,
  })) as Row[];
  // As administrator is every place that was not their own, whether or not they had one.
  const one = handed.find(({ via_override, reassign_from, acted_as }) => via_override || reassign_from !== acted_as);
  return one && { why: 'handed_on', by: one.actor_id };
};

/**
 * For taking the document: whether it is as the page had it. That is asked by the write that takes it, so nobody changes it in between. ⛔ `take` is the first write of the button on the document: each
 * write moves *last changed*. Answers what `take` answers.
 */
export const takeAsShown = async (press: Press, take: (where: Record<string, unknown>) => Promise<boolean>): Promise<boolean> => {
  const { last_changed } = press.shown;
  press.unchanged = Boolean(last_changed) && (await take({ updated_at: last_changed }));
  return press.unchanged || take({});
};
/** A press that would approve approves what the page showed, or nothing: rule 345. */
const refuseUnshown = async (ctx: Ctx, press: Press, document: Row, of: Document, { value, keep }: AtPress['shows']) => {
  const { shown, unchanged } = press;
  const names = { document: document[of.number] };
  if (unchanged && shown.value != null && Number(shown.value) === value) return;
  // An assistant does not approve, so its press asks somebody. Only the hook of what is written knows it.
  await rowsOf(ctx, of.object).update({ id: document.id, approved_at: new Date().toISOString(), to_go_on: false });
  // A draft from before there was such a field shows nothing in it.
  if (!shown.last_changed || (shown.value == null && document[shown.field] != null)) throw { code: 'OPEN_TO_APPROVE', params: names };
  if (unchanged && keep) press.keep = () => keep(shown.last_changed);
  throw { code: 'DRAFT_JUST_CHANGED', params: names };
};

/** The last check of an asking button, with the document as it is held. Answers what goes on it with everything else, or ends the transaction. */
export const approvalAtPress = async (ctx: Ctx, press: Press, { kind, document, of, version, covers, wentOnBefore, amount, lastCheck, shows, tell, as_read, read }: AtPress): Promise<WentOn> => {
  const writers = new Set([document.created_by, ...peopleOf(document.changed_by)].filter(Boolean).map(String));
  const approved = document.approved_version as Asked | null;
  const not_counted = approved && document.approved_by ? await whyNotCounted(ctx, { object: of.object, id: document.id, approver: document.approved_by, asked_by: approved.asked_by, own: approved.own }, writers) : undefined;
  // Rule 345: an approval that does not count at a press never counts again. Who gave it stays on a document that has gone on by it and goes on now, and is emptied on one that never did or that asks anew.
  const gone = { approved_version: null, approved_by: null, approved_at: null };
  const never = document.to_go_on ? { ...gone, ...(document.approval === 'approved' ? { approval: null } : {}) } : { approved_version: null };
  const goesOn: WentOn = { went_on_version: version, to_go_on: false, changed_by: null, ...(not_counted && never) };
  const row = await rowFor(ctx, kind, amount);
  if (!row) return goesOn;
  const before: Version | undefined = document.went_on_version ?? (await wentOnBefore?.());
  if (before && covers(before)) return goesOn;

  const covered = approved && document.approved_by && covers(approved);
  if (covered && !not_counted) return goesOn;

  const presser = ctx.user!.id!;
  const present = await approversAmong(ctx, row.approvers);
  // Rule 345: who may approve their own document is kept with the approval, as the switch, the row and the position are now.
  const ownToo = Boolean(await decidedOnce(ctx, 'own_documents_too'));
  const kept = ownToo ? { ...version, own: present } : version;
  const byPressing = present.includes(presser) && (ownToo || !writers.has(presser));
  if (byPressing && !press.byAgent) {
    await refuseUnshown(ctx, press, document, of, shows);
    press.approvedByPressing = true;
    return { ...goesOn, approved_version: kept, approved_by: presser, approved_at: new Date().toISOString() };
  }

  const people = present.filter((id) => id !== presser && (ownToo || !writers.has(id)));
  const names = { document: document[of.number] };
  await lastCheck?.();
  if (!people.length) throw { code: 'NO_OTHER_APPROVER', ...(byPressing ? { reason: 'agent' } : {}), params: names };
  press.ask = { people, version: kept, as_read, read, also: { ...(await tell?.()), ...((not_counted || !approved) && gone) }, ...(covered && not_counted ? { not_counted: { person: document.approved_by, ...not_counted } } : {}) };
  throw { code: 'WAITS_FOR_APPROVAL', params: { ...names, people: '' } }; // nobody reads it: it ends the transaction
};

/** For the document as an asking button has taken it. */
export const refuseWaitingAtPress = async (ctx: Ctx, press: Press, { object, number }: Document, document: Row) => {
  if (document.approval === 'approved' && document.asked_at && !(new Date(document.approved_at ?? 0) >= new Date(document.asked_at))) {
    // The platform has the answer, and the flow writes what was approved a moment later. Whoever presses in between would ask a second time.
    const last = await lastRequest(ctx, object, document.id, { status: 'approved' });
    const answer = last && (await rowsOf(ctx, 'sys_approval_action').findOne({ where: { request_id: last.id, action: 'approve' } }));
    if (answer && Date.now() - new Date(answer.created_at as string).getTime() < 10_000) throw { code: 'DRAFT_JUST_CHANGED', params: { document: document[number] } };
  }
  if (document.approval !== 'pending') return refuseHeld(ctx, object, document, number);
  // The request opens a moment after the document says that it waits.
  press.nobodyAsked = Date.now() - new Date(document.asked_at).getTime() > 10_000 && !(await openRequest(ctx, object, document.id));
  await refuseWaiting(ctx, object, document, number);
};

/** What the last request about the document was answered, before one that never opened. */
const lastAnswer = async (ctx: Ctx, object: string, id: string) => {
  const last = await lastRequest(ctx, object, id);
  return last && ['approved', 'rejected', 'recalled'].includes(last.status) ? last.status : null;
};
/** Nobody is asked, so the document does not wait. ⛔ `asked_at` stays: a change of it starts the flow. */
const setBack = async (ctx: Ctx, object: string, id: string, asked_at: unknown) => {
  const approval = await lastAnswer(ctx, object, id);
  await rowsOf(ctx, object).update({ approval }, { multi: true, where: { id, approval: 'pending', asked_at } });
};

/** What the page says when somebody was asked: `outcomeMessages` of the asking buttons. */
export interface Waiting {
  outcome: 'asked' | 'asked_again_writer' | 'asked_again_no_approver' | 'asked_again_handed_on' | 'asked_who_cannot';
  people: string;
  person?: string;
  /** Who handed the request on. */
  by?: string;
}
const ask = async (ctx: Ctx, { object, number }: Document, id: string, { people, version, as_read, read, also, not_counted }: ToAsk): Promise<Waiting | undefined> => {
  const asked_at = new Date().toISOString();
  const asked_by = ctx.user!.id!;
  const waits = await ctx.api.transaction(async () => {
    const Document = rowsOf(ctx, object);
    if ((await Document.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } })) !== 1) return false;
    const document = (await Document.findOne({ where: { id } })) as Row;
    await refuseWaiting(ctx, object, document, number);
    if ((await read()) !== as_read) throw { code: 'DRAFT_JUST_CHANGED', params: { document: document[number] } };
    await Document.update({ id, approval: 'pending', asked_by, asked_at, asked_of: people, asked_version: { ...version, asked_by }, ...also });
    return true;
  }, { require: true });
  if (!waits) return undefined;
  const request = await openRequest(ctx, object, id);
  if (!request) {
    await setBack(ctx, object, id, asked_at);
    const document = (await rowsOf(ctx, object).findOne({ where: { id } })) as Row;
    const other = await openRequest(ctx, object, id, {});
    throw { code: 'APPROVAL_NOT_STARTED', ...(other && { reason: 'other' }), params: { document: document[number], people: other ? await askedNames(ctx, other) : '' } };
  }
  const now = askedNow(request);
  const names = await namesOf(ctx, now);
  if (not_counted)
    return {
      outcome: ({ by_writer: 'asked_again_writer', by_no_approver: 'asked_again_no_approver', handed_on: 'asked_again_handed_on' } as const)[not_counted.why], people: names, person: await namesOf(ctx, [not_counted.person]),
      ...(not_counted.why === 'handed_on' && { by: await namesOf(ctx, [not_counted.by]) }),
    };
  const cannot = now.filter((one) => !people.includes(one));
  for (const one of cannot) if (!(await mayDecide(ctx, one))) return { outcome: 'asked_who_cannot', people: names, person: await namesOf(ctx, [one]) };
  return { outcome: 'asked', people: names };
};

/** The hook in src/hooks/document-approval.hook.ts has seen that an AI agent presses. */
const isByAgent = (thrown: unknown) => {
  const { code, message } = (thrown ?? {}) as { code?: string; message?: string };
  return `${code} ${message}`.includes('APPROVED_BY_AN_AGENT');
};

/** Presses an asking button: `press` is its transaction, and answers what the button answers. Where somebody has to be asked, this asks and answers who that is. */
export const withApproval = async <T>(ctx: Ctx, of: Document, id: string, shown: Shown, press: (press: Press) => Promise<T>): Promise<T | Waiting> => {
  const found: Press = { shown };
  for (let tries = 1; ; tries++) {
    found.ask = undefined;
    found.nobodyAsked = false;
    found.approvedByPressing = false;
    found.keep = undefined;
    try {
      return await press(found);
    } catch (thrown) {
      if (found.ask) {
        const waiting = await ask(ctx, of, id, found.ask);
        if (waiting) return waiting;
      } else if (found.nobodyAsked) {
        const document = await rowsOf(ctx, of.object).findOne({ where: { id } });
        if (document) await setBack(ctx, of.object, id, document.asked_at);
      } else if (!found.byAgent && isByAgent(thrown)) found.byAgent = true;
      else {
        await (found as Press).keep?.();
        throw thrown;
      }
      // Somebody was faster, or the document no longer waits: the button looks once more.
      if (tries === 3) throw { code: 'DRAFT_JUST_CHANGED', params: { document: ((await rowsOf(ctx, of.object).findOne({ where: { id } })) ?? {})[of.number] } };
    }
  }
};
