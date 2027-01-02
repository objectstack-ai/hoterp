/** Reads rows beneath the app, so that a mistake in the app cannot hide itself. */
type Rows = (object: string) => Promise<Record<string, any>[]>;

const SIDES = [
  { order: 'erp_sales_order', party: 'customer', document: 'erp_delivery', name: 'delivery', kind: 'delivery' },
  { order: 'erp_purchase_order', party: 'supplier', document: 'erp_purchase_receipt', name: 'purchase_receipt', kind: 'receipt' },
];
const whole = (quantity: unknown) => Math.round(Number(quantity ?? 0) * 1e5);

/**
 * What is wrong with what the tabs of an order show of its receipts, deliveries and bills (hoterp#523): each of their lines has the order of its order line, and none without one, and the status of its document. Whatever saves,
 * posts or reverses such a document writes both.
 */
export const wrongOnTabsOfOrders = async (rows: Rows, documents = ['erp_delivery', 'erp_purchase_receipt']) => {
  const wrong: string[] = [];
  for (const document of documents) {
    const order = ['erp_delivery', 'erp_sales_bill'].includes(document) ? 'sales_order' : 'purchase_order';
    const orderOf = new Map((await rows(`erp_${order}_line`)).map((line) => [line.id, line[order]]));
    const statusOf = new Map((await rows(document)).map(({ id, status }) => [id, status]));
    for (const line of await rows(`${document}_line`)) {
      const [named, status] = [line.order_line ? orderOf.get(line.order_line) : null, statusOf.get(line[document.slice(4)])];
      if ((line[order] ?? null) !== named) wrong.push(`${document}_line ${line.line_number}: its order is ${line[order]} and not ${named}`);
      if (line.document_status !== status) wrong.push(`${document}_line ${line.line_number}: it says ${line.document_status} and its document is ${status}`);
    }
  }
  return wrong;
};

/**
 * What is wrong with the quantities of the order lines, in words: an empty list when all is well. After every test (docs/stages/02/design.md,
 * *For the test kit*):
 *
 * - delivered, returned and to be replaced are the sums over the documents in force that name the line;
 * - open is what rules 32 and *Words used here* make of them;
 * - reserved is between zero and open, and zero on an order that is not live;
 * - rule 35 holds, to be replaced is between zero and returned, and returned is at most delivered;
 * - a confirmed order says whether nothing, a part or all is delivered, less what is to be replaced, and its lines whose order it is;
 * - no document in force names a line of an order that is cancelled or was never confirmed;
 * - what is ordered of a line of a submitted, rejected or closed request is the sum of rule 46 over the purchase order lines that name it, and open
 *   the rest, or nothing when the request is not submitted;
 * - what is taken of blanket orders is what `blanketsOutOfBalance` says;
 * - no line of a purchase order that is not cancelled names a line of a draft request;
 * - the lines of receipts and deliveries say what the tabs of the order show: `wrongOnTabsOfOrders`.
 */
