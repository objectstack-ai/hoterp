/**
 * The trail of a batch: rules 122 and 123 of docs/stages/04/design.md. The source text goes behind `QUANTITIES` and `DAYS`, in front of the actions of
 * src/actions/batch-trail.action.ts. ⛔ Never copy it by hand.
 *
 * It is worked out when somebody asks, and nothing of it is stored. It reads the orders of a whole level at once, so its time follows the number of levels and of
 * batches and not the size of the ledger: test/postgres/batch-trail-speed.test.ts. It holds nothing: what is posted while it reads can be on one level and
 * not yet on another.
 *
 * Quantities are whole numbers here (src/posting/quantities.ts).
 */
export interface BatchTrail {
  /** The work orders that a batch went into and all that followed, or those it came from and all before them. */
  follow(batch: { id: string; item: string }, way: 'where_it_went' | 'what_is_in_it'): Promise<Trail>;
  /** What the action shows of them, by level, order number, item code and batch number. A row says of one item and batch what the order used and what it made. */
  orderRows(trail: Trail): Promise<OrderRow[]>;
  /**
   * The documents in force that brought the batches of a trail in, or took them out, for one of these reasons, by item, batch, date and number. The way is asked for
   * because *Other* is a reason of both. `documents` names the field of each object
   * with whose goods they were. What came back of a delivery is taken off, because a return names the line it brings back. Nobody records that for a stock movement.
   */
  movedRows(trail: Trail, way: 'in' | 'out', reasons: string[], documents: Record<string, 'customer' | 'supplier'>): Promise<MovedRow[]>;
  /** The batches of a trail that are blocked, by item and batch number, for the action to show first. Nothing when there are none. */
  blockedOf(trail: Trail): Promise<{ blocked?: { item: string; batch: string; since: string; why: string }[] }>;
}
export interface Trail {
  /** The level of every order, by its id. */
  levels: Map<string, number>;
  /** The item of every batch on the list, the first one included. */
  batches: Map<string, string>;
  /** What the orders used and made, less what came back or was reversed. */
  moved: Map<string, { order: string; item: string; batch: string | null; used: number; made: number }>;
}
export interface OrderRow {
  level: string;
  order: string;
  item: string;
  batch: string | null;
  /** Empty when the order did not use it, or not make it. */
  used: string | null;
  made: string | null;
}
export interface MovedRow {
  reason: string;
  date: string;
  document: string;
  /** Name of the customer or supplier. A stock movement may have none. */
  party: string | null;
  item: string;
  batch: string;
  quantity: string;
}

