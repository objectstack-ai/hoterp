import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx, LineHook } from '../context.js';
import { dayText } from '../days.js';
import type { LineOfDraft } from '../drafts.js';
import { addressLines } from '../orders/addresses.js';
import { isNamed } from '../production/material-named.js';
import { numbersOf, passedOn, processedAt, reportedOf, usedAt, type OrderChanges } from '../production/order-numbers.js';
import { materialsOf, titleOf, type Item, type Material, type Operation, type WorkOrder } from '../production/work-orders.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { allOf, byId, compare } from '../records.js';
import type { Finding } from '../refusals.js';

/**
 * Rules 274 and 275 of docs/stages/05/design.md: what goes to a supplier and comes back as it went. What a function refuses with goes on the list for it in
 * src/outside/sending.ts, which its callers declare. *Send* itself is src/logic/outside/send-to-supplier.ts.
 */

type Issue = AppRecord<'erp_material_issue'>;
type Order = Pick<WorkOrder, 'order_number' | 'product'>;

/**
 * The supplier's name, the address the goods go to and the purchase orders, which an issue keeps as texts. They are those of today, for the shipping note: who posts and
 * prints it need not read suppliers or purchase orders. Nothing goes anywhere with a return, so it has no address.
 */
export const goesTo = async (ctx: Ctx, operation: { id: string; supplier?: string | null }, kind: Issue['kind']) => {
  const supplier = operation.supplier && (await ctx.api.object('erp_supplier').findOne({ where: { id: operation.supplier } }));
  const [delivery, billing] = supplier ? [addressLines(supplier.delivery_address), addressLines(supplier.billing_address)] : [[], []];
  // ⛔ Not with allOf: that makes the hook of an issue larger than the 8 KB that the platform advises, and one operation is on order on few lines.
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: operation.id, open_quantity: { $gt: 0 } }, fields: ['purchase_order'], limit: 500 });
  const orders = await byId(ctx, 'erp_purchase_order', lines.map(({ purchase_order }) => purchase_order), ['order_number', 'status']);
  const numbers = [...orders.values()].filter(({ status }) => status === 'confirmed').map(({ order_number }) => order_number!).sort();
  return {
    supplier_name: supplier ? supplier.name : null,
    supplier_address: (kind === 'issue' && (delivery.length ? delivery : billing).join('\n')) || null,
    purchase_orders: numbers.length ? numbers.slice(0, 10).join(', ') + (numbers.length > 10 ? ', …' : '') : null,
  };
};

/**
 * What is wrong with the operation and the pieces of an issue or a return, whatever has been sent. `operation` is undefined when the document names one that the order does not
 * have, and `isFirst` says whether it is the first reported one.
 */
const refusePieces = async (
  ctx: Ctx, { work_order_operation, pieces_quantity }: Pick<Issue, 'work_order_operation' | 'pieces_quantity'>, { order_number: order, product }: Order,
  operation: Pick<Operation, 'operation_number' | 'name' | 'service'> | undefined, isFirst: boolean,
): Promise<void> => {
  const pieces = whole(pieces_quantity || 0);
  if (!work_order_operation) {
    if (pieces) throw { code: 'PIECES_NOT_POSSIBLE' };
    return;
  }
  if (!operation) {
    const other = await ctx.api.object('erp_work_order_operation').findOne({ where: { id: work_order_operation } });
    if (!other) return; // the platform refuses one that does not exist
    const theirs = (await ctx.api.object('erp_work_order').findOne({ where: { id: other.work_order } }))!;
    throw { code: 'PIECES_NOT_POSSIBLE', reason: 'other_order', params: { operation: titleOf(other as Operation), order, other_order: theirs.order_number } };
  }
  const params = { operation: titleOf(operation), order };
  if (!operation.service) throw { code: 'PIECES_NOT_POSSIBLE', reason: 'in_the_house', params };
  if (!pieces) return;
  if (isFirst) throw { code: 'PIECES_NOT_POSSIBLE', reason: 'first', params };
  const item = (await ctx.api.object('erp_item').findOne({ where: { id: product } }))!;
  const decimals = Number(item.decimals);
  if (pieces % 10 ** (5 - decimals) !== 0)
    throw { code: 'PIECES_NOT_POSSIBLE', reason: decimals === 0 ? 'whole' : 'decimals', params: { item: item.code, quantity: String(fromWhole(pieces)), decimals: String(decimals) } };
};