export const ordersOutOfBalance = async (rows: Rows) => {
  const wrong = await wrongOnTabsOfOrders(rows);
  const items = new Map((await rows('erp_item')).map((item) => [item.id, item]));
  const scrapped = await scrappedLater(rows);
  for (const { order, party, document, name, kind } of SIDES) {
    const orders = new Map((await rows(order)).map((row) => [row.id, row]));
    const documents = new Map((await rows(document)).map((row) => [row.id, row]));
    const inForce = (await rows(`${document}_line`)).filter((line) => documents.get(line[name])?.status === 'posted');
    const gone = new Map<string, { net: number; ordered: number }[]>();
    for (const line of await rows(`${order}_line`)) {
      const { id, status, order_number, first_confirmed_at, [party]: whose } = orders.get(line[order.slice(4)])!;
      const live = status === 'confirmed' || (status === 'draft' && first_confirmed_at != null);
      const wasConfirmed = line.confirmed && first_confirmed_at != null;
      const naming = inForce.filter(({ order_line }) => order_line === line.id);
      // Of outside work the scrapped pieces count too where that was agreed (rule 276 of docs/stages/05/design.md), and otherwise those that the inspector
      // has scrapped do not count any more (rule 213 of docs/stages/06-quality/design.md).
      const sum = (of: typeof naming) => of.reduce((total, { id, base_quantity, scrapped_quantity }) => total + whole(base_quantity) + (line.scrapped_is_paid ? whole(scrapped_quantity) : 0 - (scrapped.get(id) ?? 0)), 0);
      const returns = naming.filter((moved) => documents.get(moved[name])!.kind !== kind);
      const [delivered, returned, to_replace] = [
        sum(naming.filter((moved) => !returns.includes(moved))), sum(returns), sum(returns.filter(({ replacement_wanted }) => replacement_wanted)),
      ];
      const has = (field: string) => whole(line[`${field}_quantity`]);
      const item = items.get(line.item)!;
      const step = 10 ** (5 - Number(item.decimals));
      const most = Math.floor((has('ordered') * (1 + Number(item[party === 'supplier' ? 'may_exceed_percent' : 'may_be_delivered_above_percent'] ?? 0) / 100)) / step + 1e-6) * step;
      const open = live ? Math.max(0, has('ordered') - delivered + to_replace) : 0;
      gone.set(id, [...(gone.get(id) ?? []), { net: delivered - to_replace, ordered: has('ordered') }]);
      const checks: [string, boolean][] = [
        [`delivered is ${line.delivered_quantity}, not the ${delivered / 1e5} of its documents`, has('delivered') === delivered],
        [`returned is ${line.returned_quantity}, not the ${returned / 1e5} of its documents`, has('returned') === returned],
        [`to be replaced is ${line.to_replace_quantity}, not the ${to_replace / 1e5} of its documents`, has('to_replace') === to_replace],
        [`open is ${line.open_quantity} instead of ${open / 1e5}`, has('open') === open],
        [`${line.reserved_quantity} are reserved of ${line.open_quantity} open`, has('reserved') >= 0 && has('reserved') <= has('open')],
        [`more was delivered than ordered allows`, delivered - to_replace <= most],
        [`returned is not between what is to be replaced and what was delivered`, to_replace >= 0 && to_replace <= returned && returned <= delivered],
        [`it is a line of ${line[party]}, and the order of ${whose}`, status !== 'confirmed' || line[party] === whose],
        [`it is found by ${line.search_text}`, !wasConfirmed || (String(line.search_text).startsWith(`${order_number} `) && String(line.search_text).length > order_number.length + 2)],
        [`its order is ${status}, and it says ${line.reopened ? '' : 'not '}reopened`, !wasConfirmed || !['confirmed', 'draft'].includes(status) || Boolean(line.reopened) === (status === 'draft')],
        [`a document in force names it, and the order is ${status}`, !naming.length || live || status === 'closed'],
      ];
      wrong.push(...checks.filter(([, holds]) => !holds).map(([what]) => `${order_number} line ${line.line_number}: ${what}`));
    }
    for (const [id, lines] of gone) {
      const { status, order_number, delivered } = orders.get(id)!;
      const progress = !lines.some(({ net }) => net > 0) ? 'nothing' : lines.every(({ net, ordered }) => net >= ordered) ? 'all' : 'partly';
      if (status === 'confirmed' && delivered !== progress) wrong.push(`${order_number}: ${delivered} is delivered instead of ${progress}`);
    }
  }
  return [...wrong, ...(await requestsOutOfBalance(rows)), ...(await blanketsOutOfBalance(rows))];
};

/**
 * docs/stages/07/design.md, part 7B, *For the test kit*: taken is the sum of what the order lines take, and each takes what its order is. ⚠ On a confirmed order it is *ordered* less what had come back for good at the last Confirm or right
 * after a reversal of a return since then, whichever was least, which no row says, so here it is only between that of now and *ordered*. The examples say the number.
 */
