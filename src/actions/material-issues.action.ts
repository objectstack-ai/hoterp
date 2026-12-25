import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { GOES_TO, ISSUED_HERE, SENT, SENT_REFUSALS } from '../outside/sending.js';
import { MATERIAL_ISSUE } from '../posting/drafts.js';
import { LINE_CHECKS, LINE_REFUSALS } from '../posting/lines.js';
import { ORDERS } from '../posting/orders.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { ISSUING } from '../production/issuing.js';
import { ORDER_NUMBERS } from '../production/order-numbers.js';
import { SET_ASIDE } from '../quality/set-aside.js';
import { WORK_ORDER_BUTTONS, WORK_ORDER_REFUSALS, WORK_ORDERS } from '../production/work-orders.js';
import { fillInBody } from './fill-in-batches.action.js';

/** Rules 109 to 113, 120 and 121 of docs/stages/04/design.md, in its *Order of writes*. */
const issuing = (source: string, ...codes: RefusalCode[]) => ({
  refusals: refusals(...new Set<RefusalCode>([...WORK_ORDER_REFUSALS, 'NOT_ALLOWED', 'DOCUMENT_BUSY', ...POSTING_REFUSALS, ...codes])),
  body: postingBody(ORDERS + WORK_ORDERS + ORDER_NUMBERS + WORK_ORDER_BUTTONS + ISSUING + source),
});

/**
 * An action body has the system's rights. So each of these checks for the caller that they may see the record, which the platform read as the caller for
 * `ctx.record`, and that they hold the capability.
 */
const pressedBy = (capability: string) => `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!callerMay('${capability}')) throw { code: 'NOT_ALLOWED' };
const id = ctx.recordId;
`;

/**
 * Rule 112. The order is held, so that a second person who presses at the same moment finds the drafts of the first. Stock is not: Post checks it again, and on two
 * orders both can be offered the same. A material can have what is reserved for it, and of what is free what drafts for others leave: those take their own
 * reservations first, so only what they take beyond that counts. What waits for inspection, is held or is of a blocked batch is not free, and is named. Where there is
 * some of that, no more than is usable goes on the drafts, also when more is reserved (rule 218 of docs/stages/06-quality/design.md).
 */
