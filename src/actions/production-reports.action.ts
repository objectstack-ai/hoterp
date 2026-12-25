import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { ONLY_RECEIVED, ONLY_RECEIVED_REFUSALS } from '../outside/receiving.js';
import { SENT, SENT_REFUSALS } from '../outside/sending.js';
import { GOODS_FOR } from '../posting/goods-for.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { STARTING_OVER, TAKING_MADE_FOR } from '../production/made-for.js';
import { REPORT_TAKES } from '../production/report-takes.js';
import { MADE_PIECES } from '../production/reports-as-saved.js';
import { WORK_ORDER_REFUSALS, WORK_ORDERS } from '../production/work-orders.js';
import { PIECES_OF_REPORT } from '../quality/workshop/report.js';
import { END_OF_PIECES } from '../quality/workshop/reversal.js';

/**
 * What every button here begins with. The body has the system's rights, so it checks for the caller that they may see the record, which the platform read as the
 * caller for `ctx.record`, and what they may do.
 */
const BUTTONS = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const Report = ctx.api.object('erp_production_report');
const Operation = ctx.api.object('erp_work_order_operation');
const mayDo = (capability) => { if (!callerMay(capability)) throw { code: 'NOT_ALLOWED' }; };
const dayOnly = (date) => String(date).slice(0, 10);
const titleOf = ({ operation_number, name }) => operation_number + ' ' + name;
const inUnitOf = (item) => (count) => inDecimals(count, Number(item.decimals));
/** One draft of a person at one operation (rule 119). */
const startedKey = (operation) => operation + '|' + ctx.user.id;
`;

/** The operation of an order that is reported (rule 114). */
const REPORTED_ONE = `
const reportedOne = async (id, order, operations) => {
  const operation = operations.find((step) => step.id === id);
  if (operation && operation.reported) return operation;
  const other = operation || (await Operation.findOne({ where: { id } }));
  if (!other) throw { code: 'DOCUMENT_NOT_FOUND' };
  throw { code: 'OPERATION_NOT_REPORTED', ...(operation ? {} : { reason: 'other_order' }), params: { operation: titleOf(other), order: order.order_number } };
};
`;

/**
 * Rules 114 to 118: posts one report. `read` answers the report as it is now, `take` does step 1 of the *Order of writes* in the transaction and answers it again.
 * What the report makes for a line of a sales order or for another order's material is reserved for that (rule 126), so the orders of those are held too.
 * One without an `id` is made here, once the goods are held and the numbers written: from its number on nobody else can enter a report until the transaction ends, and a reversal takes its
 * number after the goods too, so that the two never wait for each other.
 */
const POST_REPORT = `
/** Minutes that are left empty are the time since Start, half a minute rounded up. */
const minutesOf = ({ minutes, started_at }) => {
  if (minutes != null && minutes !== '') return Number(minutes);
  if (!started_at) return 0;
  const since = Math.max(0, Math.floor((Date.now() - new Date(started_at).getTime()) / 60000 + 0.5));
  if (since > 720) throw { code: 'MINUTES_NOT_POSSIBLE', reason: 'too_long', params: { minutes: String(since) } };
  return since;
};

