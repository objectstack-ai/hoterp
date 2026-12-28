/**
 * Rule 262 of docs/stages/05/design.md: `writePlan(run, input, plan)` puts the new plan in the place of the old one, in one transaction, and ends the run in it. The source text
 * goes behind `QUANTITIES`, `PLACES` and `PROTOCOL`.
 *
 * Only what differs is written: an update of one row takes 3 milliseconds, and there are up to 100,000. Rows that change in the same way are updated together, and new rows go in by 200, which is some ten times as fast as one by one. So a row of the old plan stays where the new one says the same:
 *
 * | | the same row when equal | brought up to date on it |
 * |---|---|---|
 * | suggestion, open | item, place, kind, quantity, needed on, start on | everything else |
 * | message | what it is about, and its kind | everything, and *seen* goes when something changed that does not just move with today |
 * | late line | the sales order line | everything |
 * | item | item and place | everything |
 *
 * Two suggestions that are equal are matched by their order. An accepted one goes.
 */
export const WRITING = `
/** A sentence of the plan in the language of the company, with its holes filled: src/hooks/planning-run.hook.ts wrote it on the run. */
const say = (run, key, params = {}) => {
  const words = typeof run.words === 'string' ? JSON.parse(run.words) : run.words;
  return (words?.[key] ?? key).replace(/\\{\\{\\s*(\\w+)\\s*\\}\\}/g, (hole, name) => params[name] ?? hole);
};
const dayText = (day) => (day === null || day === undefined ? null : (day instanceof Date ? day.toISOString() : String(day)).slice(0, 10));
const DAY_FIELDS = new Set(['needed_on', 'start_on', 'ready_on', 'day', 'wanted_on', 'rests_on_day', 'rests_on_wanted', 'possible_on']);
const COUNT_FIELDS = new Set(['quantity', 'wanted_quantity', 'cover', 'cover_counted', 'late_by', 'urgency']);
/** A value as it is compared: the database gives back a number as a text and a day with a time. */
const plain = (field, value) =>
  value === null || value === undefined || value === '' ? null : DAY_FIELDS.has(field) ? dayText(value) : COUNT_FIELDS.has(field) ? whole(value) : value;

/**
 * Makes the rows of an object those of \`wanted\`. \`keyOf\` names a row; of several with one key the first is matched with the first. \`change(old, values)\` can add to what is written on a
 * row that stays, from fields that it reads \`also\`.
 */
const bringUpToDate = async (object, where, wanted, keyOf, { change = () => ({}), also = [] } = {}) => {
  const rows = ctx.api.object(object);
  const fields = wanted.length ? Object.keys(wanted[0]) : [];
  const read = ['id', ...Object.keys(where), ...fields, ...also];
  const there = new Map();
  const over = [];
  for (let last = ''; ;) {
    const page = await rows.find({ where: { id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], fields: read, limit: 1000 });
    for (const row of page) {
      if (!wanted.length || !Object.entries(where).every(([field, value]) => row[field] === value)) over.push(row.id);
      else {
        const key = keyOf(row);
        there.set(key, [...(there.get(key) ?? []), row]);
      }
    }
    if (page.length < 1000) break;
    last = page[page.length - 1].id;
  }
  const missing = [];
  const changes = new Map();
  for (const values of wanted) {
    const old = there.get(keyOf(values))?.shift();
    if (!old) {
      missing.push(values);
      continue;
    }
    const changed = Object.fromEntries(fields.filter((field) => plain(field, old[field]) !== plain(field, values[field])).map((field) => [field, values[field]]));
    const all = { ...changed, ...change(old, values) };
    if (!Object.keys(all).length) continue;
    const same = JSON.stringify(all);
    if (!changes.has(same)) changes.set(same, { all, ids: [] });
    changes.get(same).ids.push(old.id);
  }
  for (const { all, ids } of changes.values()) {
    for (let i = 0; i < ids.length; i += 500) await rows.update(all, { multi: true, where: { id: { $in: ids.slice(i, i + 500) } } });
  }
  // The old ones first: the row of an item is there once only. In portions, because the platform deletes at most 10,000 at once where something looks at them.
  for (const left of there.values()) over.push(...left.map(({ id }) => id));
  for (let i = 0; i < over.length; i += 500) await rows.delete({ multi: true, where: { id: { $in: over.slice(i, i + 500) } } });
  for (let i = 0; i < missing.length; i += 200) await rows.insert(missing.slice(i, i + 200));
};

const writePlan = async (run, input, plan) => {
  const items = new Map(input.items.map((item) => [item.id, item]));
  const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
  const [salesLines, orderLines, requestLines, workOrders, materials] = [
    byId(input.sales_order_lines), byId(input.purchase_order_lines), byId(input.purchase_request_lines), byId(input.work_orders), byId(input.work_order_materials),
  ];
  /** With the decimals of the item, and with more where the quantity has them: a plan shows up to five (rule 255), as a draft may ask for a part of a piece. */
  const quantityOf = (item, count) => {
    let decimals = items.get(item).decimals;
    while (decimals < 5 && count % 10 ** (5 - decimals) !== 0) decimals++;
    return inDecimals(count, decimals);
  };
  const codes = (ids) => ids.map((id) => items.get(id).code).join(', ') || null;
  const lineName = (number, line) => number + ' · ' + line.line_number;
  const about = ({ item, place }) => ({ item, item_code: items.get(item).code, warehouse: place, base_unit: items.get(item).base_unit });
  const forWhat = (suggestion) => {
    const lines = suggestion.needs.map(({ kind, id, quantity, day }) => {
      const params = { quantity: quantityOf(suggestion.item, quantity), day };
      if (kind === 'sales_order_line') return say(run, kind, { ...params, document: lineName(salesLines.get(id).order_number, salesLines.get(id)) });
      if (kind === 'work_order_material') return say(run, kind, { ...params, document: workOrders.get(materials.get(id).work_order).order_number });
      return say(run, kind, kind === 'suggestion' ? { ...params, item: items.get(id).code } : params);
    });
    return [...lines, ...(suggestion.more_needs ? [say(run, 'more_needs', { count: String(suggestion.more_needs) })] : [])].join('\\n');
  };

  const supplierOf = ({ kind, item }) => (kind === 'order' && items.get(item).preferred_supplier) || null;
  const supplierIds = [...new Set(plan.suggestions.map(supplierOf).filter(Boolean))];
  const supplierNames = new Map();
  for (let i = 0; i < supplierIds.length; i += 500) {
    for (const { id, name } of await ctx.api.object('erp_supplier').find({ where: { id: { $in: supplierIds.slice(i, i + 500) } }, fields: ['id', 'name'], limit: 500 })) supplierNames.set(id, name);
  }
  const suggestions = plan.suggestions.map((suggestion) => ({
    ...about(suggestion), kind: suggestion.kind, quantity: fromWhole(suggestion.quantity), needed_on: suggestion.needed_on, start_on: suggestion.start_on, ready_on: suggestion.ready_on,
    late_by: suggestion.late_by, urgency: suggestion.waits_for.length ? 1_000_000 : suggestion.late_by ?? 0, waits_for: codes(suggestion.waits_for), what_for: forWhat(suggestion),
    minimum_only: suggestion.minimum_only, opened_by_minimum: suggestion.opened_by_minimum,
    supplier: supplierOf(suggestion), supplier_name: supplierNames.get(supplierOf(suggestion)) ?? null,
  }));
  /** The document and the line of what a message is about, and the name a person knows it by. */
  const WITH_ITS_HEAD = {
    purchase_order_line: (id) => ({ purchase_order: orderLines.get(id).purchase_order, purchase_order_line: id, document: lineName(orderLines.get(id).order_number, orderLines.get(id)) }),
    purchase_request_line: (id) => ({ purchase_request: requestLines.get(id).purchase_request, purchase_request_line: id, document: lineName(requestLines.get(id).request_number, requestLines.get(id)) }),
    work_order: (id) => ({ work_order: id, document: workOrders.get(id).order_number }),
  };
  const messages = plan.messages.map((message) => ({
    kind: message.kind, purchase_order: null, purchase_order_line: null, purchase_request: null, purchase_request_line: null, work_order: null, ...WITH_ITS_HEAD[message.about](message.id),
    ...about(message), quantity: fromWhole(message.quantity), day: message.day, wanted_on: message.wanted_on,
    wanted_quantity: message.wanted_quantity === null ? null : fromWhole(message.wanted_quantity), rests_on_day: message.rests_on.day, rests_on_wanted: message.rests_on.wanted_on,
  }));
  const lateLines = plan.lateLines.map((late) => {
    const line = salesLines.get(late.sales_order_line);
    return {
      document: lineName(line.order_number, line), customer: line.customer, sales_order: line.sales_order, sales_order_line: line.id, ...about(late), quantity: fromWhole(late.quantity),
      day: late.day, possible_on: late.possible_on, waits_for: codes(late.waits_for),
    };
  });
  const planned = plan.items.map((item) => ({
    ...about(item), cover: fromWhole(item.cover), cover_counted: fromWhole(item.cover_counted),
    problem: item.problems.map(({ reason, items: named, work_orders }) => say(run, reason, { items: codes(named) ?? '', work_orders: work_orders.map((id) => workOrders.get(id).order_number).join(', ') })).join('\\n') || null,
  }));

  // Rule 261: a message that was seen is hidden until something of it changes, and *still a draft* until the seventh day after, by days where the company is: the run of the night is earlier in the day than whoever pressed *Seen*. A line of a draft can get another item.
  const SEEN_BY = ['item', 'warehouse', 'quantity', 'wanted_quantity', 'rests_on_day', 'rests_on_wanted'];
  // Somebody can mark it after it was read here and before it is written. So one that changes is written as not seen, also when it was not.
  const daysSince = (moment) => (Date.parse(input.today) - Date.parse(dayOf(moment))) / 86_400_000;
  const seenNoMore = (old, values) => {
    const same = SEEN_BY.every((field) => plain(field, old[field]) === plain(field, values[field]));
    return same && !(old.seen_at && values.kind === 'still_a_draft' && daysSince(old.seen_at) >= 7) ? {} : { seen_by: null, seen_at: null };
  };
  const key = (row, ...fields) => fields.map((field) => plain(field, row[field])).join('|');
  const { places, leftOut } = placesIn(input.warehouses.filter(({ active }) => active), input.settings.main_warehouse);

  await ctx.api.transaction(async () => {
    await holdRun(run); // until the end: whoever would give this attempt up waits, and then finds the run done
    await bringUpToDate('erp_suggestion', { status: 'open' }, suggestions, (row) => key(row, 'item', 'warehouse', 'kind', 'quantity', 'needed_on', 'start_on'));
    await bringUpToDate('erp_plan_message', {}, messages, (row) => key(row, 'purchase_order_line', 'purchase_request_line', 'work_order', 'kind'), { change: seenNoMore, also: ['seen_at'] });
    await bringUpToDate('erp_plan_late_line', {}, lateLines, (row) => key(row, 'sales_order_line'));
    await bringUpToDate('erp_plan_item', {}, planned, (row) => key(row, 'item', 'warehouse'));
    const ended_at = now();
    await Run.update({ // still this attempt's: holdRun above keeps it until the end
      slot: null, status: 'done', ended_at, items: input.items.length, suggestions: suggestions.length, messages: messages.length, not_planned: planned.filter(({ problem }) => problem).length,
    }, { multi: true, where: inForce(run) });
    await PlanRow.update({
      // The day on which it began to read, or what was entered while it worked would seem to be in it.
      calculated_at: run.read_at, calculated_by: run.id, writing_run: null, writing_attempt: null, left_out: named(leftOut) || null,
      places: places.map(({ place, warehouses }) => say(run, 'place', { place: place.code, warehouses: named(warehouses) })).join('\\n'),
    }, { multi: true, where: { key: 'plan', writing_run: run.id, writing_attempt: run.attempt } });
  }, { require: true });
};
`;