const HAND_OUT = `${SET_ASIDE}
const handOut = async (now, byHand, items) => {
  const { order, materials } = now;
  const { id, order_number: document } = order;
  const warehouses = await byId('erp_warehouse', byHand.map(({ warehouse }) => warehouse), ['code']);

  // What drafts hold: those of this order on their materials, those of others in full. Drafts for a finished or cancelled order hold nothing.
  const drafts = await draftsOf(id, 'issue', bookOf(now, items), items);
  const others = (await every('erp_material_issue', { status: 'draft', kind: 'issue', warehouse: { $in: [...warehouses.keys()] } })).filter(({ work_order }) => work_order !== id);
  const orders = await byId('erp_work_order', others.map(({ work_order }) => work_order), ['status']);
  const live = new Map(others.filter(({ work_order }) => ['draft', 'released'].includes(orders.get(work_order).status)).map((draft) => [draft.id, draft]));
  const wanted = new Set(byHand.map(({ item }) => item));
  const theirs = (await linesOfDrafts([...live.values()])).filter(({ item }) => wanted.has(item));
  const units = await unitsOf(theirs, items);
  for (const line of theirs) {
    const { issue_number, warehouse } = live.get(line.material_issue);
    drafts.push({ document: issue_number, warehouse, item: line.item, quantity: baseOfDraft(line, items, units), material: line.material || undefined });
  }
  const named = new Map([...(await byId('erp_work_order_material', theirs.map(({ material }) => material), ['item', 'warehouse', 'reserved_quantity'])), ...materials.map((material) => [material.id, material])]);
  /** What is reserved in this place for the material that a line is for. In a draft for another order, a line that names none counts in full. */
  const reservedAt = (place, material) => {
    const one = material && named.get(material);
    return one && placeOf(one) === placeOf(place) ? whole(one.reserved_quantity || 0) : 0;
  };

  const today = dayOnly(order.today);
  const free = await freeIn(byHand, today, []);
  const aside = await setAsideIn(byHand);
  const usable = aside.size ? await usableIn(byHand, today) : new Map();
  const lacking = new Map();
  const sum = (lines) => lines.reduce((total, { quantity }) => total + quantity, 0);
  const made = new Map();
  const given = [];
  const uncovered = [];
  const missing = new Set();
  const holding = new Set();
  for (const material of byHand) {
    const item = items.get(material.item);
    const mine = drafts.filter((line) => line.material === material.id);
    const want = Math.max(0, whole(material.still_needed_quantity) - sum(mine));
    const freeHere = Math.max(0, free.get(placeOf(material)));
    const reserved = whole(material.reserved_quantity || 0);
    const here = drafts.filter((line) => placeOf(line) === placeOf(material));
    const own = sum(here.filter((line) => line.material === material.id));
    /** What these lines for other materials take beyond what is reserved for those, by material. */
    const beyond = (lines) => {
      const taken = new Map();
      for (const line of lines) if (placeOf(line) === placeOf(material) && line.material !== material.id) taken.set(line.material, (taken.get(line.material) || 0) + line.quantity);
      return [...taken].reduce((total, [other, count]) => total + Math.max(0, count - reservedAt(material, other)), 0);
    };
    const kept = aside.get(placeOf(material));
    const mostUsable = kept ? [(usable.get(placeOf(material)) || 0) - own - sum(given.filter((line) => placeOf(line) === placeOf(material)))] : [];
    const quantity = Math.max(0, Math.min(want, reserved + Math.max(0, freeHere - beyond([...here, ...given])) - own, ...mostUsable));
    for (const line of mine) holding.add(line.document);
    if (quantity) {
      given.push({ item: material.item, warehouse: material.warehouse, material: material.id, quantity });
      const line = { material: material.id, item: material.item, unit: item.base_unit, base_unit: item.base_unit, quantity: fromWhole(quantity), base_units_per_unit: 1, base_quantity: fromWhole(quantity) };
      made.set(material.warehouse, [...(made.get(material.warehouse) || []), line]);
    }
    if (quantity === want) continue;
    uncovered.push({ item: item.code, warehouse: warehouses.get(material.warehouse).code, quantity: fromWhole(want - quantity) });
    // What it could have and is on a draft is held; the rest is not in the stock, or reserved for others.
    const held = Math.min(reserved, own) + Math.min(freeHere, Math.max(0, own - reserved) + beyond(here));
    if (held) for (const line of here.filter((line) => line.quantity && (line.material === material.id || beyond([line])))) holding.add(line.document);
    if (kept) lacking.set(placeOf(material), { item: item.code, warehouse: warehouses.get(material.warehouse).code, ...kept });
    if (want - quantity > held + (kept ? kept.waiting + kept.held + kept.blocked : 0)) missing.add(item.code);
  }

  const reasons = () => [
      ...(missing.size ? [{ reason: 'missing', params: { document, items: listOf([...missing]) } }] : []),
      ...(holding.size ? [{ reason: 'drafts', params: { document, drafts: listOf([...holding].sort()) } }] : []),
      ...['waiting', 'held', 'blocked'].flatMap((reason) => {
        const goods = [...lacking.values()].filter((kept) => kept[reason]);
        const all = (list) => upToTen(goods.flatMap((kept) => kept[list]));
        return goods.length ? [{ reason, params: { document, items: listOf([...new Set(goods.map(({ item }) => item))]), inspections: all('inspections'), holds: all('holds'), batches: all('batches') } }] : [];
      }),
  ];
  const outcome = uncovered.length ? ['partly', ...(lacking.size ? ['aside'] : [])] : [];
  return { made, holding, reasons, outcome, answer: {
    ...(uncovered.length ? { missing: listOf(uncovered.map(({ item, warehouse, quantity }) => item + ' ' + quantity + ' (' + warehouse + ')')) } : {}),
    ...(lacking.size ? { aside: listOf([...lacking.values()].map((kept) => kept.item + ' @ ' + kept.warehouse + ' (' + numbersOfAside(kept) + ')')) } : {}),
  } };
};
const refuseAllOf = (code, reasons, params) => { throw reasons.length === 1 ? { code, ...reasons[0] } : { code, reasons, params }; };
`;

