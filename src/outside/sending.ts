import { ADDRESS_LINES } from '../posting/addresses.js';
import { QUANTITIES } from '../posting/quantities.js';
import type { RefusalCode } from '../posting/refusals.js';

/**
 * Rules 274 and 275 of docs/stages/05/design.md: what goes to a supplier and comes back as it went. What a text refuses with goes on the list beside it, which its
 * caller declares.
 */

/**
 * `goesTo(operation, kind)`: the supplier's name, the address the goods go to and the purchase orders, which an issue keeps as texts. They are those of today, for
 * the shipping note: who posts and prints it need not read suppliers or purchase orders. Nothing goes anywhere with a return, so it has no address.
 */
export const GOES_TO = `${ADDRESS_LINES}
const goesTo = async (operation, kind) => {
  const supplier = operation.supplier && (await ctx.api.object('erp_supplier').findOne({ where: { id: operation.supplier } }));
  const [delivery, billing] = [supplier?.delivery_address, supplier?.billing_address].map(addressLines);
  const lines = await ctx.api.object('erp_purchase_order_line').find({ where: { work_order_operation: operation.id, open_quantity: { $gt: 0 } }, fields: ['id', 'purchase_order'], limit: 1000 });
  const ids = [...new Set(lines.map(({ purchase_order }) => purchase_order))];
  const orders = ids.length ? await ctx.api.object('erp_purchase_order').find({ where: { id: { $in: ids }, status: 'confirmed' }, fields: ['id', 'order_number'], limit: 1000 }) : [];
  const numbers = orders.map(({ order_number }) => order_number).sort();
  return {
    supplier_name: supplier ? supplier.name : null,
    supplier_address: (kind === 'issue' && (delivery.length ? delivery : billing).join('\\n')) || null,
    purchase_orders: numbers.length ? numbers.slice(0, 10).join(', ') + (numbers.length > 10 ? ', …' : '') : null,
  };
};
`;

/**
 * `refusePieces(issue, order, operation, isFirst)`: what is wrong with the operation and the pieces of an issue or a return, whatever has been sent. \`operation`
 * is undefined when the document names one that the order does not have, and `isFirst` says whether it is the first reported one.
 */
const PIECES = `
const refusePieces = async ({ work_order_operation, pieces_quantity }, { order_number: order, product }, operation, isFirst) => {
  const pieces = whole(pieces_quantity || 0);
  if (!work_order_operation) {
    if (pieces) throw { code: 'PIECES_NOT_POSSIBLE' };
    return;
  }
  const titled = ({ operation_number, name }) => operation_number + ' ' + name;
  if (!operation) {
    const other = await ctx.api.object('erp_work_order_operation').findOne({ where: { id: work_order_operation } });
    const theirs = await ctx.api.object('erp_work_order').findOne({ where: { id: other.work_order } });
    throw { code: 'PIECES_NOT_POSSIBLE', reason: 'other_order', params: { operation: titled(other), order, other_order: theirs.order_number } };
  }
  if (!operation.service) throw { code: 'PIECES_NOT_POSSIBLE', reason: 'in_the_house', params: { operation: titled(operation), order } };
  if (!pieces) return;
  if (isFirst) throw { code: 'PIECES_NOT_POSSIBLE', reason: 'first', params: { operation: titled(operation), order } };
  const { code: item, decimals } = await ctx.api.object('erp_item').findOne({ where: { id: product } });
  if (pieces % 10 ** (5 - Number(decimals)) !== 0)
    throw { code: 'PIECES_NOT_POSSIBLE', reason: Number(decimals) === 0 ? 'whole' : 'decimals', params: { item, quantity: String(fromWhole(pieces)), decimals: String(decimals) } };
};
`;

/** Of the hook of an issue or a return. */
export const SENT_ISSUE_REFUSALS = ['PIECES_NOT_POSSIBLE'] satisfies RefusalCode[];
/**
 * Behind `issueAsSaved`, for a person, with the `order` it is for. How many pieces there are to send, posting looks at. A document that names no warehouse has only
 * pieces, and gets that of the order.
 */