/** Checks all that needs no stock, and answers what is to be posted. */
const planOf = async (entered, { order, materials, operations }) => {
  const operation = await reportedOne(entered.operation, order, operations);
  await refuseOutside(operation, order);
  const reported = reportedOf(operations);
  const at = reported.indexOf(operation);
  const isLast = at === reported.length - 1;
  const items = await byId('erp_item', [order.product, ...materials.map(({ item }) => item)], ['code', 'decimals', 'batch_tracked', 'shelf_life_days']);
  const decimals = new Map([...items].map(([id, item]) => [id, Number(item.decimals)]));
  const product = items.get(order.product);
  const inWords = inUnitOf(product);

  const report = {
    ...entered, product: order.product, base_unit: order.base_unit, minutes: minutesOf(entered), report_date: dayOnly(entered.report_date || order.today),
    good_quantity: Number(entered.good_quantity || 0), scrapped_quantity: Number(entered.scrapped_quantity || 0), batch_number: String(entered.batch_number ?? '').trim() || null,
  };
  checkPieces(product, report.good_quantity, report.scrapped_quantity);
  const good = whole(report.good_quantity);
  const pieces = good + whole(report.scrapped_quantity);
  if (!(Number.isInteger(report.minutes) && report.minutes >= 0)) throw { code: 'MINUTES_NOT_POSSIBLE', params: { minutes: String(report.minutes) } };
  if (pieces === good) report.scrap_reason = null;
  else if (!report.scrap_reason) throw { code: 'SCRAP_REASON_MISSING' };
  if (report.batch_number && !isLast) throw { code: 'BATCH_NUMBER_NOT_USED', reason: 'not_last', params: { item: product.code, operation: titleOf(operation) } };
  if (report.batch_number && !product.batch_tracked) throw { code: 'BATCH_NUMBER_NOT_USED', params: { item: product.code } };

  // 115: not more than the operation was given, and not more good pieces than are wanted.
  if (at > 0 && pieces) {
    const before = reported[at - 1];
    const given = passedOn(before) - processedAt(operation);
    if (pieces > given) {
      const [waiting, held] = [whole(before.to_inspect_quantity || 0), whole(before.held_quantity || 0)];
      const params = { operation: titleOf(operation), before: titleOf(before), processed: inWords(pieces), given: inWords(given) };
      throw waiting + held ? { code: 'MORE_THAN_GIVEN', reason: 'not_passed_on', params: { ...params, waiting: inWords(waiting), held: inWords(held) } } : { code: 'MORE_THAN_GIVEN', params };
    }
  }
  if (good) {
    const step = BigInt(10 ** (5 - decimals.get(order.product)));
    const allowed = (BigInt(whole(order.to_make_quantity)) * BigInt(whole(100) + whole(order.may_exceed_percent || 0))) / BigInt(whole(100));
    const wanted = Number((allowed / step) * step) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity);
    if (good > wanted) throw { code: 'MORE_THAN_WANTED', params: { operation: titleOf(operation), order: order.order_number, good: inWords(good), most: inWords(Math.max(0, wanted)) } };
  }

  const now = { order, operation, operations, materials, report, decimals };
  const takes = whatReportTakes(now);
  // 114: nothing was made and nobody worked, but what is owed can still be taken.
  const isEmpty = !pieces && !report.minutes;
  if (isEmpty && !takes.length) throw { code: 'REPORT_IS_EMPTY' };
  // 202 and 211 of docs/stages/06-quality/design.md: pieces that are inspected come into stock when they pass.
  const inspected_by = good > 0 ? await planForPieces({ order, operation, isLast }) : null;
  const comesIn = isLast && good > 0 && !inspected_by;
  report.product_warehouse = comesIn ? order.product_warehouse : null;
  refuseInactive(await byId('erp_warehouse', [...takes.map(({ material }) => material.warehouse), report.product_warehouse], ['code', 'active']));
  refuseFuture(report.report_date, dayOnly(order.today));
  return { ...now, product, pieces, takes, isEmpty, comesIn, inspected_by, batch_number: isLast && good > 0 && product.batch_tracked ? report.batch_number || order.order_number : null };
};

/** 118: the batch that a report goes into. */
const findBatch = async ({ order, batch_number }) => (batch_number ? ctx.api.object('erp_batch').findOne({ where: { item: order.product, batch_number } }) : null);
/** The same, made when there is none. Before the transaction, because in it PostgreSQL would not go on once somebody else's batch was faster. */
const batchOf = async (plan) => {
  const { order, product, report, batch_number } = plan;
  const batch = await findBatch(plan);
  if (batch || !batch_number) return batch;
  try {
    return await ctx.api.object('erp_batch').insert({ item: order.product, batch_number, made_on: report.report_date, expires_on: expiryOf(product, report.report_date) });
  } catch (error) {
    // Somebody else's first report was faster, which is as good.
    const made = await findBatch(plan).catch(() => null);
    if (made) return made;
    throw error;
  }
};
const expiryOf = ({ shelf_life_days }, made_on) => (shelf_life_days ? new Date(Date.parse(made_on) + shelf_life_days * 86400000).toISOString().slice(0, 10) : null);
/**
 * 118: a batch of which nothing is in the ledger, or nothing that was not reversed, is dated as if it were new. Answers the expiry that this replaced. The batch is held,
 * because another order may report into it, from another warehouse.
 */