/**
 * For the hook of an issue or a return that a person saves, with the `order` it is for: the operation has to be one of that order and an outside one, and the first has no pieces.
 * How many pieces there are to send, posting looks at.
 */
export const outsideOnIssue = async (ctx: LineHook, before: any, order: AppRecord<'erp_work_order'>) => {
  const issue: Issue = { ...before, ...ctx.input };
  const operations = issue.work_order_operation
    ? (await ctx.api.object('erp_work_order_operation').find({ where: { work_order: order.id }, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 500 })) as Operation[] : [];
  const operation = operations.find(({ id }) => id === issue.work_order_operation);
  await refusePieces(ctx, issue, order as WorkOrder, operation, Boolean(operation) && reportedOf(operations)[0] === operation);
  if (operation) Object.assign(ctx.input, await goesTo(ctx, operation, issue.kind));
  else if (before?.supplier_name || before?.supplier_address || before?.purchase_orders) Object.assign(ctx.input, { supplier_name: null, supplier_address: null, purchase_orders: null });
};

/**
 * For the hooks of a line of a bill and of a material: whether a material of this operation is *by hand* when nobody says how. One without an operation belongs to the first that is
 * reported of its bill or order `parent`.
 */
export const takenByHand = async (
  ctx: Ctx, object: 'erp_bill_of_materials_operation' | 'erp_work_order_operation', operation: string | null | undefined, parent: string | undefined,
): Promise<boolean> => {
  const orderBy = [{ field: 'operation_number', order: 'asc' }] as const;
  const [found] = object === 'erp_work_order_operation'
    ? await ctx.api.object(object).find({ where: operation ? { id: operation } : { work_order: parent, reported: true }, orderBy: [...orderBy], limit: 1 })
    : await ctx.api.object(object).find({ where: operation ? { id: operation } : { bill: parent, reported: true }, orderBy: [...orderBy], limit: 1 });
  return Boolean(found?.service);
};

/**
 * Rule 274, in the hook of an operation, behind what makes it an outside one, with `line` as a person saves it and `before` as it was: when a service is named where there was none, or
 * an operation is added with one, its materials that are taken *when reported* are set to *by hand*. For a bill.
 */
export const serviceNamedOnBill = async (ctx: LineHook, taken: LineOfDraft): Promise<void> => {
  if (!namesService(ctx, taken)) return;
  const isOwn = ofOperation(taken, await ctx.api.object('erp_bill_of_materials_operation').find({ where: { bill: taken.id }, limit: 500 }));
  const Line = ctx.api.object('erp_bill_of_materials_line');
  const materials = await Line.find({ where: { bill: taken.id, how_taken: 'when_reported' }, limit: 500 });
  for (const { id } of materials.filter(isOwn)) await Line.update({ id, how_taken: 'by_hand' });
};
/** The same for a work order. Not those materials that rule 107 keeps; and what they still need and owe follows, once the order was released. */
export const serviceNamedOnOrder = async (ctx: LineHook, taken: LineOfDraft): Promise<void> => {
  if (!namesService(ctx, taken)) return;
  const work_order = taken.id;
  const others = (await ctx.api.object('erp_work_order_operation').find({ where: { work_order }, limit: 500 })) as Operation[];
  const operations: Operation[] = [...others.filter(({ id }) => id !== taken.before?.id), { good_quantity: 0, scrapped_quantity: 0, ...taken.line, reported: true }];
  const order = (await ctx.api.object('erp_work_order').findOne({ where: { id: work_order } })) as WorkOrder;
  const Material = ctx.api.object('erp_work_order_material');
  const materials = (await Material.find({ where: { work_order, how_taken: 'when_reported' }, limit: 500 })) as Material[];
  for (const material of materials.filter(ofOperation(taken, others))) {
    if (order.first_released_at && (await isNamed(ctx, material.id, work_order))) continue;
    const item = order.first_released_at && (await ctx.api.object('erp_item').findOne({ where: { id: material.item } }));
    const now = { ...material, how_taken: 'by_hand' as const };
    const [numbers] = item ? numbersOf({ order, operations, materials: [now], decimals: new Map([[item.id, Number(item.decimals)]]) }).materials : [];
    await Material.update({ ...numbers, how_taken: 'by_hand', id: material.id });
  }
};
const namesService = (ctx: LineHook, { line, byPerson, before }: LineOfDraft) => ctx.event !== 'beforeDelete' && byPerson && line.service && !before?.service;
/** Whether a material belongs to the operation: it names it, or it names none and this is the first that is reported. */
const ofOperation = ({ line, before }: LineOfDraft, operations: { id: string; reported: boolean | null; operation_number: number | null }[]) => {
  const isFirst = !operations.some(({ id, reported, operation_number }) => id !== before?.id && reported && Number(operation_number) < Number(line.operation_number));
  return ({ operation }: { operation: string | null }) => (operation ? operation === before?.id : isFirst);
};

