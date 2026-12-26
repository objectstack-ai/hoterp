/**
 * The functions of src/logic/production/order-numbers.ts as a source text, for the calculation of a plan, which is still one (src/planning/calculate.ts), and for the hook of a purchase order line (src/outside/ordering.ts). It goes behind
 * `QUANTITIES`. ⛔ Whoever changes one of them changes the other: test/shared-code.test.ts holds the two together. The text goes with the last of them.
 */
export const ORDER_NUMBERS = `
/** product ÷ divisor as a whole number, rounded up to the item's decimals. Both are BigInt. */
const roundedUp = (product, divisor, decimals) => {
  const step = BigInt(10 ** (5 - Number(decimals)));
  const least = divisor * step;
  return Number(((product + least - 1n) / least) * step);
};
const plannedOf = ({ base_quantity, waste_percent }, { quantity, bill_makes }, decimals) =>
  fromWhole(roundedUp(BigInt(whole(base_quantity)) * BigInt(whole(quantity)) * BigInt(whole(100) + whole(waste_percent || 0)), BigInt(whole(bill_makes)) * BigInt(whole(100)), decimals));
const plannedMinutesOf = ({ setup_minutes, minutes }, { quantity, bill_makes }) => {
  const makes = BigInt(whole(bill_makes));
  return fromWhole(roundedUp(BigInt(whole(setup_minutes || 0)) * makes + BigInt(whole(minutes || 0)) * BigInt(whole(quantity)), makes, 0));
};
const reportedOf = (operations) => operations.filter(({ reported }) => reported).sort((a, b) => a.operation_number - b.operation_number);
const usedAt = ({ operation }, reported) => (operation ? reported.find(({ id }) => id === operation) : reported[0]);
const processedAt = (operation) => (operation ? whole(operation.good_quantity) + whole(operation.scrapped_quantity) : 0);
const passedOn = (operation) => whole(operation.good_quantity) - whole(operation.to_inspect_quantity || 0) - whole(operation.held_quantity || 0);
/** Pieces that this operation and every later reported one have scrapped; without the first of them when \`after\` is set. */
const scrappedFrom = (operation, reported, after) =>
  operation ? reported.slice(reported.indexOf(operation) + (after ? 1 : 0)).reduce((sum, { scrapped_quantity }) => sum + whole(scrapped_quantity), 0) : 0;
/** required × pieces ÷ to make, rounded up. Nothing was ever required of an order that was never released. */
const forPieces = ({ required_quantity }, { to_make_quantity }, pieces, decimals) => {
  const to_make = BigInt(whole(to_make_quantity));
  return to_make === 0n ? 0 : roundedUp(BigInt(whole(required_quantity)) * BigInt(pieces), to_make, decimals);
};
const dueOf = (material, order, reported, decimals) =>
  material.how_taken === 'when_reported' ? forPieces(material, order, processedAt(usedAt(material, reported)), decimals) : 0;
const notNeededOf = (operation, order, reported) => {
  const left = !operation.service || ['finished', 'cancelled'].includes(order.status) ? 0
    : order.first_released_at == null ? whole(order.quantity)
    : Math.max(0, whole(order.to_make_quantity) + scrappedFrom(operation, reported, true) - whole(operation.good_quantity));
  return Math.max(0, whole(operation.on_order_quantity || 0) - left);
};
/** Those of the numbers that the record does not have yet, back as it keeps them, or undefined when it has them all. A yes or no is kept as it is. */
const newOn = (record, numbers) => {
  const isCount = (value) => typeof value === 'number';
  const changed = Object.entries(numbers).filter(([field, value]) => record[field] == null || (isCount(value) ? whole(record[field]) : record[field]) !== value);
  return changed.length ? Object.fromEntries(changed.map(([field, value]) => [field, isCount(value) ? fromWhole(value) : value])) : undefined;
};
const numbersOf = ({ order, operations, materials, decimals }) => {
  const released = order.status === 'released';
  const live = released || (order.status === 'draft' && order.first_released_at != null);
  const reported = reportedOf(operations);
  const to_make = whole(order.to_make_quantity);
  const made_quantity = reported.length ? passedOn(reported[reported.length - 1]) : 0;
  const changesOf = (records, numbers) => records.flatMap((record) => {
    const changed = newOn(record, numbers(record));
    return changed ? [{ id: record.id, ...changed }] : [];
  });
  const numbersOfMaterial = (material) => {
    const places = decimals.get(material.item);
    const [required, issued, returned, taken] = ['required', 'issued', 'returned', 'taken'].map((name) => whole(material[name + '_quantity'] || 0));
    const used_quantity = issued + taken - returned;
    const due = dueOf(material, order, reported, places);
    const by_hand = material.how_taken === 'by_hand';
    const needed = live ? forPieces(material, order, to_make + scrappedFrom(usedAt(material, reported), reported), places) : 0;
    const still_needed_quantity = live ? Math.max(0, needed - (by_hand ? issued - returned : taken)) : 0;
    return {
      used_quantity, still_needed_quantity,
      owed_quantity: live && !by_hand ? Math.max(0, due - taken) : 0,
      more_than_planned_quantity: Math.max(0, used_quantity - required, taken - due),
      ...(whole(material.reserved_quantity || 0) > still_needed_quantity ? { reserved_quantity: still_needed_quantity } : {}),
    };
  };
  const toHandOut = (operation) => materials.some((material) =>
    material.how_taken === 'by_hand' && usedAt(material, reported) === operation && numbersOfMaterial(material).still_needed_quantity > 0);
  /** Of an outside operation. The first reported one gets materials and no pieces. */
  const outsideNumbers = (operation, at, { ready_quantity, left_to_do_quantity }) => {
    // Never below zero, although pieces may have been made here before a supplier got the operation.
    const at_supplier_quantity = Math.max(0, whole(operation.sent_quantity || 0) - processedAt(operation));
    const to_send_quantity = at > 0 ? Math.max(0, ready_quantity - at_supplier_quantity) : 0;
    return {
      at_supplier_quantity, to_send_quantity,
      to_order_quantity: Math.max(0, left_to_do_quantity - whole(operation.on_order_quantity || 0)),
      something_to_send: to_send_quantity > 0 || (released && toHandOut(operation)),
      not_needed_quantity: notNeededOf(operation, order, reported),
    };
  };
  const numbersOfOperation = (operation) => {
    const at = reported.indexOf(operation);
    if (!released || at < 0) return { ready_quantity: 0, left_to_do_quantity: 0 };
    const left_to_do_quantity = Math.max(0, to_make + scrappedFrom(operation, reported, true) - whole(operation.good_quantity));
    return { left_to_do_quantity, ready_quantity: at === 0 ? left_to_do_quantity : Math.max(0, passedOn(reported[at - 1]) - processedAt(operation)) };
  };
  return {
    order: newOn(order, { made_quantity, open_quantity: live ? Math.max(0, to_make - made_quantity) : 0 }) || {},
    operations: changesOf(operations, (operation) => {
      const numbers = numbersOfOperation(operation);
      if (operation.service) return { ...numbers, ...outsideNumbers(operation, reported.indexOf(operation), numbers) };
      // Done in the house: only what is still on order from before says something, and what was not needed until now.
      return whole(operation.on_order_quantity || 0) || whole(operation.not_needed_quantity || 0) ? { ...numbers, not_needed_quantity: notNeededOf(operation, order, reported) } : numbers;
    }),
    materials: changesOf(materials, numbersOfMaterial),
  };
};
const writeNumbers = async (id, ...changes) => {
  for (const [kind, object] of [['materials', 'erp_work_order_material'], ['operations', 'erp_work_order_operation']]) {
    const records = new Map();
    for (const change of changes.flatMap((all) => all[kind] || [])) records.set(change.id, { ...records.get(change.id), ...change });
    for (const record of records.values()) await ctx.api.object(object).update(record);
  }
  const order = Object.assign({}, ...changes.map((all) => all.order || {}));
  if (Object.keys(order).length) await ctx.api.object('erp_work_order').update({ ...order, id });
};
`;
