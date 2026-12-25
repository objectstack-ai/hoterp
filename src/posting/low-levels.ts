/**
 * What *Order* and *Request* on ticked reorder levels share: rules 47 and 49 of docs/stages/02/design.md. The source text goes behind `QUANTITIES`, `READING`,
 * `SUMS_BY_PLACE` and `PROJECTED`. ⛔ Never copy it by hand.
 *
 * `lowLevels(ids, today)` runs in the transaction of the action and answers each level, by item and warehouse: `place` with their codes, its `item`, the
 * `quantity` that is still to ask for, whether the item is `planned` by need, and the numbers of the `drafts` that ask for some of it. The quantity is null for a level that is not low now or whose item is planned, and zero or
 * less when drafts have it all. What the last hourly check found is not looked at.
 *
 * The levels are taken first, by a write that changes nothing (*Order of writes*). So of two people who press at once the second waits, then finds the
 * draft of the first. Taking them in the order of their ids keeps two who ticked the same levels from blocking each other.
 *
 * What a draft asks for is what Confirm or Submit would make of its line now: rule 2 with what the unit holds today, and nothing for a line that they would
 * refuse. These are the lines of draft requests, and those of draft orders that were never confirmed, also on an order that was reopened. A line that
 * was confirmed is in *projected* already, and so is one that is for a request line.
 */
export const LOW_LEVELS = `
const takeLevels = async (ticked) => {
  const Level = ctx.api.object('erp_reorder_level');
  const ids = [...new Set(ticked)].sort(compare);
  const found = await byId('erp_reorder_level', ids);
  for (const id of ids) {
    for (let tries = 1; ; tries++) {
      const level = tries === 1 ? found.get(id) : await Level.findOne({ where: { id } });
      if (!level) throw { code: 'DOCUMENT_NOT_FOUND' };
      if ((await Level.update({ target: level.target }, { multi: true, where: { id, target: level.target } })) === 1) break;
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: level.name } };
    }
  }
  // Read again: somebody may have changed one while this waited.
  return [...(await byId('erp_reorder_level', ids)).values()];
};
const DRAFTS = [
  { of: 'purchase_order', number: 'order_number', where: { purchase_order: { status: 'draft' }, confirmed: { $ne: true }, purchase_request_line: null } },
  { of: 'purchase_request', number: 'request_number', where: { purchase_request: { status: 'draft' } } },
];
const askedByDrafts = async (places, items) => {
  const asked = new Map();
  const oneOf = (values) => ({ $in: [...new Set(values)] });
  for (const { of, number, where } of DRAFTS) {
    const lines = [];
    for (const some of inChunks(places, 100)) {
      const there = { ...where, item: oneOf(some.map(({ item }) => item)), warehouse: oneOf(some.map(({ warehouse }) => warehouse)) };
      const wanted = new Set(some.map(placeOf));
      for (let last = ''; ; ) {
        const page = await ctx.api.object('erp_' + of + '_line').find({
          where: { ...there, id: { $gt: last } }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
          fields: ['id', 'line_number', 'item', 'warehouse', 'quantity', 'unit', of],
        });
        lines.push(...page.filter((line) => wanted.has(placeOf(line))));
        if (page.length < 1000) break;
        last = page[page.length - 1].id;
      }
    }
    const units = await unitsOf(lines.filter((line) => line.unit !== items.get(line.item).base_unit).map((line) => line.item));
    const documents = await byId('erp_' + of, lines.map((line) => line[of]));
    for (const line of lines) {
      const { base_quantity } = baseQuantity(line, items.get(line.item), units.get(line.item + '|' + line.unit));
      if (!base_quantity) continue;
      const place = placeOf(line);
      if (!asked.has(place)) asked.set(place, { quantity: 0, drafts: new Set() });
      asked.get(place).quantity += whole(base_quantity);
      asked.get(place).drafts.add(documents.get(line[of])[number]);
    }
  }
  return asked;
};
const lowLevels = async (ticked, today) => {
  const levels = await takeLevels(ticked);
  const items = await byId('erp_item', levels.map((level) => level.item));
  const warehouses = await byId('erp_warehouse', levels.map((level) => level.warehouse));
  levels.sort((a, b) => compare(items.get(a.item).code, items.get(b.item).code) || compare(warehouses.get(a.warehouse).code, warehouses.get(b.warehouse).code));
  // In this order: a draft that is confirmed or submitted between the two counts twice, and is not ordered again.
  const asked = await askedByDrafts(levels, items);
  const stock = await projectedIn(levels, today);
  return levels.map((level) => {
    const item = items.get(level.item);
    const warehouse = warehouses.get(level.warehouse);
    const place = { item: item.code, warehouse: warehouse.code };
    const planned = item.planned_by === 'need'; // rule 251 of docs/stages/05/design.md
    const suggested = planned || item.active === false || warehouse.active === false ? null : suggestedBy(level, stock.get(placeOf(level)).projected);
    const { quantity: there, drafts } = asked.get(placeOf(level)) ?? { quantity: 0, drafts: [] };
    // Up to the item's decimals: a target of 100.5 pieces is reached with 101, and Confirm refuses half a piece.
    const smallest = 10 ** (5 - Number(item.decimals));
    return { level, item, place, planned, quantity: suggested === null ? null : Math.ceil((suggested - there) / smallest) * smallest, drafts: [...drafts].sort(compare) };
  });
};
`;

/** How the answers of *Order* and *Request* name what they leave out: at most twenty, and how many more. Undefined when there is nothing. */
export const LISTED = `
const listed = (names) => names.slice(0, 20).join(', ') + (names.length > 20 ? ' (+' + (names.length - 20) + ')' : '');
const named = (places) => (places.length ? listed(places.map(({ item, warehouse }) => item + ' @ ' + warehouse)) : undefined);
const allDrafts = (left) => listed([...new Set(left.flatMap(({ drafts }) => drafts))].sort(compare));
`;