const dateBatch = async (batch, { order, product, report }) => {
  const Batch = ctx.api.object('erp_batch');
  const Ledger = ctx.api.object('erp_stock_ledger');
  const where = { item: order.product, batch: batch.id };
  const rows = await Ledger.count({ where });
  if (rows && rows !== 2 * (await Ledger.count({ where: { ...where, reverses: { $ne: null } } }))) return;
  const { made_on, expires_on } = await Batch.findOne({ where: { id: batch.id } });
  const [was, is] = [expires_on && dayOnly(expires_on), expiryOf(product, report.report_date) || (expires_on && dayOnly(expires_on)) || null];
  if (!made_on || dayOnly(made_on) !== report.report_date || is !== (was || null)) await Batch.update({ id: batch.id, made_on: report.report_date, expires_on: is });
  return was && was !== is ? { batch: batch.batch_number, was, made_on: report.report_date, expires_on: is } : undefined;
};

/** 116: what is missing of the materials, those of one item and warehouse together, and how many pieces the stock allows. */
const refuseMissing = async (plan, taken) => {
  const places = new Map();
  for (const { item, warehouse, asked, taken: some } of taken) {
    const place = places.get(placeOf({ item, warehouse })) || { item, warehouse, asked: 0, taken: 0 };
    places.set(placeOf(place), { ...place, asked: place.asked + whole(asked), taken: place.taken + whole(some) });
  }
  const missing = [...places.values()].filter((place) => place.taken < place.asked);
  if (!missing.length) return;
  const names = await namesOf(missing.slice(0, 5));
  const reasons = names.map(({ item, warehouse, decimals }, i) => (
    { reason: 'item', params: { item, warehouse, asked: inDecimals(missing[i].asked, decimals), there: inDecimals(missing[i].taken, decimals) } }
  ));
  if (missing.length > 5) reasons.push({ reason: 'more', params: { count: String(missing.length - 5) } });
  throw { code: 'MATERIALS_MISSING', reasons, params: { pieces: inUnitOf(plan.product)(whole(piecesFor(plan, taken))) } };
};