const ISSUE = `${HAND_OUT}${pressedBy('erp_enter_issues')}
return ctx.api.transaction(async () => {
  const now = await takeWorkOrder(id);
  const { order, materials, operations } = now;
  const document = order.order_number;
  const byHand = materials.filter((material) => material.how_taken === 'by_hand' && issuedHere(material, operations) && whole(material.still_needed_quantity) > 0);
  const items = await itemsOf(materials);
  const toSend = goesWithSend(materials, operations, items);
  const sent = toSend.length ? [{ reason: 'sent', params: { document, items: listOf(toSend) } }] : [];
  if (!byHand.length) refuseAllOf('NOTHING_TO_ISSUE', sent.length ? sent : [{ reason: 'nothing_needed', params: { document } }]);
  const { made, reasons, outcome, answer } = await handOut(now, byHand, items);
  if (!made.size) refuseAllOf('NOTHING_TO_ISSUE', [...reasons(), ...sent], { document });
  const issues = await makeDrafts('issue', order, made);
  const says = [...outcome, ...(toSend.length ? ['sent'] : [])].join('_and_');
  return {
    id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', '),
    ...(says ? { outcome: says } : {}), ...(toSend.length ? { sent: listOf(toSend) } : {}), ...answer,
  };
}, { require: true });
`;

/**
 * Rule 274: the drafts of rule 112 for the materials of one outside operation, the first of them also with the pieces that can go. They hold what they take, so a
 * second person who presses at the same moment finds them.
 */
const SEND = `${HAND_OUT}${pressedBy('erp_enter_issues')}
return ctx.api.transaction(async () => {
  const now = await takeWorkOrder(ctx.record.work_order);
  const { order, materials, operations } = now;
  const operation = operations.find((one) => one.id === id);
  if (!operation) throw { code: 'DOCUMENT_NOT_FOUND' };
  const params = { document: order.order_number, operation: titleOf(operation) };
  if (!operation.service) throw { code: 'NOTHING_TO_SEND', reason: 'in_the_house', params };
  const reported = reportedOf(operations);
  const before = reported[reported.indexOf(operation) - 1];

  const drafts = (await every('erp_material_issue', { work_order_operation: id, status: 'draft', kind: 'issue' })).filter((draft) => whole(draft.pieces_quantity || 0) > 0);
  const ready = before ? Math.max(0, whole(operation.ready_quantity || 0) - whole(operation.at_supplier_quantity || 0)) : 0;
  const pieces = Math.max(0, ready - drafts.reduce((sum, draft) => sum + whole(draft.pieces_quantity), 0));
  const byHand = materials.filter((material) => material.how_taken === 'by_hand' && usedAt(material, reported) === operation && whole(material.still_needed_quantity) > 0);
  const { made, holding, reasons, outcome, answer } = byHand.length
    ? await handOut(now, byHand, await itemsOf(materials)) : { made: new Map(), holding: new Set(), reasons: () => [], outcome: [], answer: {} };
  if (!made.size && !pieces) {
    if (ready) for (const draft of drafts) holding.add(draft.issue_number);
    const others = reasons().map((one) => ({ ...one, params: { ...params, ...one.params } }));
    if (holding.size && !others.some(({ reason }) => reason === 'drafts')) others.push({ reason: 'drafts', params: { ...params, drafts: listOf([...holding].sort()) } });
    refuseAllOf('NOTHING_TO_SEND', [
      ...(before && !ready ? [{ reason: 'nothing_ready', params: { ...params, before: titleOf(before) } }] : []),
      ...(byHand.length ? [] : [{ reason: 'nothing_needed', params }]), ...others,
    ], params);
  }
  if (!made.size) made.set(order.material_warehouse || order.product_warehouse, []);
  const texts = { work_order_operation: id, ...(await goesTo(operation, 'issue')) };
  const issues = await makeDrafts('issue', order, made, (i) => ({ ...texts, ...(i === 0 && pieces ? { pieces_quantity: fromWhole(pieces) } : {}) }));
  return { id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', '), ...(outcome.length ? { outcome: outcome.join('_and_') } : {}), ...answer };
}, { require: true });
`;
/** Of src/actions/send-outside-work.action.ts. */
export const sending = () => issuing(GOES_TO + SEND, 'NOTHING_TO_SEND');

/**
 * Rule 113: what was issued and has not come back, by material and batch, less what other drafts already bring back. It goes to the order's warehouse for materials.
 * An order that names none has a draft for each warehouse, and a material goes back to its own.
 */