export const BATCH_TRAIL = `
const inChunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);
/** Every record of which a field has one of these values, read page by page. By id there is never a second page. */
const every = async (object, field, values, fields, where = {}) => {
  const found = [];
  for (const some of inChunks([...new Set(values)].filter(Boolean), 100))
    for (let page; !page || page.length === 2000; found.push(...page))
      page = await ctx.api.object(object).find({
        where: { [field]: { $in: some }, ...where, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
        fields: ['id', field, ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000,
      });
  return found;
};
const byId = async (object, ids, fields) => new Map((await every(object, 'id', ids, fields)).map((record) => [record.id, record]));

/** What posted issues handed out, less what posted returns brought back: every line with its order. */
const linesOf = async (issues) => {
  const lines = await every('erp_material_issue_line', 'material_issue', [...issues.keys()], ['item', 'batch', 'base_quantity'], { batch: { $ne: null } });
  return lines.map((line) => ({ ...line, issue: issues.get(line.material_issue) }));
};
const linesWith = async (batches) => {
  const lines = await every('erp_material_issue_line', 'batch', batches, ['material_issue', 'item', 'base_quantity']);
  const issues = await byId('erp_material_issue', lines.map((line) => line.material_issue), ['status', 'kind', 'work_order']);
  return lines.map((line) => ({ ...line, issue: issues.get(line.material_issue) })).filter(({ issue }) => issue.status === 'posted');
};

const follow = async ({ id, item }, way) => {
  const levels = new Map();
  const batches = new Map([[id, item]]);
  const moved = new Map();
  const put = (order, item, batch, field, quantity) => {
    const key = order + '|' + item + '|' + (batch || '-');
    if (!moved.has(key)) moved.set(key, { order, item, batch: batch || null, used: 0, made: 0 });
    moved.get(key)[field] += quantity;
  };
  const putUsed = (lines) => {
    for (const { item, batch, base_quantity, issue } of lines) put(issue.work_order, item, batch, 'used', (issue.kind === 'return' ? -1 : 1) * whole(base_quantity || 0));
  };
  /** What the reports of these orders made. Only a report of the last operation names a batch. */
  const madeBy = (field, values) => every('erp_production_report', field, values, ['work_order', 'product', 'batch', 'good_quantity'].filter((name) => name !== field), {
    status: 'posted', good_quantity: { $gt: 0 }, ...(field === 'batch' ? {} : { batch: { $ne: null } }),
  });
  const putMade = (reports) => {
    for (const { work_order, product, batch, good_quantity } of reports) put(work_order, product, batch, 'made', whole(good_quantity));
  };

  for (let next = [id], level = 1; next.length; level++) {
    let reached;
    if (way === 'where_it_went') {
      putUsed(await linesWith(next));
      const these = new Set(next);
      reached = [...moved.values()].filter(({ batch, used }) => used > 0 && these.has(batch)).map(({ order }) => order);
    } else reached = (await madeBy('batch', next)).map(({ work_order }) => work_order);
    // An order that is reached on two levels stands on the first.
    const orders = [...new Set(reached)].filter((order) => !levels.has(order));
    for (const order of orders) levels.set(order, level);
    putMade(await madeBy('work_order', orders));
    if (way === 'what_is_in_it') {
      const issues = await every('erp_material_issue', 'work_order', orders, ['kind'], { status: 'posted' });
      putUsed(await linesOf(new Map(issues.map((issue) => [issue.id, issue]))));
    }
    const here = new Set(orders);
    const onward = way === 'where_it_went' ? 'made' : 'used';
    next = [];
    for (const { order, item, batch, [onward]: quantity } of moved.values()) {
      if (!here.has(order) || !batch || quantity <= 0 || batches.has(batch)) continue;
      batches.set(batch, item);
      next.push(batch);
    }
  }

  // An item without batches ends the trail: the orders know how much of it they made and used.
  const orders = await byId('erp_work_order', [...levels.keys()], ['product', 'made_quantity']);
  const materials = way === 'what_is_in_it' ? await every('erp_work_order_material', 'work_order', [...levels.keys()], ['item', 'used_quantity'], { used_quantity: { $gt: 0 } }) : [];
  const items = await byId('erp_item', [...[...orders.values()].map(({ product }) => product), ...materials.map((material) => material.item)], ['batch_tracked']);
  for (const { id: order, product, made_quantity } of orders.values()) if (!items.get(product).batch_tracked) put(order, product, null, 'made', whole(made_quantity || 0));
  for (const { work_order, item, used_quantity } of materials) if (!items.get(item).batch_tracked) put(work_order, item, null, 'used', whole(used_quantity));
  return { levels, batches, moved };
};

const blockedOf = async ({ batches: listed }) => {
  const found = [...(await byId('erp_batch', [...listed.keys()], ['batch_number', 'item', 'blocked_since', 'blocked_because'])).values()].filter(({ blocked_since }) => blocked_since);
  if (!found.length) return {};
  const items = await byId('erp_item', found.map(({ item }) => item), ['code']);
  return {
    blocked: found
      .map(({ item, batch_number, blocked_since, blocked_because }) => ({ item: items.get(item).code, batch: batch_number, since: dayOf(blocked_since), why: blocked_because }))
      .sort((a, b) => compare(a.item, b.item) || compare(a.batch, b.batch)),
  };
};

const inText = (count) => String(fromWhole(count));
const orderRows = async ({ levels, moved }) => {
  const rows = [...moved.values()].filter(({ order, used, made }) => levels.has(order) && (used > 0 || made > 0));
  const orders = await byId('erp_work_order', rows.map(({ order }) => order), ['order_number']);
  const items = await byId('erp_item', rows.map(({ item }) => item), ['code']);
  const batches = await byId('erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
  return rows
    .map(({ order, item, batch, used, made }) => ({ level: levels.get(order), order: orders.get(order).order_number, item: items.get(item).code, batch: batch && batches.get(batch).batch_number, used, made }))
    .sort((a, b) => a.level - b.level || compare(a.order, b.order) || compare(a.item, b.item) || compare(a.batch || '', b.batch || ''))
    .map((row) => ({ ...row, level: String(row.level), used: row.used > 0 ? inText(row.used) : null, made: row.made > 0 ? inText(row.made) : null }));
};

const movedRows = async ({ batches: listed }, way, reasons, documents) => {
  const fields = ['item', 'quantity', 'reason', 'ledger_date', 'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number'];
  // With the items, because the ledger's index begins with the item.
  const ledger = [];
  for (const some of inChunks([...listed], 100))
    ledger.push(...(await every('erp_stock_ledger', 'batch', some.map(([batch]) => batch), fields, {
      item: { $in: [...new Set(some.map(([, item]) => item))] }, reason: { $in: reasons }, quantity: way === 'in' ? { $gt: 0 } : { $lt: 0 }, source_object: { $in: Object.keys(documents) }, reverses: null,
    })));
  const back = new Map();
  const returns = await every('erp_delivery_line', 'returned_line', ledger.filter((row) => row.source_object === 'erp_delivery').map((row) => row.source_line), ['delivery', 'base_quantity']);
  const returned = await byId('erp_delivery', returns.map((line) => line.delivery), ['status']);
  for (const { returned_line, delivery, base_quantity } of returns)
    if (returned.get(delivery).status === 'posted') back.set(returned_line, (back.get(returned_line) || 0) + whole(base_quantity));

  const rows = [];
  for (const [object, party] of Object.entries(documents)) {
    const here = ledger.filter((row) => row.source_object === object);
    const sources = await byId(object, here.map((row) => row.source_record), ['status', party]);
    const parties = await byId('erp_' + party, [...sources.values()].map((source) => source[party]), ['name']);
    for (const row of here) {
      const source = sources.get(row.source_record);
      const quantity = Math.abs(whole(row.quantity)) - (object === 'erp_delivery' ? back.get(row.source_line) || 0 : 0);
      if (source.status !== 'posted' || quantity <= 0) continue;
      rows.push({ ...row, quantity, party: source[party] ? parties.get(source[party]).name : null });
    }
  }
  const items = await byId('erp_item', rows.map(({ item }) => item), ['code']);
  const batches = await byId('erp_batch', rows.map(({ batch }) => batch), ['batch_number']);
  return rows
    .map((row) => ({
      reason: row.reason, date: String(row.ledger_date).slice(0, 10), document: row.source_document_number, line: Number(row.source_line_number), party: row.party,
      item: items.get(row.item).code, batch: batches.get(row.batch).batch_number, quantity: row.quantity,
    }))
    .sort((a, b) => compare(a.item, b.item) || compare(a.batch, b.batch) || compare(a.date, b.date) || compare(a.document, b.document) || a.line - b.line)
    .map(({ line, ...row }) => ({ ...row, quantity: inText(row.quantity) }));
};
`;
