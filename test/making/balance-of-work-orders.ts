/** Reads rows beneath the app, so that a mistake in the app cannot hide itself. */
type Rows = (object: string) => Promise<Record<string, any>[]>;

const whole = (quantity: unknown) => Math.round(Number(quantity ?? 0) * 1e5);

/**
 * What is wrong with the numbers that work orders keep, in words: an empty list when all is well. After every test (docs/stages/04/design.md, *Words used
 * here* and *Documents*):
 *
 * - good, scrapped and minutes of an operation are the sums over its reports in force, and issued and returned those over the lines of issues and returns;
 * - taken is what the ledger has for the material from reports; used is issued and taken less returned;
 * - made is what the last operation passed on; open, ready and left to do are what their words say;
 * - nothing is owed, still needed or reserved on an order that is not live, no quantity is below zero, and no more is reserved than is still needed (rule 124);
 * - no operation has processed more than the reported one before it passed on (rule 115).
 *
 * A reversal is a document of its own and takes the one that it reverses out of force, so both are left out.
 */
export const workOrdersOutOfBalance = async (rows: Rows) => {
  const wrong: string[] = [];
  const by = (all: Record<string, any>[], field: string) => (id: string) => all.filter((row) => row[field] === id);
  const sum = (all: Record<string, any>[], field: string) => all.reduce((total, row) => total + whole(row[field]), 0);
  const reports = by((await rows('erp_production_report')).filter(({ status }) => status === 'posted'), 'operation');
  const issues = new Map((await rows('erp_material_issue')).filter(({ status }) => status === 'posted').map((row) => [row.id, row]));
  const issueLines = by((await rows('erp_material_issue_line')).filter((line) => issues.has(line.material_issue)), 'material');
  const takenRows = by((await rows('erp_stock_ledger')).filter(({ source_object }) => source_object === 'erp_production_report'), 'source_line');
  const materialsOf = by(await rows('erp_work_order_material'), 'work_order');
  const operationsOf = by(await rows('erp_work_order_operation'), 'work_order');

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
      const [good, scrapped] = [sum(reports(operation.id), 'good_quantity'), sum(reports(operation.id), 'scrapped_quantity')];
      says(what, operation.good_quantity, good, 'good');
      says(what, operation.scrapped_quantity, scrapped, 'scrapped');
      says(what, operation.minutes_reported, sum(reports(operation.id), 'minutes'), 'minutes');
      const at = reported.indexOf(operation);
      const later = at < 0 ? 0 : sum(reported.slice(at + 1), 'scrapped_quantity');
      const left = released && at >= 0 ? Math.max(0, to_make + later - good) : 0;
      const given = at > 0 ? whole(reported[at - 1].good_quantity) : undefined;
      says(what, operation.left_to_do_quantity, left, 'left to do');
      says(what, operation.ready_quantity, !released || at < 0 ? 0 : given === undefined ? left : given - good - scrapped, 'ready');
      if (given !== undefined && good + scrapped > given) wrong.push(`${order_number}${what}: more is processed than was passed on`);
    }
    const made = reported.length ? whole(reported.at(-1)!.good_quantity) : 0;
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