const RETURN = `${pressedBy('erp_enter_issues')}
return ctx.api.transaction(async () => {
  const now = await takeWorkOrder(id);
  const { order, materials } = now;
  const document = order.order_number;
  const items = await itemsOf(materials);
  const used = await usedOfBatches(id);
  const drafts = await draftsOf(id, 'return', bookOf(now, items, used), items);
  const batches = await byId('erp_batch', [...used.keys()].map((key) => key.split('|')[1]), ['batch_number']);
  const numberOf = (batch) => (batches.has(batch) ? batches.get(batch).batch_number : '');

  const made = new Map();
  const holding = new Set();
  for (const material of materials) {
    const { base_unit, batch_tracked } = items.get(material.item);
    const out = batch_tracked
      ? [...used].filter(([key, count]) => key.startsWith(material.id + '|') && count > 0).map(([key, count]) => [key.split('|')[1], count])
      : [[null, whole(material.issued_quantity) - whole(material.returned_quantity)]];
    for (const [batch, count] of out.sort(([a], [b]) => (numberOf(a) < numberOf(b) ? -1 : 1))) {
      const held = drafts.filter((line) => line.material === material.id && line.batch === batch && line.quantity);
      const left = count - held.reduce((sum, { quantity }) => sum + quantity, 0);
      if (count > 0) for (const line of held) holding.add(line.document);
      if (left <= 0) continue;
      const quantity = fromWhole(left);
      const warehouse = order.material_warehouse || material.warehouse;
      const line = { material: material.id, item: material.item, batch, unit: base_unit, base_unit, quantity, base_units_per_unit: 1, base_quantity: quantity };
      made.set(warehouse, [...(made.get(warehouse) || []), line]);
    }
  }
  if (!made.size)
    throw { code: 'NOTHING_TO_BRING_BACK', ...(holding.size ? { reason: 'drafts' } : {}), params: { document, ...(holding.size ? { drafts: listOf([...holding].sort()) } : {}) } };
  const issues = await makeDrafts('return', order, made);
  return { id: issues[0].id, issues: issues.map(({ issue_number }) => issue_number).join(', ') };
}, { require: true });
`;

/**
 * Rules 110, 111 and 113: a stock issue or receipt whose lines go to the materials of an order. Whatever it refuses, it refuses by what it reads after its status has
 * changed and the order is held, and only then it is decided on which material a line without one goes.
 *
 * Speed: a line writes its balance, its material and its ledger row. It is written itself only when its base quantity or its material is new.
 */
