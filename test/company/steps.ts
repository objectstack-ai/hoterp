import { expect } from 'vitest';
import { newMemory, whatDoesNotAddUp } from './reconciliation';
import { ACCOUNTS, BANK_ACCOUNT, BOX, FREIGHT_ACCOUNT, METRE, PIECE, type Person } from './company-data';
import { downloaded } from './export-files';
import { FIGURES, MARGIN_OF_APRIL, type Margin, type Worth } from './figures';
import { dayOf, number, sum, type Month, type Row } from './month';

/**
 * The steps of docs/company-test/story.md, each as a function of the month: it does what the row says, as the person whose work it is, and checks the answer of the row. The numbers are those of the story, worked
 * out by hand. ⛔ None is changed to what the program answers.
 *
 * A step finds the records of earlier ones by their names, and the people of its day in the month. So another test can tell the days on one version of the app, stop after a step, and go on with another.
 */
export interface Step {
  /** `CT-01`, or what is looked at that has no number. */
  id: string;
  what: string;
  does(month: Month): Promise<void>;
}
export interface StoryDay {
  date: string;
  steps: Step[];
}

// ---- What the steps have in common ----

const memories = new WeakMap<Month['company'], ReturnType<typeof newMemory>>();
/** What holds after every step: the whole reconciliation of docs/company-test/design.md, which remembers what was posted before. At the end of a day the costs of everything are worked out. */
export const addsUp = async ({ company }: Month, { costsAreWorkedOut }: { costsAreWorkedOut?: boolean } = {}) => {
  const memory = memories.get(company) ?? newMemory();
  memories.set(company, memory);
  expect(await whatDoesNotAddUp(company.database, { memory, costsAreWorkedOut }), 'what does not add up').toEqual([]);
};

/** The fields that are named, as the story writes them: a number for a decimal, and a day for a date. */
const expectOf = (row: Row, fields: Record<string, unknown>, what?: string) => {
  const said = (value: unknown, as: unknown) => (typeof as === 'number' ? number(value) : typeof as === 'string' && /^\d{4}-\d\d-\d\d$/.test(as) ? dayOf(value) : (value ?? null));
  expect(Object.fromEntries(Object.entries(fields).map(([field, as]) => [field, said(row[field], as)])), what).toEqual(fields);
};
const STOCK = ['on_hand', 'waiting', 'held', 'usable_here'] as const;
/** What the clerk sees of an item under *On Hand*: in all, waiting for inspection, held, and usable. */
const expectStock = async (m: Month, item: string, on_hand: number, { waiting = 0, held = 0 } = {}) => {
  const rows = await m.rows('stockClerk', 'erp_stock_balance', { item: m.of(item) });
  const [all, waits, isHeld, usable] = STOCK.map((field) => sum(rows.map((row) => Number(row[field] ?? 0))));
  expect({ on_hand: all, waiting: waits, held: isHeld, usable }, `${item} in stock`).toEqual({ on_hand, waiting, held, usable: on_hand - waiting - held });
};
const orderLines = async (m: Month, by: Person, order: 'sales' | 'purchase', name: string) => {
  const lines = await m.lines(by, `erp_${order}_order`, name);
  lines.forEach((line, i) => m.know(`${name}/${i + 1}`, line.id));
  return lines;
};
/** What is reserved for a line of a sales order. The job shares out what has become free. */
const reserved = (m: Month, line: string, quantity: number) =>
  m.soon(`${quantity} reserved for ${line}`, async () => expectOf(await m.one('stockClerk', 'erp_sales_order_line', line), { reserved_quantity: quantity }));
const operation = async (m: Month, by: Person, order: string, operation_number: number) => m.only(by, 'erp_work_order_operation', { work_order: m.of(order), operation_number });
const material = async (m: Month, by: Person, order: string, item: string) => m.only(by, 'erp_work_order_material', { work_order: m.of(order), item: m.of(item) });

/** *Receive* on an order: a draft of what is open. Its only line is answered, and is known as `<name>/1`. */
const receive = async (m: Month, order: string, name: string) => {
  const { id } = await m.press('stockClerk', 'erp_purchase_order', 'erp_receive', order);
  m.know(name, id);
  const [line, ...others] = await m.lines('stockClerk', 'erp_purchase_receipt', name);
  expect(others).toEqual([]);
  m.know(`${name}/1`, line.id);
  return line;
};
const postReceipt = (m: Month, name: string) => m.press('stockClerk', 'erp_purchase_receipt', 'erp_post_receipt', name);
/** *Deliver* on an order: a draft of what can leave now. */
const deliver = async (m: Month, by: Person, order: string, name: string) => {
  const { id } = await m.press(by, 'erp_sales_order', 'erp_deliver', order);
  m.know(name, id);
  const lines = await m.lines(by, 'erp_delivery', name);
  lines.forEach((line, i) => m.know(`${name}/${i + 1}`, line.id));
  return lines;
};
const postDelivery = (m: Month, name: string) => m.press('stockClerk', 'erp_delivery', 'erp_post_delivery', name);
/** The one draft that a button made for this party. */
const draftOf = (m: Month, name: string, { drafts }: Row) => {
  expect(drafts).toHaveLength(1);
  return m.know(name, drafts[0].id);
};
/** What a posted document owes, as its open item says it. */
const expectOwed = async (m: Month, side: 'receivable' | 'payable', document: string, fields: Row) => expectOf(await m.only('accounts', `erp_${side}`, { source_record: m.of(document) }), fields, document);
/** What a customer owes us, or we a supplier, all documents together. */
const balanceOf = async (m: Month, party: string) => {
  const [side, field] = ['NORTH', 'SOUTH'].includes(party) ? ['receivable', 'customer'] : ['payable', 'supplier'];
  return sum((await m.rows('accounts', `erp_${side}`, { [field]: m.of(party) })).map(({ open_amount }) => Number(open_amount)));
};
const SUMS = ['net', 'tax', 'total'] as const;
const expectSums = (row: Row, net: number, tax: number, total: number) => expect(SUMS.map((field) => number(row[field]))).toEqual([net, tax, total]);
/** *Bill* on an order of a supplier: a draft of what came, to be set against the paper. */
const billFrom = async (m: Month, order: string, name: string, paper: string) => {
  draftOf(m, name, await m.press('accounts', 'erp_purchase_order', 'erp_bill_purchase_orders', order));
  await m.change('accounts', 'erp_purchase_bill', name, { supplier_bill_number: paper });
  const lines = await m.lines('accounts', 'erp_purchase_bill', name);
  expect(lines).toHaveLength(1);
  m.know(`${name}/1`, lines[0].id);
  return lines[0];
};
const postFrom = (m: Month, name: string) => m.tried('accounts', 'erp_purchase_bill', 'erp_post_purchase_bill', name);
/** *Calculate*, and the run to its end. */
const calculated = async (m: Month) => {
  const { run } = await m.press('production', 'erp_suggestion', 'erp_calculate_plan');
  return m.soon('the plan is calculated', async () => {
    const found = await m.only('production', 'erp_planning_run', { run_number: run });
    expect(found.status, found.why_it_failed).toBe('done');
    return found;
  });
};
/** The inspection that is open for an item, and its rows once it is started. */
const startInspection = async (m: Month, item: string, name: string, quantity: number) => {
  const inspection = await m.only('inspector', 'erp_inspection', { item: m.of(item), status: 'open' });
  expectOf(inspection, { quantity });
  m.know(name, inspection.id);
  await m.press('inspector', 'erp_inspection', 'erp_start_inspection', name);
  return (await m.rows('inspector', 'erp_inspection_check', { inspection: inspection.id })).sort((a, b) => a.position - b.position);
};
const finishInspection = (m: Month, name: string, rejected: Row = {}) => m.press('inspector', 'erp_inspection', 'erp_finish_inspection', name, rejected);
const enterPayment = async (m: Month, name: string, party: string, amount: number, lines: Row[]) => {
  const side = ['NORTH', 'SOUTH'].includes(party) ? 'customer' : 'supplier';
  await m.enter(name, 'accounts', `erp_${side}_payment`, { [side]: m.of(party), money_account: m.of('Bank'), amount });
  for (const [i, line] of lines.entries()) await m.enter(`${name}/${i + 1}`, 'accounts', `erp_${side}_payment_line`, { [`${side}_payment`]: m.of(name), ...line });
};
const itemOf = async (m: Month, side: 'receivable' | 'payable', document: string) => (await m.only('accounts', `erp_${side}`, { source_record: m.of(document) })).id as string;

/** The report *Stock Value on a Day*, as Accounts sees it. */
const askWorth = (m: Month, by: Person, day: string) =>
  m.ask(by, 'erp_value_ledger', { dimensions: ['item', 'item_code'], measures: ['value'], timeDimensions: [{ dimension: 'value_date', dateRange: ['2000-01-01', day] }] });
