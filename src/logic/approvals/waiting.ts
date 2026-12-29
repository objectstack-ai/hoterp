import { isBackAlone, rowsOf, type Ctx, type LineHook, type Row } from '../context.js';
import { rowsById } from '../records.js';

/**
 * Rule 344 of docs/stages/07/design.md: while a document waits for an approval nobody changes it. The lock of the platform holds for people and comes only once the request is open, so the hooks that
 * guard a draft and every action that changes one of the four documents ask here, with the document as it is after they have taken it.
 */

/** The names of these people, in this order, for a sentence that a person reads. */
export const namesOf = async (ctx: Ctx, people: readonly (string | null | undefined)[]) => {
  const users = await rowsById(ctx, 'sys_user', people, ['name', 'email']);
  return [...users.values()].map(({ name, email }) => name || email).join(', ');
};
/** A field for several people as the database answers it. */
export const peopleOf = (value: unknown): string[] => (Array.isArray(value) ? value : value ? JSON.parse(String(value)) : []).map(String);

/** What the platform calls the requests of src/flows/document-approval.flow.ts. A company can have flows of its own that ask for an approval of the same documents. */
export const ours = (object: string) => ({ process_name: `flow:${object}_approval` });
/** The request of the platform that is open for this document. `pending_approvers` are the people who can answer it now: somebody can have handed it on, or have a substitute. */
export const openRequest = (ctx: Ctx, object: string, id: string, of: object = ours(object)): Promise<Row | null> =>
  rowsOf(ctx, 'sys_approval_request').findOne({ where: { object_name: object, record_id: id, status: 'pending', ...of } }) as Promise<Row | null>;
export const askedNow = (request: Row): string[] => (Array.isArray(request.pending_approvers) ? request.pending_approvers.map(String) : String(request.pending_approvers ?? '').split(',')).map((one) => one.trim()).filter(Boolean);

/** The same as names. A request of the company's own can name somebody by their e-mail address, or ask no person at all, such as a position. */
export const askedNames = async (ctx: Ctx, request: Row) => {
  const asked = askedNow(request);
  const users = await rowsOf(ctx, 'sys_user').find({ where: { $or: [{ id: { $in: asked } }, { email: { $in: asked } }] }, fields: ['id', 'name', 'email'], limit: asked.length });
  return asked.map((one) => { const user = users.find(({ id, email }) => id === one || email === one); return user?.name || user?.email || one; }).join(', ');
};

/** Refuses a document that waits, and names who is asked. */
export const refuseWaiting = async (ctx: Ctx, object: string, document: Row, number: string) => {
  if (document.approval !== 'pending') return;
  const request = await openRequest(ctx, object, document.id);
  throw { code: 'WAITS_FOR_APPROVAL', params: { document: document[number], people: await namesOf(ctx, request ? askedNow(request) : peopleOf(document.asked_of)) } };
};
/** Who is asked by an approval of the company's own that locks this document, or undefined. */
export const lockedFor = async (ctx: Ctx, object: string, id: string) => {
  const request = await openRequest(ctx, object, id, {});
  if (!request || request.process_name === ours(object).process_name) return undefined;
  const { node_config_json } = request;
  return (typeof node_config_json === 'string' ? JSON.parse(node_config_json) : node_config_json)?.lockRecord === false ? undefined : askedNames(ctx, request);
};
/**
 * The same for a button, which also refuses a document that a request of the company's own locks (rule 351). For what people save the platform does that itself, but a button writes as the system. ⛔ Not for
 * what posting another document writes on this one.
 */
export const refuseHeld = async (ctx: Ctx, object: string, document: Row, number: string) => {
  await refuseWaiting(ctx, object, document, number);
  const people = await lockedFor(ctx, object, document.id);
  if (people !== undefined) throw { code: 'WAITS_FOR_APPROVAL', params: { document: document[number], people } };
};

/** PostgreSQL answers a number as text. */
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '') || ((typeof a === 'number' || typeof b === 'number') && a != null && b != null && Number(a) === Number(b));
/** Whether a save writes another value than there is: a form that is saved as it was opened changes nothing. A line that comes back by itself from the recycle bin changes its document. */
const changes = ({ event, input, restored, ...ctx }: Partial<LineHook>, before?: Record<string, any>) =>
  event !== 'beforeUpdate' || (restored && isBackAlone(ctx as { dispatch?: { mode: string } })) || !before || Object.keys(input).some((field) => !/^(id|updated_..)$/.test(field) && !same(input[field], before[field]));

/**
 * Rule 345: who has changed a document since it last went on. Answers what to write for whoever makes this change, or undefined when they are among them already or created it. ⛔ Only once the document is
 * held: two people who change it at once would each write themselves alone.
 */
export const changedBy = (ctx: Pick<LineHook, 'user'> & Partial<LineHook>, document: Record<string, any>, before: Record<string, any> | undefined = document): { changed_by: string[] } | undefined => {
  const people = peopleOf(document.changed_by);
  const person = ctx.user!.id!;
  return person === document.created_by || people.includes(person) || !changes(ctx, before) ? undefined : { changed_by: [...people, person] };
};
/** The same for a change of a line, which was `before`. `found` is the document as it was read before it was held. */
export const noteChangedBy = async (ctx: LineHook, object: string, found: Row, before: Record<string, any> | undefined) => {
  if (!changedBy(ctx, found, before)) return;
  const Document = rowsOf(ctx, object);
  const values = changedBy(ctx, (await Document.findOne({ where: { id: found.id } }))!, before);
  if (values) await Document.update(values, { multi: true, where: { id: found.id } });
};
/** What the hooks that guard a draft (../drafts.ts) are given for the documents that can wait. */
export const CAN_WAIT = { refuse: refuseWaiting, changedBy, noteChangedBy };