export const outsideOnIssue = `${QUANTITIES}${GOES_TO}${PIECES}
      const issue = { ...before, ...ctx.input };
      const reported = issue.work_order_operation
        ? await ctx.api.object('erp_work_order_operation').find({ where: { work_order }, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 500 }) : [];
      const operation = reported.find((one) => one.id === issue.work_order_operation);
      await refusePieces(issue, order, operation, reported.find((one) => one.reported) === operation);
      if (operation) Object.assign(ctx.input, await goesTo(operation, issue.kind));
      else if (before?.supplier_name || before?.supplier_address || before?.purchase_orders) Object.assign(ctx.input, { supplier_name: null, supplier_address: null, purchase_orders: null });
`;

/**
 * For the hooks of a line of a bill and of a material, with `id` as their bill or order: `takenByHand(object, operation)`, whether a material of this operation is *by
 * hand* when nobody says how. One without an operation belongs to the first that is reported.
 */
export const TAKEN_BY_HAND = `
const takenByHand = async (object, operation) => {
  const where = operation ? { id: operation } : { [object === 'erp_work_order_operation' ? 'work_order' : 'bill']: id, reported: true };
  const [found] = await ctx.api.object(object).find({ where, orderBy: [{ field: 'operation_number', order: 'asc' }], limit: 1 });
  return Boolean(found && found.service);
};
`;

/**
 * Rule 274, in the hook of an operation, behind what makes it an outside one, with `line` as a person saves it and `before` as it was: when a service is named where
 * there was none, or an operation is added with one, its materials that are taken *when reported* are set to *by hand*. On an order not those that rule 107 keeps; and
 * what they still need and owe follows, once it was released.
 */
export const serviceNamed = (materials: 'erp_bill_of_materials_line' | 'erp_work_order_material') => {
  const onOrder = materials === 'erp_work_order_material';
  const parent = onOrder ? 'work_order' : 'bill';
  return `
      if (ctx.event !== 'beforeDelete' && byPerson && line.service && !before?.service) {
        const others = await ctx.api.object('${onOrder ? 'erp_work_order_operation' : 'erp_bill_of_materials_operation'}').find({ where: { ${parent}: id }, limit: 500 });
        const own = { good_quantity: 0, scrapped_quantity: 0, ...line };
        const all = [...others.filter((one) => one.id !== before?.id), own];
        const isFirst = !all.some((one) => one !== own && one.reported && Number(one.operation_number) < Number(own.operation_number));
        const Material = ctx.api.object('${materials}');
        const taken = (await Material.find({ where: { ${parent}: id, how_taken: 'when_reported' }, limit: 500 })).filter(({ operation }) => (operation ? operation === before?.id : isFirst));
        ${onOrder ? `for (const material of taken) {
          if (order.first_released_at && (await isNamed(material.id, id))) continue;
          const change = { how_taken: 'by_hand' };
          if (order.first_released_at) {
            const { decimals } = await ctx.api.object('erp_item').findOne({ where: { id: material.item } });
            const [numbers] = numbersOf({ order, operations: all, materials: [{ ...material, ...change }], decimals: new Map([[material.item, decimals]]) }).materials;
            Object.assign(change, numbers);
          }
          await Material.update({ ...change, id: material.id });
        }` : 'for (const material of taken) await Material.update({ id: material.id, how_taken: \'by_hand\' });'}
      }
`;
};

/**
 * For Issue on a work order: `issuedHere(material, operations)`, whether it hands out this material, or Send does, and `goesWithSend(materials, operations, items)`,
 * the others that are still needed, as texts like 'HANGER (20 Coat)'. Issue names them in its answer and in its refusal (rule 112).
 */
export const ISSUED_HERE = `
const sentWith = (material, operations) => [usedAt(material, reportedOf(operations))].find((operation) => operation && operation.service);
const issuedHere = (material, operations) => !sentWith(material, operations);
const goesWithSend = (materials, operations, items) => [...new Set(materials
  .filter((material) => material.how_taken === 'by_hand' && whole(material.still_needed_quantity) > 0 && sentWith(material, operations))
  .map((material) => items.get(material.item).code + ' (' + titleOf(sentWith(material, operations)) + ')'))];
`;

/**
 * Behind the posting routine, `WORK_ORDERS` and `ORDER_NUMBERS`: `sentChanges(now)`, what *sent* and *at the supplier since* of the operations of an order that is held become, for
 * `writeNumbers`. Called while a document's status is new and *processed* is on the operations. ⛔ It puts them on the operations of `now` too, because `numbersOf` works
 * out after it what follows from them.
 *
 * *Sent* is what issues in force took along, less what returns in force brought back, plus what must have gone without an issue: the most by which, document after
 * document as they were posted, more was processed than that.
 */