/** ⚠ The report adds up as floating numbers, and shows two decimals: a trace such as 6.599999999999994 is 6.60. */
const worthOn = async (m: Month, day: string): Promise<Worth> => {
  const answer = await askWorth(m, 'accounts', day);
  expect(answer.ok, answer.message).toBe(true);
  const items = (answer.data.rows as Row[]).map(({ item_code, value }) => [item_code, sum([Number(value)])] as const).filter(([, value]) => value !== 0);
  return { ...Object.fromEntries(items), All: sum(items.map(([, value]) => value)) };
};
/** *What the goods are worth*, at the end of this day and of every day before it. The job has seen everything. */
export const expectWorthThrough = async (m: Month, today: string) => {
  const days = Object.keys(FIGURES.worth).filter((day) => day <= today);
  expect(Object.fromEntries(await Promise.all(days.map(async (day) => [day, await worthOn(m, day)])))).toEqual(Object.fromEntries(days.map((day) => [day, FIGURES.worth[day]])));
};

const askMargins = (m: Month, by: Person, from: string, to: string) =>
  m.ask(by, 'erp_sales_margin', { dimensions: [], measures: ['amount', 'cost', 'margin', 'left_out'], timeDimensions: [{ dimension: 'margin_date', dateRange: [from, to] }] });
/** Of each bill line what it earned, in the order in which the bills are given. */
const marginsOf = async (m: Month, bills: string[]): Promise<Margin[]> => {
  const earned = new Map((await m.rows('accountsManager', 'erp_sales_margin')).map((row) => [row.sales_bill_line, row]));
  const lines = (await Promise.all(bills.map((bill) => m.lines('accountsManager', 'erp_sales_bill', bill)))).flat();
  return lines.map(({ id, item }) => {
    const row = earned.get(id) ?? expect.fail(`A line of ${item} has no margin`);
    expect(Boolean(row.cost_missing)).toBe(row.margin == null);
    return [id, Number(row.amount), number(row.cost), number(row.margin)];
  });
};
const BILLS_OF_MARCH = ['first bill of SO-1', 'second bill of SO-1', 'bill of SO-2', 'credit of SO-2'];
/** *What was earned*: each line, and together. */
const expectMarginsOfMarch = async (m: Month) => {
  expect((await marginsOf(m, BILLS_OF_MARCH)).map(([, ...amounts]) => amounts)).toEqual(FIGURES.margins.map(([, ...amounts]) => amounts));
  const { ok, message, data } = await askMargins(m, 'accountsManager', '2027-03-01', '2027-03-31');
  expect(ok, message).toBe(true);
  expect(['amount', 'cost', 'margin', 'left_out'].map((measure) => sum([Number(data.rows[0][measure])]))).toEqual(FIGURES.marginsOfMarch);
};
const amounts = (of: Record<string, unknown> = {}) => Object.fromEntries(Object.entries(of).map(([key, amount]) => [key, Number(amount)]));

/** *The month in figures, March*, as Accounts opens it from the closing. */
const expectMonthInFigures = async (m: Month) => {
  const { figures } = await m.press('accounts', 'erp_accounts_closing', 'erp_month_of_closing', 'closing of March');
  const side = ({ billed, taxes, opening, written_off, open }: Row) => ({
    billed: Number(billed), tax: sum(taxes.map(({ amount }: Row) => Number(amount))), opening: Number(opening),
    written_off: written_off.map(({ currency, ...reasons }: Row) => ({ currency, ...amounts(reasons) })), open: open.map(({ currency, owed, deposits }: Row) => ({ currency, owed: Number(owed), deposits: Number(deposits) })),
  });
  expect({
    currency: figures.currency, through: figures.through,
    stock: { start: Number(figures.stock.start), changes: amounts(figures.stock.changes), end: Number(figures.stock.end) },
    received_not_billed: Number(figures.received_not_billed), billed_not_here: Number(figures.billed_not_here), delivered_not_billed: amounts(figures.delivered_not_billed),
    customers: side(figures.customers), suppliers: side(figures.suppliers), credited_for_goods: Number(figures.suppliers.credited_for_goods), settled_outside: Number(figures.suppliers.settled_outside),
    money: figures.money.map(({ name, currency, received, paid }: Row) => ({ name, currency, received: Number(received), paid: Number(paid) })),
    ...(figures.outside_work_not_billed === undefined ? {} : { outside_work: [Number(figures.outside_work_not_billed), Number(figures.outside_work_not_received)] }),
  }).toEqual({
    currency: 'USD', through: '2027-03-31',
    stock: { start: 0, changes: FIGURES.changes, end: 80.25 },
    received_not_billed: 24, billed_not_here: 0, delivered_not_billed: { at_cost: 10.74, came_back: 0, at_price: 15 },
    customers: { billed: 3977, tax: 397.7, opening: 0, written_off: [], open: [{ currency: 'USD', owed: 3.2, deposits: 0 }] },
    suppliers: { billed: 488, tax: 48.8, opening: 0, written_off: [{ currency: 'USD', early_payment_discount: 6.01 }], open: [{ currency: 'USD', owed: 100.1, deposits: 0 }] },
    credited_for_goods: 0, settled_outside: 0,
    money: [{ name: 'Bank', currency: 'USD', received: 4371.5, paid: 430.69 }],
    ...(FIGURES.outsideWork && { outside_work: [FIGURES.outsideWork.receivedNotBilled, FIGURES.outsideWork.billedNotReceived] }),
  });
};