const postReport = async ({ read, take }) => {
  const madeRow = ({ order, report }, batch) => ({
    item: order.product, warehouse: report.product_warehouse, batch: batch && batch.id, quantity: report.good_quantity, unit: order.base_unit, date: report.report_date, reason: 'made',
    source: { object: 'erp_production_report', record: report.id, line: report.id, line_number: 0, document_number: report.report_number },
  });
  /** What comes in for whoever the order names, as \`meantFor\` takes it. */
  const goodsOf = ({ order: { sales_order_line, work_order_material, product, base_unit }, report, comesIn }, batch) =>
    (comesIn ? [{ source: { sales_order_line, work_order_material, item: product, base_unit }, batch, quantity: whole(report.good_quantity) }] : []);
  // Goods that come in may need a balance row and a batch, which are made before the transaction. A report that is refused gets none.
  const seen = await read();
  const seenOperations = await operationsOf(seen.work_order);
  if (Number(seen.good_quantity) > 0 && reportedOf(seenOperations).pop()?.id === seen.operation) {
    const order = await ctx.api.object('erp_work_order').findOne({ where: { id: seen.work_order } });
    refuseNotReleased(order);
    const plan = await planOf(seen, { order, materials: await materialsOf(order.id), operations: seenOperations });
    const batch = await batchOf(plan);
    await createMissingBalances(plan.comesIn ? [madeRow(plan, batch)] : [], locksOf(goodsOf(plan, batch), order.product_warehouse));
  }

  return untilHeld(async (again) => {
    // 1. The report itself, 2. its order, and the one it is made for.
    const entered = await take();
    const { goodsFor, ...held } = await takeWorkOrderAndMadeFor(entered.work_order, again);
    const plan = await planOf(entered, held);
    const { order, operation, operations, materials, report, decimals, takes, comesIn } = plan;
    const batch = await findBatch(plan);
    // Its draft or its order was changed in the same instant, so that it needs a batch only now.
    if (plan.batch_number && !batch) throw { code: 'DOCUMENT_BUSY', params: { document: plan.batch_number } };
    const today = dayOnly(order.today);
    const rows = [...rowsOfTaken(takes, { ...report, date: report.report_date }), ...(comesIn ? [madeRow(plan, batch)] : [])];
    const { id: _, report_number: __, ...fields } = report;
    Object.assign(fields, { batch: batch && batch.id, started_key: null });
    let replaced;
    // The batch before its balance rows, in the order that Block Batch has (docs/stages/06-quality/design.md, *Order of writes*). Held first, it can be dated last.
    if (batch) await ctx.api.object('erp_batch').update({ batch_number: batch.batch_number }, { multi: true, where: { id: batch.id } });
    // 3. The balances, 4. what reads the ledger, 5. the order and the ledger rows.
    const overtaken = await postRows({
      today, date: report.report_date, rows, locks: locksOf(goodsOf(plan, batch), order.product_warehouse),
      check: async (balances, taken) => {
        if (plan.pieces && !report.report_anyway) await refuseMissing(plan, taken);
        if (plan.isEmpty && !taken.some((some) => some.taken > 0)) throw { code: 'REPORT_IS_EMPTY' };
        if (batch) replaced = await dateBatch(batch, plan);
        const counts = {
          good_quantity: fromWhole(whole(operation.good_quantity) + whole(report.good_quantity)),
          scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) + whole(report.scrapped_quantity)),
          minutes_reported: Number(operation.minutes_reported || 0) + report.minutes,
          ...(plan.inspected_by ? { to_inspect_quantity: fromWhole(whole(operation.to_inspect_quantity || 0) + whole(report.good_quantity)) } : {}),
        };
        Object.assign(operation, counts);
        const changed = takes.flatMap(({ material }, i) => {
          if (!taken[i].taken) return [];
          const now = {
            taken_quantity: fromWhole(whole(material.taken_quantity) + whole(taken[i].taken)),
            ...(taken[i].used ? { reserved_quantity: fromWhole(whole(material.reserved_quantity) - whole(taken[i].used)) } : {}),
          };
          Object.assign(material, now);
          return [{ id: material.id, ...now }];
        });
        const sent = await sentChanges({ order, operations });
        await writeNumbers(order.id, { operations: [{ id: operation.id, ...counts }], materials: changed, order: { last_posted_on: today } }, { operations: sent }, numbersOf({ order, operations, materials, decimals }));
        // With the batch as it is dated now, because nothing is reserved of one that has expired.
        await writeReservations(toReserve(meantFor(goodsOf(plan, await findBatch(plan)), goodsFor, order.product_warehouse, today)));
        if (!report.id) {
          const { id, report_number } = await Report.insert({ ...fields, status: 'posted' });
          Object.assign(report, { id, report_number });
          for (const { source } of rows) Object.assign(source, { record: id, document_number: report_number, line: source.line || id });
        }
        // 129: what an hour costs now, for part 4C.
        const center = operation.work_center && (await ctx.api.object('erp_work_center').findOne({ where: { id: operation.work_center } }));
        await ctx.api.object('erp_production_report_cost').insert({ report: report.id, hourly_rate: center?.hourly_rate ?? 0 });
        if (plan.inspected_by) await inspectPieces({ ...plan, batch });
      },
      atPosting: (posted_at) => Report.update({ id: report.id, ...(entered.id ? fields : {}), posted_at }),
    });
    const recount = await countAgainAnswer(overtaken);
    return {
      id: report.id, report_number: report.report_number, ...recount,
      ...(replaced ? { ...replaced, outcome: recount.outcome ? 'count_again_and_expiry' : 'expiry' } : {}),
    };
  });
};
`;

/** The body of a button, behind the texts it uses, and what they and the button may refuse with. */
const button = (source: string, ...codes: RefusalCode[]) => ({
  refusals: refusals(...new Set<RefusalCode>([...POSTING_REFUSALS, ...WORK_ORDER_REFUSALS, 'NOT_ALLOWED', 'DOCUMENT_BUSY', ...codes])),
  body: postingBody(ORDERS + GOODS_FOR + WORK_ORDERS + ORDER_NUMBERS + STARTING_OVER + TAKING_MADE_FOR + BUTTONS + source),
});
const posting = (source: string, ...codes: RefusalCode[]) =>
  button(
    MADE_PIECES + REPORT_TAKES + REPORTED_ONE + ONLY_RECEIVED + SENT + PIECES_OF_REPORT + POST_REPORT + source,
    'ALREADY_POSTED', 'OPERATION_NOT_REPORTED', 'MADE_QUANTITY_NOT_POSSIBLE', 'MINUTES_NOT_POSSIBLE', 'SCRAP_REASON_MISSING', 'REPORT_IS_EMPTY',
    'BATCH_NUMBER_NOT_USED', 'MORE_THAN_GIVEN', 'MORE_THAN_WANTED', 'MATERIALS_MISSING', ...ONLY_RECEIVED_REFUSALS, ...SENT_REFUSALS, ...codes,
  );

/** Rule 119. It holds the order, so that Finish, which deletes what was started, sees it or comes first. */
const START = `
mayDo('erp_report_production');
const { id: operation, work_order } = ctx.record;
return ctx.api.transaction(async () => {
  const { order, operations } = await takeWorkOrder(work_order);
  await refuseOutside(await reportedOne(operation, order, operations), order);
  const started_key = startedKey(operation);
  const started = await Report.findOne({ where: { started_key, status: 'draft' } });
  if (started) return { outcome: 'started_before', report_number: started.report_number };
  const { id, report_number } = await Report.insert({
    work_order, operation, report_date: dayOnly(order.today), started_at: new Date().toISOString(), started_key, person: ctx.user.id, status: 'draft',
  });
  return { id, report_number };
}, { require: true });
`;

const REPORT = `
mayDo('erp_report_production');
const { id: operation, work_order } = ctx.record;
const entered = {
  work_order, operation, good_quantity: input.good_quantity, scrapped_quantity: input.scrapped_quantity, scrap_reason: input.scrap_reason || null, minutes: input.minutes,
  batch_number: input.batch_number, done_by: String(input.done_by ?? '').trim() || null, report_anyway: input.report_anyway === true, person: ctx.user.id,
};
/** The draft of Start, with what was entered now, or a new report. */
const read = async () => {
  const started = await Report.findOne({ where: { started_key: startedKey(operation), status: 'draft' } });
  return started ? { id: started.id, report_number: started.report_number, started_at: started.started_at, ...entered } : entered;
};
return postReport({
  read,
  take: async () => {
    const report = await read();
    if (!report.id || (await takeDocument('erp_production_report', report.id, 'draft', 'posted'))) return report;
    // It was posted or stopped in the same instant.
    if (await Report.findOne({ where: { id: report.id } })) throw { code: 'ALREADY_POSTED', params: { document: report.report_number } };
    return entered;
  },
});
`;

/** "Own" is what somebody entered. The fields of the document are taken as they are saved, the pieces and minutes as `planOf` reads them. */
const POST = `
mayDo('erp_report_production');
const id = ctx.recordId;
const read = async () => {
  const report = await Report.findOne({ where: { id } });
  if (!report) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (report.created_by !== ctx.user.id) mayDo('erp_manage_production_reports');
  const { report_number, work_order, operation, report_date, good_quantity, scrapped_quantity, scrap_reason, minutes, started_at, batch_number, report_anyway } = report;
  return { id, report_number, work_order, operation, report_date, good_quantity, scrapped_quantity, scrap_reason, minutes, started_at, batch_number, report_anyway };
};
if (ctx.record.status !== 'draft') throw { code: 'ALREADY_POSTED', params: { document: ctx.record.report_number } };
return postReport({
  read,
  take: async () => {
    const taken = await takeDocument('erp_production_report', id, 'draft', 'posted');
    const report = await read();
    if (!taken) throw { code: 'ALREADY_POSTED', params: { document: report.report_number } };
    return report;
  },
});
`;

/** Rule 119: whoever started it, or Production. */
const STOP = `
mayDo('erp_report_production');
const id = ctx.recordId;
return ctx.api.transaction(async () => {
  const taken = await takeDocument('erp_production_report', id, 'draft', 'draft');
  const report = await Report.findOne({ where: { id } });
  if (!report) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!taken) throw { code: 'ALREADY_POSTED', params: { document: report.report_number } };
  if (!report.started_at) throw { code: 'NOT_STARTED', params: { operation: titleOf(await Operation.findOne({ where: { id: report.operation } })) } };
  if (report.person !== ctx.user.id && !callerMay('erp_manage_production_reports')) {
    const person = report.person && (await ctx.api.object('sys_user').findOne({ where: { id: report.person } }));
    throw { code: 'STARTED_BY_ANOTHER', params: { person: person?.name || '-' } };
  }
  await Report.delete({ where: { id } });
  return {};
}, { require: true });
`;

/**
 * Rule 120: takes back what the report's ledger rows say, and not what its pieces need. The reversal keeps the material's line on each row, so that what the
 * ledger has for a material is what was taken for it. What the report made for somebody gives up its reservation, as far as the goods are needed (126).
 */
const REVERSE = `
mayDo('erp_manage_production_reports');
const id = ctx.recordId;
const Ledger = ctx.api.object('erp_stock_ledger');
const ofReport = { source_object: 'erp_production_report', source_record: id };
// Only the lock row of a product with batches may be missing.
const cameIn = await Ledger.find({ where: { ...ofReport, batch: { $ne: null }, quantity: { $gt: 0 } }, limit: 1 });
await createMissingBalances(cameIn.map((row) => ({ ...row, quantity: -row.quantity })));