const POST = `${pressedBy('erp_post_issues')}
const refuseOn = (line, item, code, params, reason) => {
  throw { code, ...(reason ? { reason } : {}), params: { line: String(line.line_number), item: item.code, ...params } };
};
/** Reads the document and checks its lines, and puts them on the materials of the order. */
const read = async (now) => {
  const issue = await Issue.findOne({ where: { id } });
  if (!issue) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { issue_number: document, kind, warehouse } = issue;
  const { order_number } = now.order;
  const [date, today] = [dayOnly(issue.issue_date), dayOnly(issue.today)];
  refuseInactive(await byId('erp_warehouse', [warehouse]));
  refuseFuture(date, today);
  // Rule 117: an inactive item is still brought back.
  // Rule 274 of docs/stages/05/design.md: with pieces for a supplier it may have no lines.
  const pieces = await piecesToMove(issue, now);
  const saved = pieces && !(await IssueLine.findOne({ where: { material_issue: id }, fields: ['id'] })) ? [] : await linesToPost(IssueLine, { material_issue: id }, document);
  const lines = await checkLines(saved, { date, today, reason: 'used_in_making', issue: kind === 'issue' });

  const items = await itemsOf(now.materials);
  for (const { item } of lines) items.set(item.id, item);
  const book = bookOf(now, items, kind === 'return' && lines.some(({ batch }) => batch) ? await usedOfBatches(now.order.id, id) : undefined);
  let last = Math.max(now.order.last_line_number || 0, ...now.materials.map(({ line_number }) => line_number));
  const rows = [];
  for (const checked of lines) {
    const { line, item, batch, base_quantity } = checked;
    const quantity = whole(base_quantity);
    if (item.kind === 'service') refuseOn(line, item, 'SERVICE_NOT_IN_STOCK', {}, 'line');
    let material;
    if (line.material) {
      material = book.materials.find((one) => one.id === line.material);
      if (!material) {
        const other = (await byId('erp_work_order_material', [line.material], ['work_order'])).get(line.material);
        const names = { line: String(line.line_number), document, order: order_number };
        if (!other) throw { code: 'MATERIAL_NOT_OF_ORDER', reason: 'gone', params: names };
        const theirs = (await byId('erp_work_order', [other.work_order], ['order_number'])).get(other.work_order);
        throw { code: 'MATERIAL_NOT_OF_ORDER', params: { ...names, other_order: theirs.order_number } };
      }
      if (material.item !== line.item) refuseOn(line, item, 'NOT_THE_MATERIALS_ITEM', { order: order_number, other_item: items.get(material.item).code });
    } else if (kind === 'issue') {
      material = book.toIssue(line.item);
      if (!material && book.materials.length >= 200) refuseOn(line, item, 'TOO_MANY_MATERIALS', { order: order_number });
      material ||= book.add(line.item, warehouse, ++last);
    } else material = book.toReturn(line.item, line.batch, quantity);

    if (kind === 'return') {
      const used = material ? book.usedOf(material, line.batch) : Math.max(0, ...book.materials.filter((one) => one.item === line.item).map((one) => book.usedOf(one, line.batch)));
      if (!material || used < quantity) {
        const [asked, there] = [quantity, used].map((count) => inDecimals(count, item.decimals));
        refuseOn(line, item, 'LESS_USED_THAN_ZERO', { order: order_number, quantity: asked, used: there, ...(batch ? { batch: batch.batch_number } : {}) }, batch ? 'batch' : undefined);
      }
    }
    book.move(material, line.batch, kind === 'issue' ? { issued: quantity, from: warehouse } : { returned: quantity });
    checked.material = material;
    rows.push({
      item: line.item, warehouse, batch: line.batch, quantity: kind === 'issue' ? -base_quantity : base_quantity, unit: item.base_unit, date,
      reason: kind === 'issue' ? 'used_in_making' : 'brought_back',
      source: { object: 'erp_material_issue', record: id, line: line.id, line_number: line.line_number, document_number: document },
    });
  }
  return { today, date, lines, rows, book, last };
};

// What comes back may need a balance row. What goes out of a batch may need the lock row of its item, when the batch came in before there were such rows. A
// document that is refused gets none, or its item could not be deleted any more.
const needsBalances = async () => ctx.record.kind === 'return' || Boolean(await IssueLine.findOne({ where: { material_issue: id, batch: { $ne: null } }, fields: ['id'] }));
if (ctx.record.status === 'draft' && (await needsBalances())) {
  const order = await Order.findOne({ where: { id: ctx.record.work_order } });
  const look = async () => {
    refuseNotReleased(order);
    return read({ order, materials: await materialsOf(order.id), operations: await operationsOf(order.id) });
  };
  const draft = order && (await look().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; }));
  if (draft) await createMissingBalances(draft.rows);
}
return ctx.api.transaction(async () => {
  const posted = await takeDocument('erp_material_issue', id, 'draft', 'posted');
  const issue = await Issue.findOne({ where: { id } });
  if (!issue) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!posted) throw { code: 'ALREADY_POSTED', params: { document: issue.issue_number } };
  const now = await takeWorkOrder(issue.work_order);
  const { today, date, lines, rows, book, last } = await read(now);
  const texts = await textsOfIssue(issue, now);
  const overtaken = await postRows({
    today, date, rows, releases: book.releases(),
    check: async () => {
      const ids = new Map();
      for (const { id: added, ...material } of book.added) ids.set(added, (await ctx.api.object('erp_work_order_material').insert({ ...material, work_order: issue.work_order })).id);
      await updateAll('erp_work_order_material', book.changes());
      const sent = await sentChanges(now);
      await writeNumbers(issue.work_order, { operations: sent, order: { last_posted_on: today, ...(ids.size ? { last_line_number: last } : {}) } }, { operations: book.outside() });
      const changed = lines.flatMap(({ line, material, base_units_per_unit, base_quantity }) => {
        const same = Number(line.base_units_per_unit) === base_units_per_unit && Number(line.base_quantity) === base_quantity;
        return same && line.material ? [] : [{ same, id: line.id, material: ids.get(material.id) || material.id, base_units_per_unit, base_quantity }];
      });
      // The line hook passes a line by only when its base quantity changes: src/actions/fill-in-batches.action.ts.
      for (const some of inChunks(changed.filter(({ same }) => same), 100))
        await IssueLine.update({ base_units_per_unit: null, base_quantity: null }, { multi: true, where: { id: { $in: some.map((line) => line.id) } } });
      await updateAll('erp_material_issue_line', changed.map(({ same, ...line }) => line));
    },
    atPosting: (posted_at) => Issue.update({ id, posted_at, ...texts }),
  });
  return countAgainAnswer(overtaken);
}, { require: true });
`;