/** *The export*, which Accounts downloads and reads: every document and every match, and the cost journal. */
const expectExport = async (m: Month) => expectExportOf(await downloaded(m, 'export'), async (object, name, number_) => (await m.one('accounts', object, name))[number_]);
/** The same of the files as somebody has them, and of whoever knows the numbers of the documents. */
export const expectExportOf = async (sheets: Record<string, Row[]>, numberOf: (object: string, name: string, field: string) => Promise<string> | string) => {
  const documentOf = async (object: string, number_: string, names: string[]) => Promise.all(names.map((name) => numberOf(object, name, number_)));
  const [first, second, south, credit] = await documentOf('erp_sales_bill', 'bill_number', BILLS_OF_MARCH);
  const [tubes, tops, coating] = await documentOf('erp_purchase_bill', 'bill_number', ['bill of METALCO for TUBE', 'bill of MILL', 'bill of COATCO']);
  // The payment on the wrong name and its reversal are both left out (rule 90).
  const [deposit, ofNorth, ofSouth] = await documentOf('erp_customer_payment', 'payment_number', ['deposit of NORTH', 'payment of NORTH', 'payment of SOUTH']);
  const [toMetalco, toMill] = await documentOf('erp_supplier_payment', 'payment_number', ['payment to METALCO', 'payment to MILL']);
  const read = (sheet: string, columns: string[], ofNumbers: string[] = []) =>
    (sheets[sheet] ?? expect.fail(`There is no file of ${sheet}`)).map((row) => [...columns.map((column) => row[column]), ...ofNumbers.map((column) => Number(row[column] || 0))]);

  expect(read('customers', ['Code', 'Name', 'Payment Terms'])).toEqual([['NORTH', 'North', '30 days'], ['SOUTH', 'South', '30 days']]);
  expect(read('suppliers', ['Code', 'Name', 'Payment Terms'])).toEqual([['COATCO', 'Coatco', '30 days'], ['METALCO', 'Metalco', '14 days'], ['MILL', 'Mill', '30 days']]);
  const BILL = [['Document', 'Kind', 'Reference', 'Date', 'Due Date', 'Code', 'Currency'], ['Amount', 'Tax', 'Total']] as const;
  expect(read('sales_bills', [...BILL[0]], [...BILL[1]])).toEqual([
    [first, 'Bill', '', '2027-03-19', '2027-04-18', 'NORTH', 'USD', 1865, 186.5, 2051.5], [second, 'Bill', '', '2027-03-22', '2027-04-21', 'NORTH', 'USD', 1200, 120, 1320],
    [south, 'Bill', '', '2027-03-22', '2027-04-21', 'SOUTH', 'USD', 1216, 121.6, 1337.6], [credit, 'Credit', '', '2027-03-24', '', 'SOUTH', 'USD', 304, 30.4, 334.4],
  ]);
  expect(read('purchase_bills', [...BILL[0]], [...BILL[1]])).toEqual([
    [tubes, 'Bill', 'M-1001', '2027-03-10', '2027-03-24', 'METALCO', 'USD', 124, 12.4, 136.4], [tops, 'Bill', 'W-77', '2027-03-15', '2027-04-14', 'MILL', 'USD', 273, 27.3, 300.3],
    [coating, 'Bill', 'C-500', '2027-03-22', '2027-04-21', 'COATCO', 'USD', 91, 9.1, 100.1],
  ]);
  const TAX = [['Document', 'Tax Rate'], ['Percentage', 'Amount', 'Tax']] as const;
  expect(read('sales_bill_taxes', [...TAX[0]], [...TAX[1]])).toEqual([[first, 1865, 186.5], [second, 1200, 120], [south, 1216, 121.6], [credit, 304, 30.4]].map(([document, ...of]) => [document, '10 percent', 10, ...of]));
  expect(read('purchase_bill_taxes', [...TAX[0]], [...TAX[1]])).toEqual([[tubes, 124, 12.4], [tops, 273, 27.3], [coating, 91, 9.1]].map(([document, ...of]) => [document, '10 percent', 10, ...of]));
  const LINE = [['Document', 'Item', 'Category', 'Unit', 'Account'], ['Quantity', 'Price', 'Discount in Percent', 'Amount']] as const;
  expect(read('sales_bill_lines', [...LINE[0]], [...LINE[1]])).toEqual([
    [first, 'DESK', '', PIECE, '', 6, 300, 0, 1800], [first, 'SCREW', '', BOX, '', 1, 15, 0, 15], [first, 'DELIVERY', '', PIECE, '', 1, 50, 0, 50], [second, 'DESK', '', PIECE, '', 4, 300, 0, 1200],
    [south, 'DESK', '', PIECE, '', 4, 320, 5, 1216], [credit, 'DESK', '', PIECE, '', 1, 320, 5, 304],
  ]);
  expect(read('purchase_bill_lines', [...LINE[0]], [...LINE[1]])).toEqual([
    [tubes, 'TUBE', '', METRE, ACCOUNTS.cost_of_goods_account, 40, 3.1, 0, 124], [tops, 'TOP', '', PIECE, ACCOUNTS.cost_of_goods_account, 13, 20, 0, 260], [tops, '', 'Freight', '', FREIGHT_ACCOUNT, 1, 13, 0, 13],
    [coating, 'COATING', '', PIECE, ACCOUNTS.production_account, 14, 6.5, 0, 91],
  ]);
  const PAYMENT = ['Document', 'Kind', 'Date', 'Code', 'Account', 'Currency'];
  expect(read('customer_payments', PAYMENT, ['Amount'])).toEqual([
    [deposit, 'Received', '2027-03-03', 'NORTH', BANK_ACCOUNT, 'USD', 1011.45], [ofNorth, 'Received', '2027-03-24', 'NORTH', BANK_ACCOUNT, 'USD', 2360.05], [ofSouth, 'Received', '2027-03-24', 'SOUTH', BANK_ACCOUNT, 'USD', 1000],
  ]);
  expect(read('supplier_payments', PAYMENT, ['Amount'])).toEqual([[toMetalco, 'Paid', '2027-03-24', 'METALCO', BANK_ACCOUNT, 'USD', 136.4], [toMill, 'Paid', '2027-03-24', 'MILL', BANK_ACCOUNT, 'USD', 294.29]]);
  const inOrder = (rows: unknown[][]) => rows.map((row) => row.join(' | ')).sort();
  expect(inOrder(read('matches', ['Kind', 'Date', 'Code', 'Document', 'Settled With', 'What That Is', 'Reason'], ['Amount']))).toEqual(inOrder([
    ['Match', '2027-03-19', 'NORTH', first, deposit, 'Deposit', '', 1011.45], ['Match', '2027-03-24', 'NORTH', first, ofNorth, 'Payment', '', 1040.05], ['Match', '2027-03-24', 'NORTH', second, ofNorth, 'Payment', '', 1320],
    ['Match', '2027-03-24', 'SOUTH', south, ofSouth, 'Payment', '', 1000], ['Match', '2027-03-24', 'SOUTH', south, credit, 'Credit', '', 334.4], ['Match', '2027-03-24', 'METALCO', tubes, toMetalco, 'Payment', '', 136.4],
    ['Match', '2027-03-24', 'MILL', tops, toMill, 'Payment', '', 294.29], ['Write-Off', '2027-03-24', 'MILL', tops, '', '', 'Early Payment Discount', 6.01],
  ]));

  const journal = sheets.cost_journal ?? expect.fail('There is no cost journal');
  expect(new Set(journal.map((row) => `${row.Document} of ${row.Date}`)).size).toBe(1);
  expect(journal.every((row) => row.Date === '2027-03-31' && row.Currency === 'USD')).toBe(true);
  expect(Object.fromEntries(journal.map((row) => [row.Account, sum([Number(row.Debit || 0), -Number(row.Credit || 0)])]))).toEqual(FIGURES.journal);
  expect(journal).toHaveLength(Object.keys(FIGURES.journal).length);
  expect(['Debit', 'Credit'].map((side) => sum(journal.map((row) => Number(row[side] || 0))))).toEqual([FIGURES.journalSum, FIGURES.journalSum]);
  // With the bills for TUBE and TOP, 384.00, cost of goods stands at the cost of what was billed to customers.
  const billed = sum(sheets.purchase_bill_lines.filter((row) => row.Account === ACCOUNTS.cost_of_goods_account).map((row) => Number(row.Amount)));
  expect([billed, sum([billed, FIGURES.journal[ACCOUNTS.cost_of_goods_account]])]).toEqual([384, FIGURES.marginsOfMarch[1]]);

  // What QuickBooks takes in of the same documents, and what is left to enter by hand there.
  expect(read('quickbooks_invoices', ['*InvoiceNo', '*Customer', 'Item(Product/Service)'], ['ItemQuantity', '*ItemAmount'])).toEqual([
    [first, 'North', 'DESK', 6, 1800], [first, 'North', 'SCREW', 1, 15], [first, 'North', 'DELIVERY', 1, 50], [second, 'North', 'DESK', 4, 1200], [south, 'South', 'DESK', 4, 1216],
  ]);
  // 1 credit, 5 payments, 3 bills from suppliers, 7 matches and 1 write-off.
  expect(sheets.quickbooks_by_hand).toHaveLength(17);
};

// ---- The days ----