return untilHeld(async (again) => {
  const taken = await takeDocument('erp_production_report', id, 'posted', 'reversed');
  const original = await Report.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const document = original.report_number;
  if (!taken) throw { code: original.status === 'reversal' ? 'IS_A_REVERSAL' : original.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  await refuseReportOfReceipt(original);
  const { order, operations, materials, goodsFor } = await takeWorkOrderAndMadeFor(original.work_order, again);

  const today = dayOnly(order.today);
  const document_date = dayOnly(original.report_date);
  const date = input.report_date ? dayOnly(input.report_date) : today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);

  const posted = await Ledger.find({ where: ofReport, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
  refuseInactive(await byId('erp_warehouse', posted.map(({ warehouse }) => warehouse), ['code', 'active']), 'reversing');
  const items = await byId('erp_item', [order.product, ...materials.map(({ item }) => item)], ['code', 'decimals']);

  // The first half of rule 115 and rule 113, for the order as it is without this report.
  const operation = operations.find((step) => step.id === original.operation);
  const reported = reportedOf(operations);
  // Good pieces that a decision scrapped since are among the scrapped ones of the operation.
  const ended = await endPiecesOf(original);
  const counts = {
    good_quantity: fromWhole(whole(operation.good_quantity) - whole(original.good_quantity) + ended.scrapped),
    scrapped_quantity: fromWhole(whole(operation.scrapped_quantity) - whole(original.scrapped_quantity) - ended.scrapped),
    minutes_reported: Number(operation.minutes_reported || 0) - Number(original.minutes || 0),
    ...(ended.to_inspect ? { to_inspect_quantity: fromWhole(whole(operation.to_inspect_quantity) - ended.to_inspect) } : {}),
    ...(ended.held ? { held_quantity: fromWhole(whole(operation.held_quantity) - ended.held) } : {}),
  };
  Object.assign(operation, counts);
  const next = reported[reported.indexOf(operation) + 1];
  if (next && processedAt(next) > passedOn(operation)) {
    const inWords = inUnitOf(items.get(order.product));
    const params = { document, operation: titleOf(next), before: titleOf(operation), processed: inWords(processedAt(next)), given: inWords(passedOn(operation)) };
    throw { code: 'MORE_THAN_GIVEN', reason: 'reversing', params };
  }
  await refuseSentBefore(original, { order, operations });
  const changed = [];
  for (const { source_line, quantity } of posted.filter((row) => row.quantity < 0)) {
    const material = materials.find((line) => line.id === source_line);
    const taken_quantity = fromWhole(whole(material.taken_quantity) + whole(quantity));
    if (whole(material.issued_quantity || 0) + whole(taken_quantity) < whole(material.returned_quantity || 0))
      throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing', params: { document, line: String(material.line_number), item: items.get(material.item).code, order: order.order_number } };
    material.taken_quantity = taken_quantity;
    changed.push({ id: material.id, taken_quantity });
  }

  const rows = posted.map((row) => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, quantity: -row.quantity, unit: row.unit, date, reason: row.reason, reverses: { id: row.id, posted_at: row.posted_at },
    source: { object: 'erp_production_report', line: row.source_line === id ? null : row.source_line, line_number: row.source_line_number },
  }));
  const made = posted.filter(({ quantity }) => quantity > 0);
  const batches = await byId('erp_batch', made.map(({ batch }) => batch), ['expires_on', 'blocked_since']);
  const source = { sales_order_line: order.sales_order_line, work_order_material: order.work_order_material, item: order.product, base_unit: order.base_unit };
  const meant = made.flatMap((row) => meantFor([{ source, batch: batches.get(row.batch) || null, quantity: whole(row.quantity) }], goodsFor, row.warehouse, today));
  const given = toRelease(meant);
  let reversal;
  const overtaken = await postRows({
    today, date, rows, releases: given,
    // The reversal is written last: from its number on nobody else can enter a report until this transaction ends.
    check: async () => {
      const decimals = new Map([...items].map(([item, { decimals }]) => [item, Number(decimals)]));
      const sent = await sentChanges({ order, operations });
      await writeNumbers(order.id, { operations: [{ id: operation.id, ...counts }], materials: changed, order: { last_posted_on: today } }, { operations: sent }, numbersOf({ order, operations, materials, decimals }));
      await writeReservations(afterRelease(meant, given));
      const { work_order, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line } = original;
      reversal = await Report.insert({
        status: 'reversal', reverses: id, report_date: date, person: ctx.user.id,
        work_order, operation: operation.id, good_quantity, scrapped_quantity, scrap_reason, minutes, done_by, batch_number, batch, report_anyway, note, product, base_unit, product_warehouse, receipt_line,
      });
      for (const { source } of rows) Object.assign(source, { record: reversal.id, line: source.line || reversal.id, document_number: reversal.report_number });
    },
    atPosting: (posted_at) => Report.update({ id: reversal.id, posted_at }),
  });
  return { id: reversal.id, report_number: reversal.report_number, ...(await countAgainAnswer(overtaken)) };
});
`;

/** Start and Report are on a row of *To Do*, for a phone. */
export const StartOperation = defineAction({
  name: 'erp_start_operation',
  label: 'Start',
  objectName: 'erp_work_order_operation',
  icon: 'play',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.reported == true && record.ready_quantity > 0`,
  description: 'Notes that you begin now. Report fills in the minutes from it.',
  successMessage: 'You have started at {{ record.name }}.',
  outcomeMessages: { started_before: 'You had already started at {{ record.name }}, so nothing has changed.' },
  refreshAfter: true,
  ...button(REPORTED_ONE + ONLY_RECEIVED + START, 'OPERATION_NOT_REPORTED', ...ONLY_RECEIVED_REFUSALS),
});