/**
 * Rules 18, 113 and 120. What goes back in stock is read from the original's ledger rows, and what goes back on the materials from its lines, so a unit that holds
 * something else by now changes nothing. Everything posted for an order waits for it, so what is used cannot change in between.
 */
const REVERSE = `${pressedBy('erp_reverse_movement')}
const Ledger = ctx.api.object('erp_stock_ledger');
const taken = { source_object: 'erp_material_issue', source_record: id };
// Only the lock row of an item with batches may be missing, when the original brought it in.
const cameIn = await Ledger.find({ where: { ...taken, batch: { $ne: null }, quantity: { $gt: 0 } }, limit: 500 });
await createMissingBalances(cameIn.map((row) => ({ ...row, quantity: -row.quantity })));

return ctx.api.transaction(async () => {
  const reversed = await takeDocument('erp_material_issue', id, 'posted', 'reversed');
  const original = await Issue.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { issue_number: document, kind, work_order, warehouse } = original;
  if (!reversed) throw { code: { reversal: 'IS_A_REVERSAL', draft: 'NOT_POSTED' }[original.status] || 'ALREADY_REVERSED', params: { document } };
  const now = await takeWorkOrder(work_order);
  const [today, document_date] = [dayOnly(original.today), dayOnly(original.issue_date)];
  const date = input.issue_date || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);
  refuseInactive(await byId('erp_warehouse', [warehouse]), 'reversing');
  await refusePiecesBack(original, now);

  const lines = await IssueLine.find({ where: { material_issue: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 });
  const items = await itemsOf(now.materials);
  // The original is no longer posted, so what is used of a batch is already without it.
  const book = bookOf(now, items, kind === 'issue' && lines.some(({ batch }) => batch) ? await usedOfBatches(work_order) : undefined);
  const batches = await byId('erp_batch', lines.map(({ batch }) => batch), ['batch_number']);
  for (const { material: named, batch, base_quantity } of lines) {
    const material = book.materials.find((one) => one.id === named);
    const quantity = whole(base_quantity);
    if (kind === 'issue') {
      const { code: item } = items.get(material.item);
      if (batch && book.usedOf(material, batch) < 0) throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing_batch', params: { document, item, batch: batches.get(batch).batch_number } };
      if (book.usedOf(material, null) < quantity) throw { code: 'LESS_USED_THAN_ZERO', reason: 'reversing', params: { document, item } };
    }
    book.move(material, null, kind === 'issue' ? { issued: -quantity } : { returned: -quantity });
  }

  const posted = await Ledger.find({ where: taken, orderBy: [{ field: 'source_line_number', order: 'asc' }], limit: 500 });
  const rows = posted.map((row) => ({
    item: row.item, warehouse: row.warehouse, batch: row.batch, quantity: -row.quantity, unit: row.unit, date, reason: row.reason,
    reverses: { id: row.id, posted_at: row.posted_at },
  }));
  // The reversal is written after the balances and the order: from its number on, nobody else can save a new document until this transaction ends.
  let reversal;
  const write = async () => {
    await updateAll('erp_work_order_material', book.changes());
    const sent = await sentChanges(now);
    await writeNumbers(work_order, { operations: sent, order: { last_posted_on: today } }, { operations: book.outside() });
    const { note, last_line_number, work_order_operation, pieces_quantity, base_unit, supplier_name, supplier_address, purchase_orders } = original;
    reversal = await Issue.insert({
      status: 'reversal', reverses: id, kind, work_order, warehouse, issue_date: date, note, last_line_number, work_order_operation, pieces_quantity, base_unit,
      supplier_name, supplier_address, purchase_orders,
    });
    const lineIds = new Map();
    for (const some of inChunks(lines, 100)) {
      const saved = await IssueLine.insert(some.map(({ line_number, material, item, batch, base_quantity, base_unit }) => (
        { material_issue: reversal.id, line_number, material, item, batch, base_unit, unit: base_unit, quantity: base_quantity, base_units_per_unit: 1, base_quantity })));
      for (const line of saved) lineIds.set(line.line_number, line.id);
    }
    rows.forEach((row, i) => {
      const line_number = posted[i].source_line_number;
      row.source = { object: 'erp_material_issue', record: reversal.id, line: lineIds.get(line_number), line_number, document_number: reversal.issue_number };
    });
  };
  const overtaken = await postRows({ today, date, rows, releases: book.releases(), check: write, atPosting: (posted_at) => Issue.update({ id: reversal.id, posted_at }) });
  return { id: reversal.id, issue_number: reversal.issue_number, ...(await countAgainAnswer(overtaken)) };
}, { require: true });
`;