const MONDAY_1: Step[] = [
  {
    id: 'CT-01', what: 'opening stock', async does(m) {
      await m.enter('opening stock', 'stockManager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: m.of('MAIN') });
      await m.enter('opening stock/1', 'stockManager', 'erp_stock_movement_line', { stock_movement: m.of('opening stock'), item: m.of('SCREW'), quantity: 1000, unit_cost: 0.05 });
      await m.enter('opening stock/2', 'stockManager', 'erp_stock_movement_line', { stock_movement: m.of('opening stock'), item: m.of('TOP'), quantity: 2, unit_cost: 18 });
      await m.press('stockManager', 'erp_stock_movement', 'erp_post_movement', 'opening stock');
      await expectStock(m, 'SCREW', 1000);
      await expectStock(m, 'TOP', 2);
      await m.costsAreWorkedOut();
      expect((await worthOn(m, '2027-03-01')).All).toBe(86);
      await m.mayNot('stockClerk', 'PERMISSION_DENIED', () => askWorth(m, 'stockClerk', '2027-03-01'));
    },
  },
  {
    id: 'CT-02', what: 'an order with a deposit', async does(m) {
      await m.enter('SO-1', 'sales', 'erp_sales_order', { customer: m.of('NORTH'), warehouse: m.of('MAIN'), deposit_percent: 30 });
      for (const line of [
        { item: m.of('DESK'), quantity: 10, price: 300, promised_on: '2027-03-19' }, { item: m.of('SCREW'), quantity: 1, unit: BOX, price: 15 }, { item: m.of('DELIVERY'), quantity: 1, price: 50 },
      ]) await m.enter(`SO-1, ${line.price}`, 'sales', 'erp_sales_order_line', { sales_order: m.of('SO-1'), ...line });
      await m.press('sales', 'erp_sales_order', 'erp_confirm_sales_order', 'SO-1');
      expectOf(await m.one('sales', 'erp_sales_order', 'SO-1'), { status: 'confirmed', total: 3065, tax: 306.5, total_with_tax: 3371.5, deposit_amount: 1011.45 });
      expect((await orderLines(m, 'sales', 'sales', 'SO-1')).map((line) => [number(line.amount), Number(line.reserved_quantity ?? 0), number(line.open_quantity)])).toEqual([[3000, 0, 10], [15, 200, 200], [50, 0, 1]]);
    },
  },
  {
    id: 'CT-03', what: 'an order with a discount', async does(m) {
      await m.enter('SO-2', 'sales', 'erp_sales_order', { customer: m.of('SOUTH'), warehouse: m.of('MAIN') });
      await m.enter('SO-2/1', 'sales', 'erp_sales_order_line', { sales_order: m.of('SO-2'), item: m.of('DESK'), quantity: 4, price: 320, discount: 5, promised_on: '2027-03-22' });
      await m.press('sales', 'erp_sales_order', 'erp_confirm_sales_order', 'SO-2');
      expectOf(await m.one('sales', 'erp_sales_order', 'SO-2'), { status: 'confirmed', total: 1216, tax: 121.6, total_with_tax: 1337.6 });
    },
  },
  {
    id: 'CT-04', what: 'the plan', async does(m) {
      const run = await calculated(m);
      expectOf(run, { suggestions: 4, messages: 0, not_planned: 0 });
      const suggestions = (await m.rows('production', 'erp_suggestion', { status: 'open' })).sort((a, b) => (a.item_code < b.item_code ? -1 : 1));
      for (const { id, item_code } of suggestions) m.know(`suggestion of ${item_code}`, id);
      expect(suggestions.map((row) => [row.kind, row.item_code, number(row.quantity), dayOf(row.needed_on), dayOf(row.start_on), Number(row.late_by ?? 0), row.waits_for ?? null, row.supplier_name ?? null])).toEqual([
        ['make', 'DESK', 15, '2027-03-19', '2027-03-15', 0, null, null],
        ['make', 'FRAME', 15, '2027-03-15', '2027-03-08', 0, null, null],
        ['order', 'TOP', 13, '2027-03-15', '2027-03-10', 0, null, 'Mill'],
        ['order', 'TUBE', 40, '2027-03-08', '2027-03-05', 0, null, 'Metalco'],
      ]);
      expect(await m.rows('sales', 'erp_plan_late_line')).toEqual([]);
      expect(await m.rows('production', 'erp_plan_message')).toEqual([]);
      const planned = await m.rows('production', 'erp_plan_item');
      expect(planned.map(({ item_code, problem }) => [item_code, problem ?? null]).sort()).toEqual([['DESK', null], ['FRAME', null], ['TOP', null], ['TUBE', null]]);
    },
  },
  {
    id: 'CT-05', what: 'Order on the suggestions', async does(m) {
      const { made } = await m.pressTicked('purchasing', 'erp_suggestion', 'erp_order_suggestions', ['suggestion of TOP', 'suggestion of TUBE']);
      expect(made).toHaveLength(2);
      for (const [name, supplier, item, unit, quantity, expected_on, total] of [
        ['order to MILL', 'MILL', 'TOP', PIECE, 13, '2027-03-15', 260], ['order to METALCO', 'METALCO', 'TUBE', METRE, 40, '2027-03-08', 120],
      ] as const) {
        const order = await m.only('purchasing', 'erp_purchase_order', { supplier: m.of(supplier) });
        m.know(name, order.id);
        expectOf(order, { status: 'draft', total });
        const [line, ...others] = await orderLines(m, 'purchasing', 'purchase', name);
        expect(others).toEqual([]);
        expectOf(line, { item: m.of(item), unit, quantity, expected_on });
      }
    },
  },
  {
    id: 'CT-06', what: 'Make on the suggestions', async does(m) {
      const { made } = await m.pressTicked('production', 'erp_suggestion', 'erp_make_suggestions', ['suggestion of DESK', 'suggestion of FRAME']);
      expect(made).toHaveLength(2);
      for (const [product, start_on, due_on] of [['FRAME', '2027-03-08', '2027-03-15'], ['DESK', '2027-03-15', '2027-03-19']] as const) {
        const order = await m.only('production', 'erp_work_order', { product: m.of(product) });
        m.know(`work order of ${product}`, order.id);
        expectOf(order, { status: 'draft', quantity: 15, start_on, due_on });
      }
    },
  },
];

const WEDNESDAY_3: Step[] = [
  {
    id: 'CT-07', what: 'the deposit is paid', async does(m) {
      await enterPayment(m, 'deposit of NORTH', 'NORTH', 1011.45, [{ order: m.of('SO-1'), amount: 1011.45 }]);
      await m.press('accounts', 'erp_customer_payment', 'erp_post_customer_payment', 'deposit of NORTH');
      await expectOwed(m, 'receivable', 'deposit of NORTH', { kind: 'deposit', order: m.of('SO-1'), amount: -1011.45, open_amount: -1011.45 });
    },
  },
  {
    id: 'CT-08', what: 'both purchase orders are confirmed', async does(m) {
      const confirm = (by: Person, order: string) => m.tried(by, 'erp_purchase_order', 'erp_confirm_purchase_order', order);
      for (const order of ['order to MILL', 'order to METALCO']) {
        await m.mayNot('production', 'RESOURCE_NOT_FOUND', () => confirm('production', order));
        expect(await confirm('purchasing', order)).toMatchObject({ ok: true });
        expectOf(await m.one('purchasing', 'erp_purchase_order', order), { status: 'confirmed' });
      }
    },
  },
  {
    id: 'CT-09', what: 'the screws leave ahead', async does(m) {
      const lines = await deliver(m, 'sales', 'SO-1', 'delivery of the screws');
      expect(lines.map(({ order_line, quantity, unit }) => [order_line, number(quantity), unit])).toEqual([[m.of('SO-1/2'), 1, BOX], [m.of('SO-1/3'), 1, PIECE]]);
      // Sales posts a delivery of services alone, and this one has goods.
      await m.mayNot('sales', 'GOODS_ON_DELIVERY', () => m.tried('sales', 'erp_delivery', 'erp_post_delivery', 'delivery of the screws'));
      await postDelivery(m, 'delivery of the screws');
      await expectStock(m, 'SCREW', 800);
      expect((await orderLines(m, 'stockClerk', 'sales', 'SO-1')).map(({ open_quantity }) => number(open_quantity))).toEqual([10, 0, 0]);
    },
  },
];

const MONDAY_8: Step[] = [
  {
    id: 'CT-10', what: 'the tubes come', async does(m) {
      expectOf(await receive(m, 'order to METALCO', 'receipt of TUBE'), { quantity: 40, unit: METRE });
      await m.enter('T1', 'stockClerk', 'erp_batch', { item: m.of('TUBE'), batch_number: 'T1' });
      await m.change('stockClerk', 'erp_purchase_receipt_line', 'receipt of TUBE/1', { batch: m.of('T1') });
      await postReceipt(m, 'receipt of TUBE');
      await expectStock(m, 'TUBE', 40);
    },
  },
  {
    id: 'CT-11', what: 'the frames are released', async does(m) {
      // It names an outcome when something is short.
      expect((await m.press('production', 'erp_work_order', 'erp_release_work_order', 'work order of FRAME')).outcome).toBeUndefined();
      expectOf(await m.one('production', 'erp_work_order', 'work order of FRAME'), { status: 'released', quantity: 15 });
      expectOf(await material(m, 'production', 'work order of FRAME', 'TUBE'), { required_quantity: 37.8, reserved_quantity: 37.8 });
      expectOf(await operation(m, 'production', 'work order of FRAME', 10), { name: 'Weld', planned_minutes: 100 });
    },
  },
  {
    id: 'CT-12', what: 'the tubes are issued', async does(m) {
      const { id } = await m.press('production', 'erp_work_order', 'erp_issue_materials', 'work order of FRAME');
      m.know('issue of TUBE', id);
      const [line, ...others] = await m.lines('stockClerk', 'erp_material_issue', 'issue of TUBE');
      expect(others).toEqual([]);
      expectOf(line, { item: m.of('TUBE'), quantity: 37.8, batch: null });
      await m.change('stockClerk', 'erp_material_issue_line', line.id, { batch: m.of('T1') });
      await m.press('stockClerk', 'erp_material_issue', 'erp_post_material_issue', 'issue of TUBE');
      await expectStock(m, 'TUBE', 2.2);
      expectOf(await material(m, 'production', 'work order of FRAME', 'TUBE'), { issued_quantity: 37.8 });
    },
  },
];

const WEDNESDAY_10: Step[] = [
  {
    id: 'CT-13', what: 'welding', async does(m) {
      const weld = await operation(m, 'shopFloor', 'work order of FRAME', 10);
      await m.press('shopFloor', 'erp_work_order_operation', 'erp_report_operation', weld.id, { good_quantity: 15, scrapped_quantity: 1, scrap_reason: 'work', minutes: 105 });
      expectOf(await operation(m, 'shopFloor', 'work order of FRAME', 10), { good_quantity: 15, scrapped_quantity: 1, minutes_reported: 105 });
      const coat = await operation(m, 'production', 'work order of FRAME', 20);
      expectOf(coat, { name: 'Coat', ready_quantity: 15, to_order_quantity: 15 });
      m.know('Coat', coat.id);
    },
  },
  {
    id: 'CT-14', what: 'the coating is ordered', async does(m) {
      const { made } = await m.pressTicked('purchasing', 'erp_work_order_operation', 'erp_order_outside_work', ['Coat']);
      expect(made).toHaveLength(1);
      const order = await m.only('purchasing', 'erp_purchase_order', { supplier: m.of('COATCO') });
      m.know('order to COATCO', order.id);
      const [line, ...others] = await orderLines(m, 'purchasing', 'purchase', 'order to COATCO');
      expect(others).toEqual([]);
      expectOf(line, { item: m.of('COATING'), quantity: 15, price: 6, amount: 90 });
      await m.press('purchasing', 'erp_purchase_order', 'erp_confirm_purchase_order', 'order to COATCO');
      expectOf(await m.one('purchasing', 'erp_purchase_order', 'order to COATCO'), { status: 'confirmed', total: 90 });
    },
  },
  {
    id: 'CT-15', what: 'the frames are sent', async does(m) {
      const { id } = await m.press('production', 'erp_work_order_operation', 'erp_send_outside_work', 'Coat');
      m.know('frames to COATCO', id);
      expectOf(await m.one('stockClerk', 'erp_material_issue', 'frames to COATCO'), { status: 'draft', pieces_quantity: 15, supplier_name: 'Coatco' });
      expect(await m.lines('stockClerk', 'erp_material_issue', 'frames to COATCO')).toEqual([]);
      await m.press('stockClerk', 'erp_material_issue', 'erp_post_material_issue', 'frames to COATCO');
      expectOf(await m.one('production', 'erp_work_order_operation', 'Coat'), { sent_quantity: 15, at_supplier_quantity: 15 });
    },
  },
  {
    id: 'CT-16', what: 'the tops come', async does(m) {
      expectOf(await receive(m, 'order to MILL', 'first receipt of TOP'), { quantity: 13 });
      await postReceipt(m, 'first receipt of TOP');
      await expectStock(m, 'TOP', 15, { waiting: 13 });
    },
  },
  {
    id: 'CT-17', what: 'two tops are bad', async does(m) {
      const rows = await startInspection(m, 'TOP', 'inspection of the first tops', 13);
      expect(rows.map(({ what, kind }) => [what, kind])).toEqual([['Thickness', 'measured'], ['Thickness', 'measured'], ['Thickness', 'measured'], ['No scratches', 'yes_or_no']]);
      const found = [{ value: 25 }, { value: 25.5 }, { value: 24.4, note: 'Too thin' }, { result: 'not_ok', note: 'Scratched' }];
      for (const [i, values] of found.entries()) await m.change('inspector', 'erp_inspection_check', rows[i].id, values);
      const checked = (await m.rows('inspector', 'erp_inspection_check', { inspection: m.of('inspection of the first tops') })).sort((a, b) => a.position - b.position);
      expect(checked.map(({ result }) => result)).toEqual(['ok', 'ok', 'not_ok', 'not_ok']);
      const rejected = { rejected: 2, reason: 'material', what_is_wrong: 'Too thin and scratched' };
      await m.mayNot('stockClerk', 'PERMISSION_DENIED', () => m.tried('stockClerk', 'erp_inspection', 'erp_finish_inspection', 'inspection of the first tops', rejected));
      await finishInspection(m, 'inspection of the first tops', rejected);
      expectOf(await m.one('inspector', 'erp_inspection', 'inspection of the first tops'), { status: 'done', accepted_quantity: 11, rejected_quantity: 2 });
      await expectStock(m, 'TOP', 15, { held: 2 });
    },
  },
  {
    id: 'CT-18', what: 'the bad tops go back', async does(m) {
      const hold = await m.only('qualityManager', 'erp_hold', { item: m.of('TOP') });
      expectOf(hold, { status: 'open', left_quantity: 2, reason: 'material' });
      m.know('hold of TOP', hold.id);
      const decide = (by: Person) => m.tried(by, 'erp_hold', 'erp_held_goods_return_to_supplier', 'hold of TOP', { replacement: true });
      await m.mayNot('inspector', 'PERMISSION_DENIED', () => decide('inspector'));
      expect(await decide('qualityManager')).toMatchObject({ ok: true });
      const back = await m.only('stockClerk', 'erp_purchase_receipt', { kind: 'return' });
      m.know('return of TOP', back.id);
      expect((await m.lines('stockClerk', 'erp_purchase_receipt', 'return of TOP')).map(({ quantity, replacement_wanted }) => [number(quantity), replacement_wanted])).toEqual([[2, true]]);
      await postReceipt(m, 'return of TOP');
      await expectStock(m, 'TOP', 13);
      expectOf(await m.one('stockClerk', 'erp_purchase_order_line', 'order to MILL/1'), { delivered_quantity: 13, returned_quantity: 2, open_quantity: 2 });
      expectOf(await m.one('qualityManager', 'erp_hold', 'hold of TOP'), { status: 'decided', left_quantity: 0 });
    },
  },
  {
    id: 'CT-19', what: 'a dearer bill for the tubes', async does(m) {
      const bill = 'bill of METALCO for TUBE';
      expectOf(await billFrom(m, 'order to METALCO', bill, 'M-1001'), { quantity: 40, price: 3 });
      await m.change('accounts', 'erp_purchase_bill_line', `${bill}/1`, { price: 3.1 });
      await m.change('accounts', 'erp_purchase_bill', bill, { total_on_paper: 136.4 });
      expectSums(await m.one('accounts', 'erp_purchase_bill', bill), 124, 12.4, 136.4);
      await m.refused('DIFFERENCE_NOT_ACCEPTED', /Accept Difference/, postFrom(m, bill));
      await m.press('purchasing', 'erp_purchase_bill', 'erp_accept_difference', bill);
      expect(await postFrom(m, bill)).toMatchObject({ ok: true });
      await expectOwed(m, 'payable', bill, { amount: 136.4, open_amount: 136.4, due_date: '2027-03-24' });
      await m.costsAreWorkedOut();
      // 6.82 for 2.2 metres.
      expectOf(await m.only('accounts', 'erp_item_cost', { item: m.of('TUBE') }), { average: 3.1 });
    },
  },
];

const MONDAY_15: Step[] = [
  {
    id: 'CT-20', what: 'the frames come back', async does(m) {
      expectOf(await receive(m, 'order to COATCO', 'receipt of the frames'), { quantity: 15 });
      await m.change('stockClerk', 'erp_purchase_receipt_line', 'receipt of the frames/1', { quantity: 14, scrapped_quantity: 1, scrap_reason: 'work' });
      await postReceipt(m, 'receipt of the frames');
      expectOf(await m.one('production', 'erp_work_order_operation', 'Coat'), { good_quantity: 14, scrapped_quantity: 1, at_supplier_quantity: 0 });
      await expectStock(m, 'FRAME', 14);
      expectOf(await m.one('stockClerk', 'erp_purchase_order_line', 'order to COATCO/1'), { delivered_quantity: 14, open_quantity: 1 });
    },
  },
  {
    id: 'CT-21', what: 'tubes come back from the workshop', async does(m) {
      const { id } = await m.press('production', 'erp_work_order', 'erp_return_materials', 'work order of FRAME');
      m.know('return of TUBE', id);
      const [line, ...others] = await m.lines('production', 'erp_material_issue', 'return of TUBE');
      expect(others).toEqual([]);
      expectOf(line, { quantity: 37.8, batch: m.of('T1') });
      await m.change('production', 'erp_material_issue_line', line.id, { quantity: 1.8 });
      await m.press('stockClerk', 'erp_material_issue', 'erp_post_material_issue', 'return of TUBE');
      await expectStock(m, 'TUBE', 4);
      expectOf(await material(m, 'production', 'work order of FRAME', 'TUBE'), { used_quantity: 36 });
    },
  },
  {
    id: 'CT-22', what: 'the frames are finished', async does(m) {
      const { purchase_orders } = await m.press('production', 'erp_work_order', 'erp_finish_work_order', 'work order of FRAME');
      const { order_number } = await m.one('purchasing', 'erp_purchase_order', 'order to COATCO');
      expect(purchase_orders).toBe(order_number);
      expectOf(await m.one('production', 'erp_work_order', 'work order of FRAME'), { status: 'finished', made_quantity: 14 });
    },
  },
  {
    id: 'CT-23', what: "COATCO's order is closed", async does(m) {
      await m.press('purchasing', 'erp_purchase_order', 'erp_close_purchase_order', 'order to COATCO');
      expectOf(await m.one('purchasing', 'erp_purchase_order', 'order to COATCO'), { status: 'closed' });
      expectOf(await m.one('purchasing', 'erp_purchase_order_line', 'order to COATCO/1'), { open_quantity: 0 });
    },
  },
  {
    id: 'CT-24', what: 'the two tops are replaced', async does(m) {
      expectOf(await receive(m, 'order to MILL', 'second receipt of TOP'), { quantity: 2 });
      await postReceipt(m, 'second receipt of TOP');
      await expectStock(m, 'TOP', 15, { waiting: 2 });
      const rows = await startInspection(m, 'TOP', 'inspection of the second tops', 2);
      // Two pieces came, so there are two to measure and not three (rule 205).
      expect(rows.map(({ kind }) => kind)).toEqual(['measured', 'measured', 'yes_or_no']);
      for (const { id, kind } of rows) await m.change('inspector', 'erp_inspection_check', id, kind === 'measured' ? { value: 25 } : { result: 'ok' });
      await finishInspection(m, 'inspection of the second tops');
      await expectStock(m, 'TOP', 15);
      expectOf(await m.one('stockClerk', 'erp_purchase_order_line', 'order to MILL/1'), { delivered_quantity: 15, returned_quantity: 2, open_quantity: 0 });
    },
  },
  {
    id: 'CT-25', what: 'the tops are billed with freight, which is spread', async does(m) {
      const bill = 'bill of MILL';
      expectOf(await billFrom(m, 'order to MILL', bill, 'W-77'), { quantity: 13, price: 20, amount: 260 });
      await m.enter('freight', 'accounts', 'erp_purchase_bill_line', { purchase_bill: m.of(bill), category: m.of('Freight'), quantity: 1, price: 13, tax_rate: m.of('10 %') });
      await m.change('accounts', 'erp_purchase_bill', bill, { total_on_paper: 300.3 });
      expectSums(await m.one('accounts', 'erp_purchase_bill', bill), 273, 27.3, 300.3);
      expect(await postFrom(m, bill)).toMatchObject({ ok: true });
      await expectOwed(m, 'payable', bill, { amount: 300.3, open_amount: 300.3, due_date: '2027-04-14' });

      await m.enter('spread freight', 'accounts', 'erp_cost_entry', { kind: 'added_cost', amount: 13, spread: 'by_value', purchase_bill_line: m.of('freight') });
      for (const [i, receipt] of ['first receipt of TOP/1', 'second receipt of TOP/1'].entries())
        await m.enter(`spread freight/${i + 1}`, 'accounts', 'erp_cost_entry_line', { cost_entry: m.of('spread freight'), receipt_line: m.of(receipt) });
      await m.press('accounts', 'erp_cost_entry', 'erp_post_cost_entry', 'spread freight');
      expectOf(await m.one('accounts', 'erp_cost_entry', 'spread freight'), { status: 'posted', entry_date: '2027-03-15' });
      expect((await m.lines('accounts', 'erp_cost_entry', 'spread freight')).map(({ share }) => number(share))).toEqual([11, 2]);
    },
  },
  {
    id: 'CT-26', what: 'fourteen desks instead of fifteen', async does(m) {
      await m.change('production', 'erp_work_order', 'work order of DESK', { quantity: 14 });
      expectOf(await calculated(m), { suggestions: 0, messages: 0, not_planned: 0 });
      expect(await m.rows('production', 'erp_suggestion', { status: 'open' })).toEqual([]);
      expect(await m.rows('production', 'erp_plan_message')).toEqual([]);
    },
  },
  {
    id: 'CT-27', what: 'the desks are released', async does(m) {
      expect((await m.press('production', 'erp_work_order', 'erp_release_work_order', 'work order of DESK')).outcome).toBeUndefined();
      for (const [item, quantity] of [['FRAME', 14], ['TOP', 14], ['SCREW', 118]] as const)
        expectOf(await material(m, 'production', 'work order of DESK', item), { required_quantity: quantity, reserved_quantity: quantity }, item);
      const assemble = await operation(m, 'production', 'work order of DESK', 10);
      expectOf(assemble, { name: 'Assemble', planned_minutes: 440 });
      m.know('Assemble', assemble.id);
    },
  },
];

/** What the desks have taken so far. */
const expectTaken = async (m: Month, taken: Record<string, number>) => {
  for (const [item, quantity] of Object.entries(taken)) expectOf(await material(m, 'production', 'work order of DESK', item), { taken_quantity: quantity }, item);
};
const WEDNESDAY_17: Step[] = [
  {
    id: 'CT-28', what: 'ten desks', async does(m) {
      await m.press('shopFloor', 'erp_work_order_operation', 'erp_report_operation', 'Assemble', { good_quantity: 10, minutes: 320 });
      await expectTaken(m, { FRAME: 10, TOP: 10, SCREW: 85 });
      await expectStock(m, 'FRAME', 4);
      await expectStock(m, 'TOP', 5);
      await expectStock(m, 'SCREW', 715);
      await expectStock(m, 'DESK', 0);
      expectOf(await m.one('shopFloor', 'erp_work_order_operation', 'Assemble'), { good_quantity: 10, minutes_reported: 320, to_inspect_quantity: 10, held_quantity: 0 });
    },
  },
  {
    id: 'CT-29', what: 'one desk is bad', async does(m) {
      await startInspection(m, 'DESK', 'inspection of ten desks', 10);
      await finishInspection(m, 'inspection of ten desks', { rejected: 1, reason: 'work', what_is_wrong: 'A leg is loose' });
      await expectStock(m, 'DESK', 9);
      expectOf(await m.one('inspector', 'erp_work_order_operation', 'Assemble'), { to_inspect_quantity: 0, held_quantity: 1 });
    },
  },
  {
    id: 'CT-30', what: 'it is repaired and inspected again', async does(m) {
      m.know('hold of a desk', (await m.only('qualityManager', 'erp_hold', { item: m.of('DESK'), status: 'open' })).id);
      await m.press('qualityManager', 'erp_hold', 'erp_held_goods_inspect_again', 'hold of a desk', { note: 'The leg was glued' });
      await startInspection(m, 'DESK', 'inspection of the repaired desk', 1);
      await finishInspection(m, 'inspection of the repaired desk');
      await expectStock(m, 'DESK', 10);
      expectOf(await m.one('inspector', 'erp_work_order_operation', 'Assemble'), { to_inspect_quantity: 0, held_quantity: 0 });
    },
  },
  {
    id: 'CT-31', what: 'four more desks', async does(m) {
      await m.press('shopFloor', 'erp_work_order_operation', 'erp_report_operation', 'Assemble', { good_quantity: 4, minutes: 115 });
      expectOf(await m.one('shopFloor', 'erp_work_order_operation', 'Assemble'), { good_quantity: 14, minutes_reported: 435 });
      await startInspection(m, 'DESK', 'inspection of four desks', 4);
      await finishInspection(m, 'inspection of four desks');
      await expectTaken(m, { FRAME: 14, TOP: 14, SCREW: 118 });
      for (const [item, quantity] of [['DESK', 14], ['FRAME', 0], ['TOP', 1], ['SCREW', 682]] as const) await expectStock(m, item, quantity);
    },
  },
  {
    id: 'CT-32', what: 'the desks are finished', async does(m) {
      expect(await m.press('production', 'erp_work_order', 'erp_finish_work_order', 'work order of DESK')).not.toHaveProperty('outcome');
      expectOf(await m.one('production', 'erp_work_order', 'work order of DESK'), { status: 'finished', made_quantity: 14 });
      await reserved(m, 'SO-1/1', 10);
      await reserved(m, 'SO-2/1', 4);
    },
  },
];

const FRIDAY_19: Step[] = [
  {
    id: 'CT-33', what: 'a delivery that nobody has loaded', async does(m) {
      expect((await deliver(m, 'stockClerk', 'SO-2', 'wrong delivery')).map(({ quantity }) => number(quantity))).toEqual([4]);
      await postDelivery(m, 'wrong delivery');
      await expectStock(m, 'DESK', 10);
      const reverse = (by: Person) => m.tried(by, 'erp_delivery', 'erp_reverse_delivery', 'wrong delivery');
      await m.mayNot('stockClerk', 'PERMISSION_DENIED', () => reverse('stockClerk'));
      expect(await reverse('stockManager')).toMatchObject({ ok: true });
      await expectStock(m, 'DESK', 14);
      expectOf(await m.one('stockClerk', 'erp_sales_order_line', 'SO-2/1'), { delivered_quantity: 0, open_quantity: 4 });
      // Reversing gives nothing back that was reserved (rule 40), and the job does (rule 43).
      await reserved(m, 'SO-2/1', 4);
    },
  },
  {
    id: 'CT-34', what: 'the first six desks', async does(m) {
      expect((await deliver(m, 'stockClerk', 'SO-1', 'first delivery of desks')).map(({ quantity }) => number(quantity))).toEqual([10]);
      await m.change('stockClerk', 'erp_delivery_line', 'first delivery of desks/1', { quantity: 6 });
      await postDelivery(m, 'first delivery of desks');
      await expectStock(m, 'DESK', 8);
      expectOf(await m.one('stockClerk', 'erp_sales_order_line', 'SO-1/1'), { delivered_quantity: 6, open_quantity: 4 });
    },
  },
  {
    id: 'CT-35', what: 'the bill that uses the deposit', async does(m) {
      const bill = 'first bill of SO-1';
      draftOf(m, bill, await m.press('accounts', 'erp_sales_order', 'erp_bill_sales_orders', 'SO-1'));
      expectOf(await m.one('accounts', 'erp_sales_bill', bill), { status: 'draft', use_deposits: true });
      const post = (by: Person) => m.tried(by, 'erp_sales_bill', 'erp_post_sales_bill', bill);
      await m.mayNot('purchasing', 'PERMISSION_DENIED', () => post('purchasing'));
      expect(await post('accounts')).toMatchObject({ ok: true });
      expect((await m.lines('accounts', 'erp_sales_bill', bill)).map(({ item, quantity, unit, amount }) => [item, number(quantity), unit, number(amount)])).toEqual([
        [m.of('DESK'), 6, PIECE, 1800], [m.of('SCREW'), 1, BOX, 15], [m.of('DELIVERY'), 1, PIECE, 50],
      ]);
      expectSums(await m.one('accounts', 'erp_sales_bill', bill), 1865, 186.5, 2051.5);
      await expectOwed(m, 'receivable', 'deposit of NORTH', { open_amount: 0 });
      await expectOwed(m, 'receivable', bill, { amount: 2051.5, open_amount: 1040.05, due_date: '2027-04-18' });
    },
  },
];

const MONDAY_22: Step[] = [
  {
    id: 'CT-36', what: 'the other desks', async does(m) {
      for (const [order, name] of [['SO-1', 'second delivery of desks'], ['SO-2', 'delivery to SOUTH']] as const) {
        expect((await deliver(m, 'stockClerk', order, name)).map(({ quantity }) => number(quantity))).toEqual([4]);
        await postDelivery(m, name);
      }
      await expectStock(m, 'DESK', 0);
      for (const order of ['SO-1', 'SO-2']) {
        expectOf(await m.one('stockClerk', 'erp_sales_order', order), { delivered: 'all' });
        expect((await orderLines(m, 'stockClerk', 'sales', order)).map(({ open_quantity }) => number(open_quantity)).filter(Boolean)).toEqual([]);
      }
    },
  },
  {
    id: 'CT-37', what: 'they are billed', async does(m) {
      const { drafts } = await m.pressTicked('accounts', 'erp_sales_order', 'erp_bill_sales_orders', ['SO-1', 'SO-2']);
      expect(drafts).toHaveLength(2);
      for (const [name, customer, net, tax, total] of [['second bill of SO-1', 'NORTH', 1200, 120, 1320], ['bill of SO-2', 'SOUTH', 1216, 121.6, 1337.6]] as const) {
        const bill = await m.only('accounts', 'erp_sales_bill', { customer: m.of(customer), status: 'draft' });
        m.know(name, bill.id);
        await m.press('accounts', 'erp_sales_bill', 'erp_post_sales_bill', name);
        expectSums(await m.one('accounts', 'erp_sales_bill', name), net, tax, total);
        await expectOwed(m, 'receivable', name, { open_amount: total, due_date: '2027-04-21' });
      }
    },
  },
  {
    id: 'CT-38', what: 'a dearer bill for the coating', async does(m) {
      const bill = 'bill of COATCO';
      expectOf(await billFrom(m, 'order to COATCO', bill, 'C-500'), { quantity: 14, price: 6 });
      await m.change('accounts', 'erp_purchase_bill_line', `${bill}/1`, { price: 6.5 });
      await m.change('accounts', 'erp_purchase_bill', bill, { total_on_paper: 100.1 });
      expectSums(await m.one('accounts', 'erp_purchase_bill', bill), 91, 9.1, 100.1);
      await m.refused('DIFFERENCE_NOT_ACCEPTED', /Accept Difference/, postFrom(m, bill));
      await m.press('purchasing', 'erp_purchase_bill', 'erp_accept_difference', bill);
      expect(await postFrom(m, bill)).toMatchObject({ ok: true });
      await expectOwed(m, 'payable', bill, { amount: 100.1, open_amount: 100.1, due_date: '2027-04-21' });
    },
  },
];

const WEDNESDAY_24: Step[] = [
  {
    id: 'CT-39', what: 'a desk comes back', async does(m) {
      const { id } = await m.press('stockClerk', 'erp_delivery', 'erp_return_delivery', 'delivery to SOUTH', { replacement_wanted: false });
      m.know('return of a desk', id);
      const [line, ...others] = await m.lines('stockClerk', 'erp_delivery', 'return of a desk');
      expect(others).toEqual([]);
      expectOf(line, { quantity: 4 });
      await m.change('stockClerk', 'erp_delivery_line', line.id, { quantity: 1 });
      await postDelivery(m, 'return of a desk');
      await expectStock(m, 'DESK', 1, { waiting: 1 });
      expectOf(await m.one('stockClerk', 'erp_sales_order_line', 'SO-2/1'), { returned_quantity: 1, open_quantity: 0 });
    },
  },
  {
    id: 'CT-40', what: 'it is scrapped', async does(m) {
      await startInspection(m, 'DESK', 'inspection of the returned desk', 1);
      await finishInspection(m, 'inspection of the returned desk', { rejected: 1, reason: 'damaged_on_the_way', what_is_wrong: 'The top is broken' });
      await expectStock(m, 'DESK', 1, { held: 1 });
      m.know('hold of the returned desk', (await m.only('qualityManager', 'erp_hold', { item: m.of('DESK'), status: 'open' })).id);
      await m.press('qualityManager', 'erp_hold', 'erp_held_goods_scrap', 'hold of the returned desk', { note: 'Not worth a repair' });
      await expectStock(m, 'DESK', 0);
    },
  },
  {
    id: 'CT-41', what: 'it is credited', async does(m) {
      const credit = 'credit of SO-2';
      draftOf(m, credit, await m.press('accounts', 'erp_sales_order', 'erp_credit_sales_orders', 'SO-2'));
      await m.press('accounts', 'erp_sales_bill', 'erp_post_sales_bill', credit);
      const posted = await m.one('accounts', 'erp_sales_bill', credit);
      expectOf(posted, { kind: 'credit' });
      expectSums(posted, 304, 30.4, 334.4);
      expect((await m.lines('accounts', 'erp_sales_bill', credit)).map(({ item, quantity }) => [item, number(quantity)])).toEqual([[m.of('DESK'), 1]]);
      await expectOwed(m, 'receivable', credit, { amount: -334.4, open_amount: 0 });
      await expectOwed(m, 'receivable', 'bill of SO-2', { open_amount: 1003.2, credited_amount: 334.4 });
    },
  },
  {
    id: 'CT-42', what: "a payment on the wrong customer's name", async does(m) {
      expect(await balanceOf(m, 'NORTH')).toBe(2360.05);
      await enterPayment(m, 'wrong payment', 'NORTH', 1000, []);
      await m.press('accounts', 'erp_customer_payment', 'erp_post_customer_payment', 'wrong payment');
      expect(await balanceOf(m, 'NORTH')).toBe(1360.05);
      await m.press('accountsManager', 'erp_customer_payment', 'erp_reverse_customer_payment', 'wrong payment');
      expect(await balanceOf(m, 'NORTH')).toBe(2360.05);
      expectOf(await m.one('accounts', 'erp_customer_payment', 'wrong payment'), { status: 'reversed', amount: 1000 });
      const reversal = await m.only('accounts', 'erp_customer_payment', { reverses: m.of('wrong payment') });
      m.know('reversal of the wrong payment', reversal.id);
      expectOf(reversal, { status: 'reversal', amount: 1000 });
    },
  },
  {
    id: 'CT-43', what: 'both customers pay', async does(m) {
      await enterPayment(m, 'payment of NORTH', 'NORTH', 2360.05, [
        { receivable: await itemOf(m, 'receivable', 'first bill of SO-1'), amount: 1040.05 }, { receivable: await itemOf(m, 'receivable', 'second bill of SO-1'), amount: 1320 },
      ]);
      await m.press('accounts', 'erp_customer_payment', 'erp_post_customer_payment', 'payment of NORTH');
      await enterPayment(m, 'payment of SOUTH', 'SOUTH', 1000, [{ receivable: await itemOf(m, 'receivable', 'bill of SO-2'), amount: 1000 }]);
      await m.press('accounts', 'erp_customer_payment', 'erp_post_customer_payment', 'payment of SOUTH');
      expect([await balanceOf(m, 'NORTH'), await balanceOf(m, 'SOUTH')]).toEqual([0, 3.2]);
    },
  },
  {
    id: 'CT-44', what: 'METALCO is paid', async does(m) {
      await enterPayment(m, 'payment to METALCO', 'METALCO', 136.4, [{ payable: await itemOf(m, 'payable', 'bill of METALCO for TUBE'), amount: 136.4 }]);
      expectOf(await m.one('accounts', 'erp_supplier_payment', 'payment to METALCO'), { approval: 'not_needed' });
      await m.press('accounts', 'erp_supplier_payment', 'erp_post_supplier_payment', 'payment to METALCO');
      expect(await balanceOf(m, 'METALCO')).toBe(0);
    },
  },
  {
    id: 'CT-45', what: 'MILL is paid with a discount, after an approval', async does(m) {
      const payment = 'payment to MILL';
      await enterPayment(m, payment, 'MILL', 294.29, [{ payable: await itemOf(m, 'payable', 'bill of MILL'), amount: 294.29, written_off: 6.01, write_off_reason: 'early_payment_discount' }]);
      const post = () => m.tried('accounts', 'erp_supplier_payment', 'erp_post_supplier_payment', payment);
      await m.refused('APPROVAL_NEEDED', /accounts manager/, post());
      const approve = async (by: Person) =>
        m.tried(by, 'erp_supplier_payment', 'erp_approve_supplier_payment', payment, { updated_at: (await m.one(by, 'erp_supplier_payment', payment)).updated_at });
      await m.mayNot('accounts', 'PERMISSION_DENIED', () => approve('accounts'));
      expect(await approve('accountsManager')).toMatchObject({ ok: true });
      expect(await post()).toMatchObject({ ok: true });
      await expectOwed(m, 'payable', 'bill of MILL', { open_amount: 0, paid_amount: 294.29, written_off_amount: 6.01 });
      expect(await balanceOf(m, 'MILL')).toBe(0);
    },
  },
];

const FRIDAY_26: Step[] = [
  {
    id: 'CT-46', what: 'the screws are counted', async does(m) {
      await m.enter('count', 'stockClerk', 'erp_stock_count', { warehouse: m.of('MAIN') });
      await m.enter('count/1', 'stockClerk', 'erp_stock_count_line', { stocktake: m.of('count'), item: m.of('SCREW'), counted_quantity: 680 });
      await m.press('stockManager', 'erp_stock_count', 'erp_post_count', 'count');
      expectOf(await m.one('stockManager', 'erp_stock_count_line', 'count/1'), { system_quantity: 682, difference: -2 });
      await expectStock(m, 'SCREW', 680);
    },
  },
  {
    id: 'CT-47', what: 'more screws come', async does(m) {
      const order = 'order of SCREW';
      await m.enter(order, 'purchasing', 'erp_purchase_order', { supplier: m.of('METALCO'), warehouse: m.of('MAIN') });
      await m.enter(`${order}/1`, 'purchasing', 'erp_purchase_order_line', { purchase_order: m.of(order), item: m.of('SCREW'), quantity: 2, unit: BOX, price: 12 });
      await m.press('purchasing', 'erp_purchase_order', 'erp_confirm_purchase_order', order);
      expectOf(await m.one('purchasing', 'erp_purchase_order', order), { total: 24 });
      expectOf(await receive(m, order, 'receipt of SCREW'), { quantity: 2, unit: BOX });
      await postReceipt(m, 'receipt of SCREW');
      await expectStock(m, 'SCREW', 1080);
      expectOf(await m.one('accounts', 'erp_purchase_order', order), { billed: 'nothing' });
    },
  },
  {
    id: 'CT-48', what: 'a box is sold', async does(m) {
      await m.enter('SO-3', 'sales', 'erp_sales_order', { customer: m.of('NORTH'), warehouse: m.of('MAIN') });
      await m.enter('SO-3/1', 'sales', 'erp_sales_order_line', { sales_order: m.of('SO-3'), item: m.of('SCREW'), quantity: 1, unit: BOX, price: 15 });
      await m.press('sales', 'erp_sales_order', 'erp_confirm_sales_order', 'SO-3');
      expectOf(await m.one('sales', 'erp_sales_order', 'SO-3'), { total: 15, tax: 1.5, total_with_tax: 16.5 });
      expect((await deliver(m, 'stockClerk', 'SO-3', 'delivery of SO-3')).map(({ quantity, unit }) => [number(quantity), unit])).toEqual([[1, BOX]]);
      await postDelivery(m, 'delivery of SO-3');
      await expectStock(m, 'SCREW', 880);
      expectOf(await m.one('accounts', 'erp_sales_order', 'SO-3'), { billed: 'nothing' });
    },
  },
];

const closeAccounts = (m: Month, by: Person) => m.tried(by, 'erp_accounts_closing', 'erp_close_accounts', undefined, { closed_through: '2027-03-31' });
const THURSDAY_1_APRIL: Step[] = [
  {
    id: 'CT-49', what: 'accounts before stock', async does(m) {
      await m.refused('ACCOUNTS_NOT_CLOSED', /Stock is not closed yet/, closeAccounts(m, 'accountsManager'));
      expect(await m.rows('accounts', 'erp_accounts_closing')).toEqual([]);
    },
  },
  {
    id: 'CT-50', what: 'stock is closed, then accounts: the month in figures', async does(m) {
      await m.nothingDiffers();
      await m.enter('closing of stock', 'stockManager', 'erp_stock_closing', { closed_through: '2027-03-31' });
      // The closing waits for the costs (rule 88), which it would not say if nobody asked too early.
      await m.costsAreWorkedOut();
      await m.mayNot('accounts', 'PERMISSION_DENIED', () => closeAccounts(m, 'accounts'));
      expect(await closeAccounts(m, 'accountsManager')).toMatchObject({ ok: true, data: { closed: '2027-03-31' } });
      m.know('closing of March', (await m.only('accounts', 'erp_accounts_closing')).id);
      await expectMonthInFigures(m);
    },
  },
  {
    id: 'CT-51', what: 'a receipt in the closed period', async does(m) {
      await m.enter('late receipt', 'stockManager', 'erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: m.of('MAIN'), movement_date: '2027-03-30' });
      await m.enter('late receipt/1', 'stockManager', 'erp_stock_movement_line', { stock_movement: m.of('late receipt'), item: m.of('SCREW'), quantity: 10 });
      await m.refused('PERIOD_CLOSED', /closed through 2027-03-31/, m.tried('stockManager', 'erp_stock_movement', 'erp_post_movement', 'late receipt'));
      expectOf(await m.one('stockManager', 'erp_stock_movement', 'late receipt'), { status: 'draft' });
      await expectStock(m, 'SCREW', 880);
    },
  },
  {
    id: 'CT-52', what: 'the export and the cost journal', async does(m) {
      const { id } = await m.press('accounts', 'erp_accounting_export', 'erp_make_accounting_export', undefined, { through: '2027-03-31' });
      m.know('export', id);
      await m.soon('the export is made', async () => expectOf(await m.one('accounts', 'erp_accounting_export', 'export'), { status: 'made' }));
      await expectExport(m);
    },
  },
  {
    id: 'What was earned', what: 'the margins of March', async does(m) {
      await m.mayNot('shopFloor', 'PERMISSION_DENIED', () => askMargins(m, 'shopFloor', '2027-03-01', '2027-03-31'));
      await expectMarginsOfMarch(m);
    },
  },
  {
    id: 'Ageing', what: 'on 31 March and on 30 April', async does(m) {
      const nothing = { not_due: 0, to_30: 0, to_60: 0, to_90: 0, more: 0, not_used: 0, total: 0 };
      const ageing = async (side: 'receivable' | 'payable', day: string) => {
        const { rows } = await m.press('accounts', `erp_${side}`, `erp_ageing_of_${side}s`, undefined, { day });
        // Nobody else owes anything. The sum has no code, and is that of the one row.
        return (rows as Row[]).filter(({ code, total }) => code && Number(total)).map((row) => ({ code: row.code, currency: row.currency, ...Object.fromEntries(Object.keys(nothing).map((column) => [column, Number(row[column] || 0)])) }));
      };
      for (const [side, code, amount] of [['receivable', 'SOUTH', 3.2], ['payable', 'COATCO', 100.1]] as const) {
        expect(await ageing(side, '2027-03-31'), `${side}s on 31 March`).toEqual([{ code, currency: 'USD', ...nothing, not_due: amount, total: amount }]);
        // Due on 21 April, so nine days overdue.
        expect(await ageing(side, '2027-04-30'), `${side}s on 30 April`).toEqual([{ code, currency: 'USD', ...nothing, to_30: amount, total: amount }]);
      }
    },
  },
  {
    id: 'CT-53', what: 'what was open over the end of the month is billed', async does(m) {
      const notBilled = async (day: string) => (await m.press('accounts', 'erp_value_ledger', 'erp_received_not_billed_on', undefined, { day })).total;
      expect(await notBilled('2027-04-01')).toBe('24.00 USD');
      const bill = 'bill of METALCO for SCREW';
      expectOf(await billFrom(m, 'order of SCREW', bill, 'M-1055'), { quantity: 2, unit: BOX, price: 12 });
      await m.change('accounts', 'erp_purchase_bill', bill, { total_on_paper: 26.4 });
      expect(await postFrom(m, bill)).toMatchObject({ ok: true });
      const billed = await m.one('accounts', 'erp_purchase_bill', bill);
      expectOf(billed, { bill_date: '2027-04-01' });
      expectSums(billed, 24, 2.4, 26.4);

      draftOf(m, 'bill of SO-3', await m.press('accounts', 'erp_sales_order', 'erp_bill_sales_orders', 'SO-3'));
      await m.press('accounts', 'erp_sales_bill', 'erp_post_sales_bill', 'bill of SO-3');
      const sold = await m.one('accounts', 'erp_sales_bill', 'bill of SO-3');
      expectOf(sold, { bill_date: '2027-04-01' });
      expectSums(sold, 15, 1.5, 16.5);

      for (const order of ['sales', 'purchase']) {
        const lines = await m.rows('accounts', `erp_${order}_order_line`);
        expect(lines.length).toBeGreaterThan(3);
        expect(lines.filter(({ to_bill_quantity }) => Number(to_bill_quantity ?? 0)).map(({ name }) => name), `left to bill of ${order} orders`).toEqual([]);
      }
      expect(await notBilled('2027-04-01')).toBe('0.00 USD');
      // No number of March changes.
      await m.costsAreWorkedOut();
      expect(await notBilled('2027-03-31')).toBe('24.00 USD');
      await expectWorthThrough(m, '2027-03-31');
      await expectMonthInFigures(m);
      await expectMarginsOfMarch(m);
      expect((await marginsOf(m, ['bill of SO-3'])).map(([, ...amounts]) => amounts)).toEqual([MARGIN_OF_APRIL.slice(1)]);
    },
  },
];

/** The month, day by day. */
export const STORY: StoryDay[] = [
  { date: '2027-03-01', steps: MONDAY_1 },
  { date: '2027-03-03', steps: WEDNESDAY_3 },
  { date: '2027-03-08', steps: MONDAY_8 },
  { date: '2027-03-10', steps: WEDNESDAY_10 },
  { date: '2027-03-15', steps: MONDAY_15 },
  { date: '2027-03-17', steps: WEDNESDAY_17 },
  { date: '2027-03-19', steps: FRIDAY_19 },
  { date: '2027-03-22', steps: MONDAY_22 },
  { date: '2027-03-24', steps: WEDNESDAY_24 },
  { date: '2027-03-26', steps: FRIDAY_26 },
  { date: '2027-04-01', steps: THURSDAY_1_APRIL },
];