export const ReportOperation = defineAction({
  name: 'erp_report_operation',
  label: 'Report',
  objectName: 'erp_work_order_operation',
  icon: 'clipboard-check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  // Also with nothing ready: a report for it takes the materials that are owed.
  visible: P`record.reported == true && record.released == true`,
  description: '{{ record.name }}: enter what you made. It is posted at once, with the date of today.',
  submitText: 'Report',
  params: [
    { name: 'good_quantity', label: 'Good', type: 'number', defaultValue: 0 },
    { name: 'scrapped_quantity', label: 'Scrapped', type: 'number', defaultValue: 0 },
    { field: 'scrap_reason', objectOverride: 'erp_production_report', helpText: 'Only when pieces were scrapped.' },
    { name: 'minutes', label: 'Minutes', type: 'number', helpText: 'Leave empty to take the time since Start.' },
    { name: 'batch_number', label: 'Batch Number', type: 'text', helpText: "For the last operation of a product kept in batches. Leave empty for the work order's number." },
    { name: 'done_by', label: 'Done By', type: 'text', helpText: 'If somebody else did the work.' },
    { name: 'report_anyway', label: 'Report Anyway', type: 'boolean', defaultValue: false, helpText: 'Although the stock does not have all the materials. The next report takes the rest.' },
  ],
  successMessage: '{{ result.report_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ result.report_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    expiry: '{{ result.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}.',
    count_again_and_expiry:
      '{{ result.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}. What the report moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Reports production at one operation of a released work order, and posts it at once: good pieces, scrapped pieces with a reason, and minutes. It takes the materials of the operation out of stock, and good pieces of the last operation come into stock. It cannot be edited afterwards, only reversed.',
  },
  ...posting(REPORT),
});