export const IssueMaterials = defineAction({
  name: 'erp_issue_materials',
  label: 'Issue',
  objectName: 'erp_work_order',
  icon: 'package-open',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'released'`,
  description: 'Makes draft issues of the materials that are issued by hand: what is still needed, as far as it is there.',
  successMessage: 'Draft issues are made: {{ result.issues }}.',
  outcomeMessages: {
    partly: 'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}.',
    partly_and_aside:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}.',
    // Rule 274 of docs/stages/05/design.md. sent: 'HANGER (20 Coat)'
    sent: 'Draft issues are made: {{ result.issues }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
    partly_and_sent:
      'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
    partly_and_aside_and_sent:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes draft issues for a released work order, one for each warehouse: of each material that is issued by hand what is still needed, as far as it is in stock. Nothing leaves stock until the issue is posted.',
  },
  ...issuing(ISSUED_HERE + ISSUE, 'NOTHING_TO_ISSUE'),
});

export const ReturnMaterials = defineAction({
  name: 'erp_return_materials',
  label: 'Return',
  objectName: 'erp_work_order',
  icon: 'corner-down-left',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'released'`,
  description: 'Makes draft returns of everything that was issued and has not been brought back. Lower or delete what stays.',
  successMessage: 'Draft returns are made: {{ result.issues }}. Lower or delete what was used.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ...issuing(RETURN, 'NOTHING_TO_BRING_BACK'),
});

/** Rule 17 on a draft issue. */
export const FillInIssueBatches = defineAction({
  name: 'erp_fill_in_issue_batches',
  label: 'Fill in Batches',
  objectName: 'erp_material_issue',
  icon: 'layers',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'draft' && record.kind == 'issue'`,
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES'),
  body: fillInBody({
    ...MATERIAL_ISSUE,
    date: 'issue_date',
    warehouse: 'warehouse',
    capability: 'erp_enter_issues',
    refuse: "if (movement.kind !== 'issue') throw { code: 'NOTHING_TO_FILL' };",
    kept: ['material', 'base_unit'],
  }),
});

export const PostMaterialIssue = defineAction({
  name: 'erp_post_material_issue',
  label: 'Post',
  objectName: 'erp_material_issue',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_issues'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.issue_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.issue_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ record.issue_number }} is posted. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft issue or return of materials: changes what is on hand, writes the stock ledger, and changes what the work order has used and still needs. It cannot be edited afterwards, only reversed.',
  },
  ...issuing(
    LINE_CHECKS + SENT + POST, ...LINE_REFUSALS, ...SENT_REFUSALS, 'ALREADY_POSTED', 'SERVICE_NOT_IN_STOCK', 'MATERIAL_NOT_OF_ORDER', 'NOT_THE_MATERIALS_ITEM', 'TOO_MANY_MATERIALS', 'LESS_USED_THAN_ZERO',
  ),
});

export const ReverseMaterialIssue = defineAction({
  name: 'erp_reverse_material_issue',
  label: 'Reverse',
  objectName: 'erp_material_issue',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For an issue or a return that should never have been posted. Materials that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'issue_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the document and not later than today.' }],
  successMessage: '{{ record.issue_number }} is reversed by {{ result.issue_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.issue_number }} is reversed by {{ result.issue_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ...issuing(SENT + REVERSE, 'NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'LESS_USED_THAN_ZERO', ...SENT_REFUSALS),
});
