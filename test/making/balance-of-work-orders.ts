/** Reads rows beneath the app, so that a mistake in the app cannot hide itself. */
type Rows = (object: string) => Promise<Record<string, any>[]>;

const whole = (quantity: unknown) => Math.round(Number(quantity ?? 0) * 1e5);
const dayOf = (value: unknown) => (value == null ? null : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10));
const passedOn = (operation: Record<string, any>) => whole(operation.good_quantity) - whole(operation.to_inspect_quantity) - whole(operation.held_quantity);

/**
 * What is wrong with the numbers that work orders keep, in words: an empty list when all is well. After every test (docs/stages/04/design.md, *Words used
 * here* and *Documents*):
 *
 * - good, scrapped and minutes of an operation are the sums over its reports in force, with what a decision scrapped since gone from good to scrapped, and issued and returned those over the lines of issues and returns;
 * - taken is what the ledger has for the material from reports; used is issued and taken less returned;
 * - to inspect and held of an operation are the quantities of its unfinished inspections and what is left on its open holds, and what it passed on are its other good pieces
 *   (rule 210 of docs/stages/06-quality/design.md);
 * - made is what the last operation passed on; open, ready and left to do are what their words say;
 * - nothing is owed, still needed or reserved on an order that is not live, no quantity is below zero, and no more is reserved than is still needed (rule 124);
 * - no operation has processed more than the reported one before it passed on (rule 115);
 * - what an outside operation keeps beside *sent* is what its words say (docs/stages/05/design.md, *Words used here*), and one that is done here has none of it. What is on
 *   order is open on purchase order lines that name it, and it is expected on the first day of these;
 * - *sent* of a released order is what its issues took along less what its returns brought back and what went without an issue, and no more than was passed on (rule 274 there).
 * - its materials out are what issues in force handed out for them, less what returns in force brought back.
 *
 * A reversal is a document of its own and takes the one that it reverses out of force, so both are left out.
 */