export const SENT_NUMBERS = `
/** The documents in force that sent pieces for an operation, brought them back or reported them. One that is being posted has no moment yet, and is the last. */
const piecesOf = async (operation) => {
  const all = async (object, where) => {
    const found = [];
    for (let page; !page || page.length === 1000; found.push(...page))
      page = await ctx.api.object(object).find({ where: page ? { ...where, id: { $gt: page[page.length - 1].id } } : where, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
    return found;
  };
  const moment = ({ posted_at }) => (posted_at ? new Date(posted_at).getTime() : Infinity);
  const issues = (await all('erp_material_issue', { work_order_operation: operation.id, status: 'posted' })).map((issue) => (
    { id: issue.id, kind: issue.kind, at: moment(issue), pieces: whole(issue.pieces_quantity || 0), date: dayOnly(issue.issue_date), number: issue.issue_number }));
  const reports = (await all('erp_production_report', { operation: operation.id, status: 'posted' })).map((report) => ({ id: report.id, kind: 'report', at: moment(report), pieces: processedAt(report) }));
  // A report that was not a draft before is written after the numbers.
  const unwritten = processedAt(operation) - reports.reduce((sum, { pieces }) => sum + pieces, 0);
  return [...issues, ...reports, ...(unwritten > 0 ? [{ kind: 'report', at: Infinity, pieces: unwritten }] : [])];
};
/** From these documents: how much was sent, how much of it is at the supplier, and since when. */
const sentOf = (documents) => {
  let [out, processed, without] = [0, 0, 0];
  for (const { kind, pieces } of [...documents].sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1))) {
    if (kind === 'report') processed += pieces;
    else out += kind === 'issue' ? pieces : -pieces;
    without = Math.max(without, processed - out);
  }
  const sent = out + without;
  // What came back or was processed is taken off the earliest issue first, so what is there is of the latest ones.
  let since = null;
  let left = sent - processed;
  const latest = documents.filter(({ kind }) => kind === 'issue').sort((a, b) => (a.date === b.date ? (a.number < b.number ? 1 : -1) : a.date < b.date ? 1 : -1));
  for (const { pieces, date } of latest) {
    if (left <= 0) break;
    if (pieces) since = date;
    left -= pieces;
  }
  return { sent, there: sent - processed, since };
};
const sentChanges = async ({ operations }) => {
  const changes = [];
  for (const operation of operations) {
    if (!operation.service && !whole(operation.sent_quantity || 0)) continue;
    // Work that is done in the house by now has no pieces out.
    const { sent, since } = operation.service ? sentOf(await piecesOf(operation)) : { sent: 0, since: null };
    if (whole(operation.sent_quantity || 0) === sent && (operation.at_supplier_since ? dayOnly(operation.at_supplier_since) : null) === since) continue;
    const now = { sent_quantity: fromWhole(sent), at_supplier_since: since };
    Object.assign(operation, now);
    changes.push({ id: operation.id, ...now });
  }
  return changes;
};
`;

/** Of Post and Reverse of issues and returns, and of those of production reports. */
export const SENT_REFUSALS = ['PIECES_NOT_POSSIBLE', 'MORE_SENT_THAN_GIVEN', 'MORE_THAN_AT_SUPPLIER'] satisfies RefusalCode[];
/**
 * `SENT_NUMBERS`, behind what gives `titleOf` too. The work order is held, and `now` has it with its operations.
 *
 * - `piecesToMove(issue, now)`: what Post of an issue or a return asks of its pieces. Answers them as a whole number: with some, a document may have no lines.
 * - `refusePiecesBack(issue, now)`: what Reverse of one asks.
 * - `refuseSentBefore(report, now)`: Reverse of the report of an operation, for the pieces that were sent for the next one. The counts are already without it.
 * - `textsOfIssue(issue, now)`: what the issue keeps of the supplier, as it is now.
 */