export const StopWork = defineAction({
  name: 'erp_stop_work',
  label: 'Stop',
  objectName: 'erp_production_report',
  icon: 'square',
  type: 'script',
  order: 2,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.status == 'draft' && record.started_at != null`,
  confirmText: 'Stop without a report? What was started is forgotten.',
  successMessage: 'Stopped.',
  refreshAfter: true,
  ...button(STOP, 'ALREADY_POSTED', 'NOT_STARTED', 'STARTED_BY_ANOTHER'),
});

export const PostProductionReport = defineAction({
  name: 'erp_post_production_report',
  label: 'Post',
  objectName: 'erp_production_report',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_report_production'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.report_number }} with the date it has? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.report_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ record.report_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    expiry: '{{ record.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}.',
    count_again_and_expiry:
      '{{ record.report_number }} is posted. Batch {{ result.batch }} was to expire on {{ result.was }}. It was made on {{ result.made_on }}, so it expires on {{ result.expires_on }}. What the report moved may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft production report: takes the materials of the operation out of stock, brings good pieces of the last operation into stock, and changes how far the work order is. It cannot be edited afterwards, only reversed.',
  },
  ...posting(POST),
});

export const ReverseProductionReport = defineAction({
  name: 'erp_reverse_production_report',
  label: 'Reverse',
  objectName: 'erp_production_report',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_manage_production_reports'],
  visible: P`record.status == 'posted'`,
  description: 'Takes the pieces off the order again, and brings back the materials that the report took.',
  submitText: 'Reverse',
  params: [{ name: 'report_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the report and not later than today.' }],
  successMessage: '{{ record.report_number }} is reversed by {{ result.report_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.report_number }} is reversed by {{ result.report_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ...button(
    ONLY_RECEIVED + SENT + END_OF_PIECES + REVERSE, 'NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'MORE_THAN_GIVEN', 'LESS_USED_THAN_ZERO', ...ONLY_RECEIVED_REFUSALS, ...SENT_REFUSALS,
  ),
});