export const workOrdersOutOfBalance = async (rows: Rows) => {
  const wrong: string[] = [];
  const by = (all: Record<string, any>[], field: string) => (id: string) => all.filter((row) => row[field] === id);
  const sum = (all: Record<string, any>[], field: string) => all.reduce((total, row) => total + whole(row[field]), 0);
  const reports = by((await rows('erp_production_report')).filter(({ status }) => status === 'posted'), 'operation');
  const issues = new Map((await rows('erp_material_issue')).filter(({ status }) => status === 'posted').map((row) => [row.id, row]));
  const sentWith = by([...issues.values()], 'work_order_operation');
  /** Piece by piece, as the documents were posted: *sent*, and the day of the earliest issue of which some are still there. */
  const sentFor = (operation: string) => {
    const moves = [
      ...sentWith(operation).map((issue) => ({ at: issue.posted_at, takes: whole(issue.pieces_quantity) * (issue.kind === 'issue' ? 1 : -1), uses: 0 })),
      ...reports(operation).map((report) => ({ at: report.posted_at, takes: 0, uses: whole(report.good_quantity) + whole(report.scrapped_quantity) })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    let [sent, there] = [0, 0];
    for (const { takes, uses } of moves) {
      [sent, there] = [sent + takes, there + takes - uses];
      if (there < 0) [sent, there] = [sent - there, 0]; // more came back, as they were or processed, than were there: so many went without an issue
    }
    let gone = moves.reduce((total, { takes }) => total + Math.max(0, takes), 0) - there;
    const first = sentWith(operation).filter(({ kind }) => kind === 'issue')
      .sort((a, b) => String(a.issue_date).slice(0, 10).localeCompare(String(b.issue_date).slice(0, 10)) || a.issue_number.localeCompare(b.issue_number))
      .find((issue) => (gone -= whole(issue.pieces_quantity)) < 0);
    return { sent, since: there > 0 && first ? String(first.issue_date).slice(0, 10) : null };
  };
  const issueLines = by((await rows('erp_material_issue_line')).filter((line) => issues.has(line.material_issue)), 'material');
  const takenRows = by((await rows('erp_stock_ledger')).filter(({ source_object }) => source_object === 'erp_production_report'), 'source_line');
  const materialsOf = by(await rows('erp_work_order_material'), 'work_order');
  const operationsOf = by(await rows('erp_work_order_operation'), 'work_order');
  const codes = new Map((await rows('erp_item')).map(({ id, code }) => [id, code]));
  /** What was handed out for the materials of an operation less what was brought back, item by item. One that names no operation belongs to the first that is reported. */
  const outFor = (order: string, operation: string, first?: string) => {
    const out = new Map<string, number>();
    for (const material of materialsOf(order).filter((one) => (one.operation ?? first) === operation))
      for (const line of issueLines(material.id)) out.set(material.item, (out.get(material.item) ?? 0) + whole(line.base_quantity) * (issues.get(line.material_issue)!.kind === 'issue' ? 1 : -1));
    return [...out].filter(([, quantity]) => quantity > 0).map(([item, quantity]) => `${codes.get(item)} × ${quantity / 1e5}`).sort();
  };
  const orderedFor = by((await rows('erp_purchase_order_line')).filter((line) => whole(line.open_quantity) > 0), 'work_order_operation');
  const waiting = by((await rows('erp_inspection')).filter(({ operation, status }) => operation && ['open', 'in_progress'].includes(status)), 'operation');
  const holds = (await rows('erp_hold')).filter(({ operation }) => operation);
  const held = by(holds.filter(({ status }) => status === 'open'), 'operation');
  const operationOf = new Map(holds.map(({ id, operation, status }) => [id, status === 'cancelled' ? undefined : operation]));
  const scrapping = (await rows('erp_hold_decision')).filter(({ decision, taken_back }) => decision === 'scrap' && !taken_back);
  const scrappedLater = by(scrapping.map((decision) => ({ ...decision, operation: operationOf.get(decision.hold) })), 'operation');

  for (const order of await rows('erp_work_order')) {
    const { id, order_number, status, first_released_at } = order;
    const released = status === 'released';
    const live = released || (status === 'draft' && first_released_at != null);
    const says = (what: string, is: unknown, should: number, field: string) => {
      if (whole(is) !== should) wrong.push(`${order_number}${what}: ${field} is ${is} instead of ${should / 1e5}`);
    };
    const operations = operationsOf(id).sort((a, b) => a.operation_number - b.operation_number);
    const reported = operations.filter((operation) => operation.reported);
    const to_make = whole(order.to_make_quantity);
    for (const operation of operations) {
      const what = ` ${operation.operation_number} ${operation.name}`;
      const since = sum(scrappedLater(operation.id), 'quantity');
      const [good, scrapped] = [sum(reports(operation.id), 'good_quantity') - since, sum(reports(operation.id), 'scrapped_quantity') + since];
      says(what, operation.good_quantity, good, 'good');
      says(what, operation.scrapped_quantity, scrapped, 'scrapped');
      says(what, operation.to_inspect_quantity, sum(waiting(operation.id), 'quantity'), 'to inspect');
      says(what, operation.held_quantity, sum(held(operation.id), 'left_quantity'), 'held');
      says(what, operation.minutes_reported, sum(reports(operation.id), 'minutes'), 'minutes');
      const at = reported.indexOf(operation);
      const later = at < 0 ? 0 : sum(reported.slice(at + 1), 'scrapped_quantity');
      const left = released && at >= 0 ? Math.max(0, to_make + later - good) : 0;
      const given = at > 0 ? passedOn(reported[at - 1]) : undefined;
      says(what, operation.left_to_do_quantity, left, 'left to do');
      says(what, operation.ready_quantity, !released || at < 0 ? 0 : given === undefined ? left : given - good - scrapped, 'ready');
      if (given !== undefined && good + scrapped > given) wrong.push(`${order_number}${what}: more is processed than was passed on`);
      const outside = operation.service != null;
      const on_order = whole(operation.on_order_quantity);
      const there = outside ? whole(operation.sent_quantity) - good - scrapped : 0;
      const to_send = outside && at > 0 && released ? Math.max(0, given! - good - scrapped - there) : 0;
      const hand_out = outside && released && materialsOf(id).some((material) => material.how_taken === 'by_hand' && (material.operation ?? reported[0]?.id) === operation.id && whole(material.still_needed_quantity) > 0);
      const needed = !live && first_released_at != null ? 0 : first_released_at == null && !released ? whole(status === 'cancelled' ? 0 : order.quantity) : Math.max(0, to_make + later - good);
      const expected = orderedFor(operation.id).flatMap(({ expected_on }) => (expected_on ? [dayOf(expected_on)] : [])).sort()[0] ?? null;
      says(what, operation.on_order_quantity, sum(orderedFor(operation.id), 'open_quantity'), 'on order');
      if (dayOf(operation.expected_on) !== expected) wrong.push(`${order_number}${what}: expected on is ${operation.expected_on} instead of ${expected}`);
      says(what, operation.at_supplier_quantity, there, 'at the supplier');
      says(what, operation.to_order_quantity, outside ? Math.max(0, left - on_order) : 0, 'to order');
      says(what, operation.to_send_quantity, to_send, 'to send');
      says(what, operation.not_needed_quantity, outside ? Math.max(0, on_order - needed) : on_order, 'not needed'); // done in the house by now: all of it (rule 278 of stage 5)
      if (outside && released) {
        const { sent, since } = sentFor(operation.id);
        says(what, operation.sent_quantity, sent, 'sent');
        const kept = operation.at_supplier_since ? String(operation.at_supplier_since).slice(0, 10) : null;
        if (kept !== since) wrong.push(`${order_number}${what}: at the supplier since ${kept} instead of ${since}`);
        const names = outFor(id, operation.id, reported[0]?.id);
        const named = String(operation.materials_out ?? '').split(', ').filter(Boolean).sort();
        if (named.join() !== names.join()) wrong.push(`${order_number}${what}: materials out are ${named} instead of ${names}`);
        if (sent > (given ?? 0) && sent > good + scrapped) wrong.push(`${order_number}${what}: more is sent than was passed on`);
      }
      if (Boolean(operation.something_to_send) !== (to_send > 0 || hand_out)) wrong.push(`${order_number}${what}: something to send is ${operation.something_to_send}`);
    }
    const made = reported.length ? passedOn(reported.at(-1)!) : 0;
    says('', order.made_quantity, made, 'made');
    says('', order.open_quantity, live ? Math.max(0, to_make - made) : 0, 'open');
    for (const material of materialsOf(id)) {
      const what = ` line ${material.line_number}`;
      const [issued, returned] = ['issue', 'return'].map((kind) => sum(issueLines(material.id).filter((line) => issues.get(line.material_issue)!.kind === kind), 'base_quantity'));
      const taken = -sum(takenRows(material.id), 'quantity');
      says(what, material.issued_quantity, issued, 'issued');
      says(what, material.returned_quantity, returned, 'returned');
      says(what, material.taken_quantity, taken, 'taken');
      says(what, material.used_quantity, issued + taken - returned, 'used');
      if (!live) for (const field of ['owed', 'still_needed', 'reserved']) says(what, material[`${field}_quantity`], 0, field);
      for (const field of ['issued', 'returned', 'taken', 'used', 'owed', 'still_needed', 'reserved', 'more_than_planned'])
        if (whole(material[`${field}_quantity`]) < 0) wrong.push(`${order_number}${what}: ${field} is below zero`);
      if (whole(material.reserved_quantity) > whole(material.still_needed_quantity)) wrong.push(`${order_number}${what}: more is reserved than is still needed`);
    }
  }
  return wrong;
};