const blanketsOutOfBalance = async (rows: Rows) => {
  const wrong: string[] = [];
  for (const side of ['sales', 'purchase']) {
    const orders = new Map((await rows(`erp_${side}_order`)).map((row) => [row.id, row]));
    const blankets = new Map((await rows(`erp_blanket_${side}_order`)).map((row) => [row.id, row]));
    const own = new Map((await rows(`erp_blanket_${side}_order_line`)).map((row) => [row.id, row]));
    const taken = new Map<string, number>();
    for (const line of await rows(`erp_${side}_order_line`)) {
      const [takes, named, order] = [whole(line.takes_quantity), line.blanket_order_line, orders.get(line[`${side}_order`])!];
      const say = (what: string) => wrong.push(`${order.order_number} line ${line.line_number}: ${what}`);
      if (!named && takes) say(`it takes ${line.takes_quantity} of nothing`);
      if (!named) continue;
      taken.set(named, (taken.get(named) ?? 0) + takes);
      const from = own.get(named)!;
      if (line.blanket_order !== from[`blanket_${side}_order`]) say('it names another blanket order than its line');
      const counted = line.confirmed && line.confirmed_blanket_order_line;
      const ordered = whole(line.ordered_quantity);
      const least = Math.max(0, ordered - whole(line.returned_quantity) + whole(line.to_replace_quantity));
      const [low, high] = !counted || order.status === 'cancelled' ? [0, 0] : order.status === 'closed' ? [0, 1].map(() => whole(line.delivered_quantity) - whole(line.returned_quantity)) : [order.status === 'draft' ? 0 : least, order.status === 'draft' ? Infinity : ordered];
      if (takes < low || takes > high) say(`it takes ${line.takes_quantity}, the order is ${order.status}, and it can be ${low / 1e5} to ${high / 1e5}`);
      if (order.status === 'confirmed' && from.item !== line.item) say('its blanket order line has another item');
      if (order.status === 'confirmed' && line.confirmed_blanket_order_line !== named) say('it was not confirmed with the one it names');
    }
    for (const line of own.values()) {
      const { order_number, status } = blankets.get(line[`blanket_${side}_order`])!;
      const left = status === 'confirmed' ? Math.max(0, whole(line.agreed_quantity) - whole(line.taken_quantity)) : 0;
      if (whole(line.taken_quantity) !== (taken.get(line.id) ?? 0)) wrong.push(`${order_number} line ${line.line_number}: taken is ${line.taken_quantity}, and orders take ${(taken.get(line.id) ?? 0) / 1e5}`);
      if (whole(line.left_quantity) !== left) wrong.push(`${order_number} line ${line.line_number}: left is ${line.left_quantity} instead of ${left / 1e5}`);
      if (line.document_status !== status && !(line.document_status == null && status === 'draft')) wrong.push(`${order_number} line ${line.line_number}: it says ${line.document_status} and is ${status}`);
    }
  }
  return wrong;
};

/** How many pieces of each receipt line were scrapped by a decision that nobody took back, by its id. */
const scrappedLater = async (rows: Rows) => {
  const receiptLine = new Map((await rows('erp_production_report')).map(({ id, receipt_line }) => [id, receipt_line]));
  const source = new Map((await rows('erp_hold')).map(({ id, source_record }) => [id, source_record]));
  const sums = new Map<string, number>();
  for (const { hold, quantity } of (await rows('erp_hold_decision')).filter(({ decision, taken_back }) => decision === 'scrap' && !taken_back)) {
    const line = receiptLine.get(source.get(hold));
    if (line) sums.set(line, (sums.get(line) ?? 0) + whole(quantity));
  }
  return sums;
};

const requestsOutOfBalance = async (rows: Rows) => {
  const orders = new Map((await rows('erp_purchase_order')).map((row) => [row.id, row]));
  const requests = new Map((await rows('erp_purchase_request')).map((row) => [row.id, row]));
  const naming = (await rows('erp_purchase_order_line')).filter((line) => line.purchase_request_line != null);
  return (await rows('erp_purchase_request_line')).flatMap((line) => {
    const { status, request_number } = requests.get(line.purchase_request)!;
    const own = naming.filter(({ purchase_request_line }) => purchase_request_line === line.id)
      .map((one) => ({ ...one, order: orders.get(one.purchase_order)! })).filter(({ order }) => order.status !== 'cancelled');
    const ordered = own.reduce((sum, { order, ordered_quantity, delivered_quantity, returned_quantity }: Record<string, any>) => (
      sum + (order.status === 'closed' ? whole(delivered_quantity) - whole(returned_quantity) : whole(ordered_quantity))), 0);
    const open = status === 'submitted' ? Math.max(0, whole(line.base_quantity) - ordered) : 0;
    const worked = line.base_quantity != null;
    const checks: [string, boolean][] = [
      [`${own.map(({ order }) => order.order_number)} names it, and the request is a draft`, status !== 'draft' || own.length === 0],
      ['a draft has worked something out', status !== 'draft' || (!worked && line.ordered_quantity == null && line.open_quantity == null)],
      [`ordered is ${line.ordered_quantity} instead of ${ordered / 1e5}`, !worked || whole(line.ordered_quantity) === ordered],
      [`open is ${line.open_quantity} instead of ${open / 1e5}`, !worked || whole(line.open_quantity) === open],
    ];
    return checks.filter(([, holds]) => !holds).map(([what]) => `${request_number} line ${line.line_number}: ${what}`);
  });
};