/** The outside operation that Send is pressed on for this material, or undefined for one that Issue hands out. */
const sentWith = (material: Material, operations: Operation[]) => {
  const operation = usedAt(material, reportedOf(operations));
  return operation?.service ? operation : undefined;
};
/** For Issue on a work order: whether it hands out this material, or Send does. */
export const issuedHere = (material: Material, operations: Operation[]): boolean => !sentWith(material, operations);
/** The others that are still needed, as texts like 'HANGER (20 Coat)'. Issue names them in its answer and in its refusal (rule 112). */
export const goesWithSend = (materials: Material[], operations: Operation[], items: Map<string, Item>): string[] => [...new Set(materials.flatMap((material) => {
  const operation = material.how_taken === 'by_hand' && whole(material.still_needed_quantity) > 0 && sentWith(material, operations);
  return operation ? [items.get(material.item)!.code + ' (' + titleOf(operation) + ')'] : [];
}))];

// For Post and Reverse of issues and returns, and for those of production reports. The work order is held, and `now` has it with its operations.
type Now = { order: WorkOrder; operations: Operation[] };

/** A document in force that sent pieces for an operation, brought them back or reported them. `at` is when it was posted; one that is being posted has no moment yet, and is the last. */
type Moved = { id?: string; at: number; pieces: number } & ({ kind: 'issue' | 'return'; date: string; number: string } | { kind: 'report' });

const movedBy = ({ id, kind, posted_at, pieces_quantity, issue_date, issue_number }: Issue): Moved =>
  ({ id, kind, at: posted_at ? new Date(posted_at).getTime() : Infinity, pieces: whole(pieces_quantity || 0), date: dayText(issue_date), number: issue_number! });
const documentsOf = async (ctx: Ctx, operation: Operation): Promise<Moved[]> => {
  const issues = (await allOf(ctx, 'erp_material_issue', { work_order_operation: operation.id, status: 'posted' })).map(movedBy);
  const reports = (await allOf(ctx, 'erp_production_report', { operation: operation.id, status: 'posted' })).map((report): Moved => (
    { id: report.id, kind: 'report', at: report.posted_at ? new Date(report.posted_at).getTime() : Infinity, pieces: processedAt(report as Pick<Operation, 'good_quantity' | 'scrapped_quantity'>) }));
  // A report that was not a draft before is written after the numbers.
  const unwritten = processedAt(operation) - reports.reduce((sum, { pieces }) => sum + pieces, 0);
  return [...issues, ...reports, ...(unwritten > 0 ? [{ kind: 'report' as const, at: Infinity, pieces: unwritten }] : [])];
};

/**
 * From these documents: how much was sent, how much of it is at the supplier, and since when.
 *
 * *Sent* is what issues in force took along, less what returns in force brought back, plus what must have gone without an issue: the most by which, document after document as
 * they were posted, more was processed than that.
 */
const sentOf = (documents: Moved[]) => {
  let [out, processed, without] = [0, 0, 0];
  for (const { kind, pieces } of [...documents].sort((a, b) => compare(a.at, b.at))) {
    if (kind === 'report') processed += pieces;
    else out += kind === 'issue' ? pieces : -pieces;
    without = Math.max(without, processed - out);
  }
  const sent = out + without;
  // What came back or was processed is taken off the earliest issue first, so what is there is of the latest ones.
  let since: string | null = null;
  let left = sent - processed;
  const latest = documents.flatMap((one) => (one.kind === 'issue' ? [one] : [])).sort((a, b) => compare(b.date, a.date) || compare(b.number, a.number));
  for (const { pieces, date } of latest) {
    if (left <= 0) break;
    if (pieces) since = date;
    left -= pieces;
  }
  return { sent, there: sent - processed, since };
};