export const SENT = `${SENT_NUMBERS}${GOES_TO}${PIECES}
/** What the pieces of an issue or a return are held against: the other documents, and what the operation before has passed on. */
const outsideOf = async (issue, { order, operations }) => {
  const reported = reportedOf(operations);
  const operation = operations.find((one) => one.id === issue.work_order_operation);
  const { decimals } = (await byId('erp_item', [order.product], ['decimals'])).get(order.product);
  const inWords = (count) => inDecimals(count, Number(decimals));
  const before = reported[reported.indexOf(operation) - 1];
  const pieces = whole(issue.pieces_quantity);
  const documents = (await piecesOf(operation)).filter(({ id }) => id !== issue.id);
  const params = { document: issue.issue_number, operation: titleOf(operation), pieces: inWords(pieces) };
  const refuseSent = (sent, reason) => {
    throw { code: 'MORE_SENT_THAN_GIVEN', ...(reason ? { reason } : {}), params: { ...params, before: titleOf(before), given: inWords(whole(before.good_quantity)), sent: inWords(sent) } };
  };
  const refuseThere = (there, reason) => {
    throw { code: 'MORE_THAN_AT_SUPPLIER', ...(reason ? { reason } : {}), params: { ...params, supplier: operation.supplier_name || '-', there: inWords(there) } };
  };
  return { pieces, documents, given: whole(before?.good_quantity || 0), refuseSent, refuseThere };
};
const refuseImpossible = (issue, { order, operations }) => {
  const operation = operations.find((one) => one.id === issue.work_order_operation);
  return refusePieces(issue, order, operation, reportedOf(operations)[0] === operation);
};
const piecesToMove = async (issue, now) => {
  await refuseImpossible(issue, now);
  if (!whole(issue.pieces_quantity || 0)) return 0;
  const { pieces, documents, given, refuseSent, refuseThere } = await outsideOf(issue, now);
  const { sent, there } = sentOf(documents);
  if (issue.kind === 'issue' ? sent + pieces > given : pieces > there) {
    if (issue.kind === 'issue') refuseSent(sent);
    refuseThere(there);
  }
  return pieces;
};
const refusePiecesBack = async (issue, now) => {
  if (!whole(issue.pieces_quantity || 0)) return;
  if (issue.kind === 'return') await refuseImpossible(issue, now); // the pieces go out again
  const { pieces, documents, given, refuseSent, refuseThere } = await outsideOf(issue, now);
  if (issue.kind === 'issue') {
    const { there } = sentOf([...documents, { kind: 'issue', at: new Date(issue.posted_at).getTime(), pieces, date: dayOnly(issue.issue_date), number: issue.issue_number }]);
    if (pieces > there) refuseThere(there, 'reversing');
  } else {
    const { sent } = sentOf(documents);
    if (sent > given) refuseSent(sent, 'return');
  }
};
const refuseSentBefore = async ({ report_number, operation }, { order, operations }) => {
  const reported = reportedOf(operations);
  const at = reported.findIndex(({ id }) => id === operation);
  const [before, next] = at < 0 ? [] : [reported[at], reported[at + 1]];
  if (!next || !next.service || whole(next.sent_quantity || 0) <= whole(before.good_quantity)) return;
  const { decimals } = (await byId('erp_item', [order.product], ['decimals'])).get(order.product);
  const [given, sent] = [before.good_quantity, next.sent_quantity].map((count) => inDecimals(whole(count), Number(decimals)));
  throw { code: 'MORE_SENT_THAN_GIVEN', reason: 'report', params: { document: report_number, operation: titleOf(next), before: titleOf(before), given, sent } };
};
const textsOfIssue = async ({ work_order_operation, kind }, { operations }) => {
  const operation = work_order_operation && operations.find(({ id }) => id === work_order_operation);
  return operation ? goesTo(operation, kind) : {};
};
`;

/** For Release: more was sent than the operation before has passed on, as the operations are now. Findings as `outsideFindings` gives them. */
export const SENT_FINDINGS = `
const sentFindings = (operations, product) => reportedOf(operations).flatMap((operation, at, reported) => {
  const before = reported[at - 1];
  const sent = whole(operation.sent_quantity || 0);
  // Where nothing is at the supplier, rule 115 says what is wrong.
  if (!operation.service || !before || sent <= processedAt(operation) || sent <= whole(before.good_quantity)) return [];
  const inWords = (count) => inDecimals(count, Number(product.decimals));
  return [{ reason: 'more_sent_than_given', params: { operation: titleOf(operation), before: titleOf(before), sent: inWords(sent), given: inWords(whole(before.good_quantity)) } }];
});
`;