/**
 * What *sent* and *at the supplier since* of the operations become, for `writeNumbers`. Called while the document's status is new and *processed* is on the operations. ⛔ It puts them on
 * the operations of `now` too, because `numbersOf` works out after it what follows from them.
 */
export const sentChanges = async (ctx: Ctx, { operations }: Now): Promise<OrderChanges['operations']> => {
  const changes: OrderChanges['operations'] = [];
  for (const operation of operations) {
    if (!operation.service && !whole(operation.sent_quantity || 0)) continue;
    // Work that is done in the house by now has no pieces out.
    const { sent, since } = operation.service ? sentOf(await documentsOf(ctx, operation)) : { sent: 0, since: null };
    if (whole(operation.sent_quantity || 0) === sent && (operation.at_supplier_since ? dayText(operation.at_supplier_since) : null) === since) continue;
    const now = { sent_quantity: fromWhole(sent), at_supplier_since: since };
    Object.assign(operation, now);
    changes.push({ id: operation.id, ...now });
  }
  return changes;
};

/** At most this many materials are named on an operation. */
const NAMED = 10;
/**
 * The same with the materials that are out, as a text like 'HANGER × 20, HOOK × 4': what was issued for each less what was brought back, as *Return* counts it (rule 113). For
 * whatever changes that or says which operation a material belongs to: issues, returns and Release.
 */
export const outChanges = async (ctx: Ctx, now: Now): Promise<OrderChanges['operations']> => {
  const changes = new Map((await sentChanges(ctx, now)).map((change) => [change.id, change]));
  const outside = now.operations.filter(({ service, materials_out }) => service || materials_out);
  if (!outside.length) return [...changes.values()];
  const reported = reportedOf(now.operations);
  const out = (await materialsOf(ctx, now.order.id)).flatMap((material) => {
    const quantity = whole(material.issued_quantity || 0) - whole(material.returned_quantity || 0);
    return quantity > 0 ? [{ item: material.item, operation: usedAt(material, reported)?.id, quantity }] : [];
  });
  const items = await byId(ctx, 'erp_item', out.map(({ item }) => item), ['code', 'decimals']);
  for (const operation of outside) {
    const quantities = new Map<string, number>();
    for (const { item, quantity } of operation.service ? out.filter((one) => one.operation === operation.id) : []) quantities.set(item, (quantities.get(item) ?? 0) + quantity);
    const names = [...quantities].map(([item, quantity]) => { const { code, decimals } = items.get(item)!; return code + ' × ' + inDecimals(quantity, Number(decimals)); });
    const materials_out = names.length ? names.slice(0, NAMED).join(', ') + (names.length > NAMED ? ', …' : '') : null;
    if ((operation.materials_out || null) === materials_out) continue;
    operation.materials_out = materials_out;
    changes.set(operation.id, { ...changes.get(operation.id), id: operation.id, materials_out });
  }
  return [...changes.values()];
};

/** What the pieces of an issue or a return are held against: the other documents, and what the operation before has passed on. */
const outsideOf = async (ctx: Ctx, issue: Issue, { order, operations }: Now) => {
  const reported = reportedOf(operations);
  const operation = operations.find((one) => one.id === issue.work_order_operation)!;
  const before = reported[reported.indexOf(operation) - 1];
  const inWords = await wordsOf(ctx, order);
  const pieces = whole(issue.pieces_quantity);
  const given = before ? passedOn(before) : 0;
  const params = { document: issue.issue_number, operation: titleOf(operation), pieces: inWords(pieces) };
  return {
    operation, pieces, given, documents: (await documentsOf(ctx, operation)).filter(({ id }) => id !== issue.id),
    refuseSent: (sent: number, reason?: string) => {
      throw { code: 'MORE_SENT_THAN_GIVEN', ...(reason ? { reason } : {}), params: { ...params, before: before ? titleOf(before) : '-', given: inWords(given), sent: inWords(sent) } };
    },
    refuseThere: (there: number, reason?: string) => {
      throw { code: 'MORE_THAN_AT_SUPPLIER', ...(reason ? { reason } : {}), params: { ...params, supplier_name: operation.supplier_name || '-', there: inWords(there) } };
    },
  };
};
/** Writes a whole number of pieces of the order as a text. */
const wordsOf = async (ctx: Ctx, { product }: WorkOrder) => {
  const { decimals } = (await byId(ctx, 'erp_item', [product], ['decimals'])).get(product)!;
  return (count: number) => inDecimals(count, Number(decimals));
};
const refuseImpossible = (ctx: Ctx, issue: Issue, { order, operations }: Now) => {
  const operation = operations.find((one) => one.id === issue.work_order_operation);
  return refusePieces(ctx, issue, order, operation, Boolean(operation) && reportedOf(operations)[0] === operation);
};

/** What Post of an issue or a return asks of its pieces. Answers them as a whole number: with some, a document may have no lines. */
export const piecesToMove = async (ctx: Ctx, issue: Issue, now: Now): Promise<number> => {
  await refuseImpossible(ctx, issue, now);
  if (!whole(issue.pieces_quantity || 0)) return 0;
  const { pieces, documents, given, refuseSent, refuseThere } = await outsideOf(ctx, issue, now);
  const { sent, there } = sentOf(documents);
  if (issue.kind === 'issue' && sent + pieces > given) refuseSent(sent);
  if (issue.kind === 'return' && pieces > there) refuseThere(there);
  return pieces;
};
/** What Reverse of one asks. */
export const refusePiecesBack = async (ctx: Ctx, issue: Issue, now: Now): Promise<void> => {
  if (!whole(issue.pieces_quantity || 0)) return;
  if (issue.kind === 'return') {
    // The pieces go out again.
    const operation = now.operations.find(({ id }) => id === issue.work_order_operation);
    if (operation && !operation.service) throw { code: 'PIECES_NOT_POSSIBLE', reason: 'return', params: { document: issue.issue_number, operation: titleOf(operation), order: now.order.order_number } };
    await refuseImpossible(ctx, issue, now);
  }
  const { operation, pieces, documents, given, refuseSent, refuseThere } = await outsideOf(ctx, issue, now);
  if (issue.kind === 'issue') {
    const { there } = sentOf([...documents, movedBy(issue)]);
    if (pieces > there) refuseThere(there, operation.service ? 'reversing' : 'in_house');
  } else {
    const { sent } = sentOf(documents);
    if (sent > given) refuseSent(sent, 'return');
  }
};
/**
 * Reverse of the report of an operation, for the pieces that were sent for the next one. The counts are already without it. What was sent is worked out anew: a receipt that is
 * reversed may have reported both, and the report of the next one is taken back by now.
 */
export const refuseSentBefore = async (ctx: Ctx, { report_number, operation }: AppRecord<'erp_production_report'>, { order, operations }: Now): Promise<void> => {
  const reported = reportedOf(operations);
  const at = reported.findIndex(({ id }) => id === operation);
  const [before, next] = at < 0 ? [] : [reported[at], reported[at + 1]];
  if (!before || !next?.service) return;
  const { sent } = sentOf(await documentsOf(ctx, next));
  if (sent <= passedOn(before)) return;
  const inWords = await wordsOf(ctx, order);
  const params = { document: report_number, operation: titleOf(next), before: titleOf(before), given: inWords(passedOn(before)), sent: inWords(sent) };
  throw { code: 'MORE_SENT_THAN_GIVEN', reason: 'report', params };
};
/** What an issue or a return that is being posted keeps of the supplier, as it is now. */
export const textsOfIssue = async (ctx: Ctx, { work_order_operation, kind }: Issue, { operations }: Now) => {
  const operation = work_order_operation && operations.find(({ id }) => id === work_order_operation);
  return operation ? goesTo(ctx, operation, kind) : {};
};

/** For Release: more was sent than the operation before has passed on, as the operations are now. Findings as `outsideFindings` gives them. */
export const sentFindings = (operations: Operation[], product: Pick<Item, 'decimals'>): Required<Finding>[] => reportedOf(operations).flatMap((operation, at, reported) => {
  const before = reported[at - 1];
  const sent = whole(operation.sent_quantity || 0);
  // Where nothing is at the supplier, rule 115 says what is wrong.
  if (!operation.service || !before || sent <= processedAt(operation) || sent <= passedOn(before)) return [];
  const inWords = (count: number) => inDecimals(count, Number(product.decimals));
  return [{ reason: 'more_sent_than_given', params: { operation: titleOf(operation), before: titleOf(before), sent: inWords(sent), given: inWords(passedOn(before)) } }];
});
