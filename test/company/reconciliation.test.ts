import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildOnce, openCompany, type Company } from './company';
import { newMemory, whatDoesNotAddUp } from './reconciliation';
import { doBusiness, PEOPLE, TODAY, type Person } from './reconciliation-business';

// The reconciliation finds nothing in a company that did ordinary and odd business, and finds each mistake that is put into its database here
// (*The reconciliation*, docs/company-test/design.md). The numbers below follow from what reconciliation-business.ts does.

type Value = string | number | boolean | null;
/**
 * A mistake: in the one row of the table that the condition names, these columns get these values, or what the function makes of the text that is there. Or the row is *gone*, or it is there *again*, with
 * these values.
 */
type Mistake = [table: string, where: string, values: Record<string, Value | ((was: string) => string)>, how?: 'gone' | 'again'];
type Case = [what: string, mistakes: Mistake[], found: string[]];

let built: Awaited<ReturnType<typeof buildOnce>>;
let company: Company<Person>;
const memory = newMemory();
const whileBusy: string[] = [];

beforeAll(async () => {
  built = await buildOnce();
  company = await openCompany(PEOPLE);
  const day = await company.start(built.artifact, `${TODAY}T09:00:00.000Z`);
  const tomorrow = async () => {
    await company.stop();
    return company.start(built.artifact, '2027-04-02T09:00:00.000Z');
  };
  await doBusiness(day, tomorrow, company.database, async (moment) => {
    whileBusy.push(...(await whatDoesNotAddUp(company.database, { memory })).map((sentence) => `${moment}: ${sentence}`));
  });
  // From here on nobody writes but this test.
  await company.stop();
}, 400_000);
afterAll(async () => {
  await company?.close();
  await built?.remove();
});

/** A value as SQL. An export, a warehouse or an item stands as its name in brackets. */
const literal = (value: Value) => {
  const [, name] = /^\((AE-\d+|SHOP|SCREW)\)$/.exec(String(value)) ?? [];
  if (name === 'SCREW') return of('erp_item', 'code', name);
  if (name) return name === 'SHOP' ? of('erp_warehouse', 'code', name) : of('erp_accounting_export', 'export_number', name);
  return value === null ? 'null' : `'${String(value).replaceAll(`'`, `''`)}'`;
};
const write = (table: string, id: string, values: [string, Value][]) =>
  company.database.query(`update ${table} set ${values.map(([column, value]) => `${column} = ${literal(value)}`)} where id = ${literal(id)}`);
/** Writes a row anew, from its columns as JSON. */
const enter = async (table: string, row: Record<string, unknown>) => {
  const columns = (await company.database.query<{ name: string }>(`select column_name as name from information_schema.columns where table_name = '${table}' and is_generated = 'NEVER'`)).map(({ name }) => `"${name}"`);
  await company.database.query(`insert into ${table} (${columns}) select ${columns} from jsonb_populate_record(null::${table}, ${literal(JSON.stringify(row))})`);
};
/** What is found with the mistakes in the database, which are taken out again. */
const foundWith = async (mistakes: Mistake[], options: Parameters<typeof whatDoesNotAddUp>[1]) => {
  const before: [string, string, [string, Value][]][] = [];
  const undo: (() => Promise<unknown>)[] = [];
  try {
    for (const [table, where, values, how] of mistakes) {
      if (how) {
        const rows = await company.database.query<{ row: Record<string, unknown> }>(`select to_jsonb(r) as row from ${table} r where ${where}`);
        expect(rows, `${table} where ${where}`).toHaveLength(1);
        const [{ row }] = rows;
        const remove = (id: unknown) => company.database.query(`delete from ${table} where id = ${literal(String(id))}`);
        undo.push(() => (how === 'gone' ? enter(table, row) : remove('again')));
        await (how === 'gone' ? remove(row.id) : enter(table, { ...row, id: 'again', ...values }));
        continue;
      }
      const columns = Object.keys(values);
      const rows = await company.database.query<Record<string, string>>(`select id, ${columns.map((column) => `${column}::text`)} from ${table} where ${where}`);
      expect(rows, `${table} where ${where}`).toHaveLength(1);
      const [row] = rows;
      before.unshift([table, row.id, columns.map((column) => [column, row[column]])]);
      await write(table, row.id, Object.entries(values).map(([column, value]) => [column, typeof value === 'function' ? value(row[column]) : value]));
    }
    return await whatDoesNotAddUp(company.database, options);
  } finally {
    for (const [table, id, was] of before) await write(table, id, was);
    for (const take of undo) await take();
  }
};
const each = (cases: Case[], options: Parameters<typeof whatDoesNotAddUp>[1] = {}) => it.each(cases)('%s', async (_, mistakes, found) => {
  expect((await foundWith(mistakes, options)).sort()).toEqual([...found].sort());
});

const of = (table: string, field: string, value: string) => `(select id from ${table} where ${field} = '${value}')`;
const item = (code: string) => `item = ${of('erp_item', 'code', code)}`;
/** A line by its document, whose number stands in the field that is named after the last word of the object. */
const lineOf = (parent: string, document: string, line = 1) => `${parent} = ${of(`erp_${parent}`, `${parent.split('_').at(-1)}_number`, document)} and line_number = ${line}`;
const operation = (order: string, number: number) => `work_order = ${of('erp_work_order', 'order_number', order)} and operation_number = ${number}`;
const place = (code: string, warehouse: string) => `${item(code)} and warehouse = ${of('erp_warehouse', 'code', warehouse)}`;
const receivable = (document: string) => `receivable = ${of('erp_receivable', 'source_document_number', document)}`;

describe('nothing is found', () => {
  it('while people work, at whatever moment', () => expect(whileBusy).toEqual([]));
  it('at the end, with the costs', async () => expect(await whatDoesNotAddUp(company.database, { memory, costsAreWorkedOut: true })).toEqual([]));
});

describe('1. stock', () => each([
  // Of the batch 10 came, 7.8 were issued and 1.8 were brought back.
  ['on hand', [['erp_stock_balance', `batch = ${of('erp_batch', 'batch_number', 'T2')}`, { on_hand: 5 }]], ['Stock: TUBE of batch T2 in MAIN: 5 on hand, and its ledger rows add up to 4']],
  ['a ledger row', [['erp_stock_ledger', `source_document_number = 'SC-000001'`, { quantity: -2 }]],
    ['Stock: SCREW in SHOP: 19 on hand, and its ledger rows add up to 18', 'Stock: SC-000001 line 1, SCREW: -2 is the quantity of its ledger row, and its document gives -1']],
  ['below zero on a day', [['erp_stock_ledger', `source_document_number = 'MI-000001' and source_line_number = 1`, { ledger_date: '2027-03-07' }]],
    ['Stock: TUBE of batch T1 in MAIN: -30 at the end of 2027-03-07', 'Stock: MI-000001 line 1, TUBE: 2027-03-07 is the date of its ledger row, and its document gives 2027-03-09']],
  ['waiting', [['erp_stock_balance', place('SCREW', 'SHOP'), { waiting: 4 }]], ['Stock: SCREW in SHOP: 4 waiting, and its open inspections have 3']],
  ['held', [['erp_stock_balance', place('SCREW', 'SHOP'), { held: 2 }]], ['Stock: SCREW in SHOP: 2 held, and its open holds have left 1']],
  ['more waits than is there', [['erp_stock_balance', place('SCREW', 'SHOP'), { waiting: 19 }], ['erp_inspection', `status = 'open'`, { quantity: 19 }]], ['Stock: SCREW in SHOP: 19 on hand, and 20 wait or are held']],
  ['what a hold has left', [['erp_hold', `hold_number = 'HG-000002'`, { quantity: 3 }]], ['Stock: HG-000002: 1 left, and its decisions leave 2']],
]));

const rowOf = (document: string, line = 1) => `source_document_number = '${document}' and source_line_number = ${line}`;
/** On hand is changed with the ledger, so nothing else notices. */
const onHand = (code: string, warehouse: string, more: number): Mistake => ['erp_stock_balance', place(code, warehouse), { on_hand: (was) => String(Number(was) + more) }];
describe('1. the rows of the ledger', () => each([
  ['another quantity', [['erp_stock_ledger', rowOf('SM-000002'), { quantity: -8 }], onHand('SCREW', 'MAIN', -1)], ['Stock: SM-000002 line 1, SCREW: -8 is the quantity of its ledger row, and its document gives -7']],
  ['a row that is gone', [['erp_stock_ledger', rowOf('SM-000002'), {}, 'gone'], onHand('SCREW', 'MAIN', 7)], ['Stock: SM-000002 line 1, SCREW: its document moves -7 in MAIN, and the ledger has no row for that']],
  ['a row twice', [['erp_stock_ledger', rowOf('SM-000002'), {}, 'again'], onHand('SCREW', 'MAIN', -7)], ['Stock: SM-000002 line 1, SCREW: the ledger has -7 in MAIN on 2027-03-02, and no posted line moves that']],
  ['a row of nobody', [['erp_stock_ledger', rowOf('SM-000002'), { source_record: 'nobody', source_line: 'nobody', source_document_number: 'SM-999999' }, 'again'], onHand('SCREW', 'MAIN', -7)],
    ['Stock: SM-999999 line 1, SCREW: the ledger has -7 in MAIN on 2027-03-02, and no posted line moves that']],
  ['another warehouse', [['erp_stock_ledger', rowOf('SM-000009'), { warehouse: '(SHOP)' }], onHand('SCREW', 'MAIN', 10), onHand('SCREW', 'SHOP', -10)],
    ['Stock: SM-000009 line 1, SCREW: SHOP is the warehouse of its ledger row, and its document gives MAIN']],
  ['another date', [['erp_stock_ledger', rowOf('SM-000002'), { ledger_date: '2027-03-03' }]], ['Stock: SM-000002 line 1, SCREW: 2027-03-03 is the date of its ledger row, and its document gives 2027-03-02']],
  ['another reason', [['erp_stock_ledger', rowOf('DL-000005'), { reason: 'brought_back' }]], ['Stock: DL-000005 line 1, DESK: brought_back is the reason of its ledger row, and its document gives returned_by_customer']],
  // A reversal takes back 30 screws, and does not say of which row.
  ['a reversal of nothing', [['erp_stock_ledger', rowOf('SM-000007'), { reverses: null }]], ['Stock: SM-000007 line 1, SCREW: its ledger row does not name the row that it takes back']],
  // 6 desks came in from one report when they were inspected, and 5 from the next: together still 11.
  ['what came in by an inspection', [['erp_stock_ledger', rowOf('RP-000005', 0), { quantity: 7 }], ['erp_stock_ledger', rowOf('RP-000006', 0), { quantity: 4 }]],
    ['Stock: RP-000005, DESK: 7 is the quantity of its ledger row, and its document gives 6', 'Stock: RP-000006, DESK: 4 is the quantity of its ledger row, and its document gives 5']],
  // A report of 8 desks takes 8 tops, and one of 5 takes 5.
  ['what reports took', [['erp_stock_ledger', rowOf('RP-000005', 2), { quantity: -9 }], ['erp_stock_ledger', rowOf('RP-000006', 2), { quantity: -4 }]],
    ['Stock: RP-000005 line 2, TOP: -9 is the quantity of its ledger row, and its document gives -8', 'Stock: RP-000006 line 2, TOP: -4 is the quantity of its ledger row, and its document gives -5']],
  // 31 metres were counted, and then 2.5 left before the count was posted: on hand were 34.8.
  ['a count', [['erp_stock_ledger', rowOf('SC-000002'), { quantity: -1.3 }], onHand('SHEET', 'MAIN', 2.5)], ['Stock: SC-000002 line 1, SHEET: -1.3 is the quantity of its ledger row, and its document gives -3.8']],
]));

describe('2. orders', () => {
  each([
    // North ordered 10 desks, got 6 and 4, brought 3 back, was billed for 10 and credited for 3, of which one credit is reversed.
    ...([['delivered', 10, 'its documents delivered'], ['returned', 3, 'its returns took'], ['to_replace', 0, 'its returns ask for'], ['open', 0, 'what was ordered and moved leaves'], ['billed', 8, 'its bills and credits come to'], ['to_bill', 0, 'what was moved and billed leaves']] as const)
      .map(([field, is, words]): Case => [`${field} on a sales line`, [['erp_sales_order_line', lineOf('sales_order', 'SO-000001'), { [`${field}_quantity`]: is + 1 }]], [`Orders: SO-000001 line 1, DESK: ${is + 1} ${field.replace('_', ' ')}, and ${words} ${is}`]]),
    // Of 13 tops 2 were sent back and replaced. 11 are billed.
    ...([['delivered', 15, 'its documents brought'], ['returned', 2, 'its returns took'], ['to_replace', 2, 'its returns ask for'], ['open', 0, 'what was ordered and moved leaves'], ['billed', 11, 'its bills and credits come to'], ['to_bill', 2, 'what was moved and billed leaves'], ['not_here', 0, 'what was billed and received leaves']] as const)
      .map(([field, is, words]): Case => [`${field} on a purchase line`, [['erp_purchase_order_line', lineOf('purchase_order', 'PO-000001'), { [`${field}_quantity`]: is + 1 }]], [`Orders: PO-000001 line 1, TOP: ${is + 1} ${field.replaceAll('_', ' ')}, and ${words} ${is}`]]),
    ['a leg scrapped after its receipt is not delivered', [['erp_purchase_order_line', lineOf('purchase_order', 'PO-000007'), { delivered_quantity: 5 }]], ['Orders: PO-000007 line 1, COATING: 5 delivered, and its documents brought 4']],
    // South got 4 desks and was billed for the 3 that it kept.
    ['billed and never delivered', [['erp_sales_bill_line', lineOf('sales_bill', 'SB-000002'), { base_quantity: 5 }], ['erp_sales_order_line', lineOf('sales_order', 'SO-000002'), { billed_quantity: 5 }]], ['Orders: SO-000002 line 1, DESK: 5 are billed, and only 4 were delivered']],
    ['billed on goods sold without an order', [['erp_stock_movement_line', lineOf('stock_movement', 'SM-000004'), { billed_quantity: 49 }]], ['Orders: SM-000004 line 1, SCREW: 49 billed, and its bills and credits come to 50']],
    ['billed on goods bought without an order', [['erp_stock_movement_line', lineOf('stock_movement', 'SM-000003'), { to_bill_quantity: 1 }]], ['Orders: SM-000003 line 1, SCREW: 1 to bill, and what was moved and billed leaves 0']],
  ]);
});

describe('3. reservations', () => each([
  ['of a sales line', [['erp_sales_order_line', lineOf('sales_order', 'SO-000003'), { reserved_quantity: 41 }]], ['Reservations: SO-000003 line 1, SCREW: 41 reserved, and 40 open']],
  // 13 frames are needed for the desks, and one more for the desk that was scrapped.
  ['of a material', [['erp_work_order_material', lineOf('work_order', 'WO-000002'), { reserved_quantity: 2 }]], ['Reservations: WO-000002 material 1, FRAME: 2 reserved, and 1 still needed']],
  ['of what is still needed', [['erp_work_order_material', lineOf('work_order', 'WO-000002'), { still_needed_quantity: 2 }]], ['Work orders: WO-000002 material 1, FRAME: 2 still needed, and what is made and used leaves 1']],
]));

describe('4. work orders', () => each([
  ...([['issued', 37.8, 'its issues handed out'], ['returned', 1.8, 'its returns brought back'], ['taken', 0, 'reports took'], ['used', 36, 'issues, returns and reports leave']] as const)
    .map(([field, is, words]): Case => [`${field} of a material`, [['erp_work_order_material', lineOf('work_order', 'WO-000001'), { [`${field}_quantity`]: 5 }]], [`Work orders: WO-000001 material 1, TUBE: 5 ${field}, and ${words} ${is}`]]),
  // 8 and 5 desks were good, of 2 that were held one is scrapped.
  ...([['good', 12, 'its reports and decisions come to'], ['scrapped', 1, 'its reports and decisions come to'], ['to_inspect', 0, 'its open inspections have'], ['held', 1, 'its open holds have left']] as const)
    .map(([field, is, words]): Case => [`${field} at an operation`, [['erp_work_order_operation', operation('WO-000002', 10), { [`${field}_quantity`]: 7 }]], [`Work orders: WO-000002 operation 10, Assemble: 7 ${field.replace('_', ' ')}, and ${words} ${is}`]]),
  ['more than the operation before passed on', [['erp_production_report', `report_number = 'RP-000003'`, { good_quantity: 13 }], ['erp_work_order_operation', operation('WO-000001', 10), { good_quantity: 13 }]],
    ['Work orders: WO-000001 operation 20, Coat: 14 were good or scrapped, and only 13 were passed on by operation 10']],
  ['made', [['erp_work_order', `order_number = 'WO-000001'`, { made_quantity: 12 }]], ['Work orders: WO-000001: 12 made, and 13 came into stock']],
  ['made and not in stock', [['erp_stock_ledger', `${item('FRAME')} and reason = 'made'`, { reason: 'found' }], ['erp_work_order', `order_number = 'WO-000001'`, { made_quantity: 0 }]],
    ['Work orders: WO-000001: its last operation passed on 13, and 0 came into stock', 'Stock: RP-000004, FRAME: found is the reason of its ledger row, and its document gives made']],
]));

describe('5. outside work', () => each([
  // Of 8 ordered 5 came, one of them scrapped and not paid. 4 went, 1 came back, 5 came coated, so 2 went without an issue; and 2 went later.
  ...([['on_order', 4, 'its purchase order lines have open'], ['sent', 7, 'its issues, returns and receipts come to'], ['at_supplier', 2, 'what was sent and came back leaves']] as const)
    .map(([field, is, words]): Case => [field, [['erp_work_order_operation', operation('WO-000003', 20), { [`${field}_quantity`]: 9 }]], [`Work orders: WO-000003 operation 20, Coat legs: 9 ${field.replace('_', ' ')}, and ${words} ${is}`]]),
]));

describe('6. money', () => each([
  // 3 desks at 320 less 5 percent, with 10 percent of tax, are 1003.20, of which 900 are paid. South also owes 8.80 for screws.
  ['what is open', [['erp_receivable', `source_document_number = 'SB-000002'`, { open_amount: 104.2 }]],
    ['Money: Open item SB-000002: 104.2 open, and its entries add up to 103.2', 'Money: Customer SOUTH in USD: 113 is open, and documents and write-offs come to 112']],
  ['the amount of an open item', [['erp_receivable', `source_document_number = 'SB-000002'`, { amount: 1003.3 }]], ['Money: Open item SB-000002: 1003.3 is its amount, and 1003.2 was posted on it']],
  ['a match', [['erp_receivable_entry', `${receivable('CP-000004')} and kind = 'matched'`, { amount: 899 }]],
    ['Money: Open item CP-000004: 0 open, and its entries add up to -1', 'Money: Match SB-000002/CP-000004 of 2027-04-01: its entries are -900 and 899, not two that are opposite']],
  ['an Undo of nothing', [['erp_receivable_entry', `${receivable('SB-000002')} and kind = 'written_off' and reverses is not null`, { reverses: 'nothing' }]], ['Money: SB-000002: 2.5 takes back nothing']],
  ['a deposit used before it came', [['erp_receivable_entry', `${receivable('CP-000001')} and kind = 'posted'`, { entry_date: '2027-04-02' }]],
    ['Money: Open item CP-000001 (deposit): 1011.45 open at the end of 2027-04-01, and its amount is -1011.45']],
  ['the balance of a customer', [['erp_customer_payment', `payment_number = 'CP-000004'`, { amount: 901 }]], ['Money: Customer SOUTH in USD: 112 is open, and documents and write-offs come to 111']],
  // Two bills of 136.40 and 6.60, and a payment that was reversed.
  ['the balance of a supplier', [['erp_supplier_payment', `payment_number = 'SP-000001'`, { amount: 101 }]], ['Money: Supplier METALCO in USD: 143 is open, and documents and write-offs come to 142']],
]));

const taxOn = (side: 'sales' | 'purchase', bill: string) => `${side}_bill = ${of(`erp_${side}_bill`, 'bill_number', bill)}`;
describe('7. tax and totals', () => each([
  ['the amount of a line', [['erp_sales_bill_line', lineOf('sales_bill', 'SB-000002'), { price: 321 }]], ['Tax and totals: SB-000002: 912 is its amount of line 1, and quantity and price give 914.85']],
  ['an amount typed over by 4 cents', [['erp_purchase_bill_line', lineOf('purchase_bill', 'PB-000004'), { price: 0.0604, amount_typed: true }]], []],
  ['an amount typed over by 10 cents', [['erp_purchase_bill_line', lineOf('purchase_bill', 'PB-000004'), { price: 0.061, amount_typed: true }]], ['Tax and totals: PB-000004: 6 is its amount of line 1, and quantity and price give 6.1']],
  ['the tax of a rate', [['erp_sales_bill_tax', taxOn('sales', 'SB-000002'), { percentage: 11 }]], ['Tax and totals: SB-000002: 91.2 is its tax of 10 percent, and its lines give 100.32']],
  // 10 percent of 233 are 23.30, and the paper says 23.31.
  ['a tax that nobody typed over', [['erp_purchase_bill_tax', taxOn('purchase', 'PB-000003'), { tax_typed: false }]], ['Tax and totals: PB-000003: 23.31 is its tax of 10 percent, and its lines give 23.3']],
  ['a tax typed over by more than 1 percent', [['erp_purchase_bill_tax', taxOn('purchase', 'PB-000003'), { percentage: 9.9 }]], ['Tax and totals: PB-000003: 23.31 is its tax of 10 percent, and its lines give 23.07']],
  ['the net', [['erp_sales_bill', `bill_number = 'SB-000002'`, { net: 913 }]], ['Tax and totals: SB-000002: 913 is its net, and its lines give 912']],
  ['the tax', [['erp_sales_bill', `bill_number = 'SB-000002'`, { tax: 91.3 }]], ['Tax and totals: SB-000002: 91.3 is its tax, and its rates give 91.2']],
  ['the total', [['erp_sales_bill', `bill_number = 'SB-000011'`, { total: 0.56 }]], ['Tax and totals: SB-000011: 0.55 is its company amount, and its exchange rate gives 0.56', 'Tax and totals: SB-000011: 0.56 is its total, and its lines and rates give 0.55']],
  ['the total on the paper', [['erp_purchase_bill', `bill_number = 'PB-000001'`, { total_on_paper: 136.41 }]], ['Tax and totals: PB-000001: 136.41 is its total on the paper, and its total is 136.4']],
  // 0.11 euros at 0.8 euros for a dollar are 0.1375 dollars.
  ['the amount in company currency', [['erp_purchase_bill', `bill_number = 'PB-000002'`, { company_amount: 0.13 }]], ['Tax and totals: PB-000002: 0.13 is its company amount, and its exchange rate gives 0.14']],
  // 4.00 were billed and 1.05 credited before.
  ['more credited than is left', [['erp_purchase_bill_line', lineOf('purchase_bill', 'PB-000013'), { amount: 2.96 }]], [
    'Tax and totals: PB-000013: 2.95 is its company amount of line 1, and its exchange rate gives 2.96', 'Tax and totals: PB-000013: 2.95 is its net, and its lines give 2.96',
    'Tax and totals: PB-000013: 2.95 is its taxed amount of 10 percent, and its lines give 2.96', 'Tax and totals: PB-000013: 3.24 is its total, and its lines and rates give 3.25',
    'Tax and totals: PB-000013: line 1 credits 2.96, and only 2.95 is left on the bill line',
  ]],
  // A line of a credit takes off what is left of its bill line, so it is not below zero.
  ['a credit below zero', [['erp_purchase_bill_line', lineOf('purchase_bill', 'PB-000013'), { amount: -0.01 }]], [
    'Tax and totals: PB-000013: 0.29 is its tax of 10 percent, and its lines give 0', 'Tax and totals: PB-000013: 0.29 is its tax of line 1, and its part of what is left on the bill line is 0',
    'Tax and totals: PB-000013: 2.95 is its company amount of line 1, and its exchange rate gives -0.01', 'Tax and totals: PB-000013: 2.95 is its net, and its lines give -0.01',
    'Tax and totals: PB-000013: 2.95 is its taxed amount of 10 percent, and its lines give -0.01', 'Tax and totals: PB-000013: 3.24 is its total, and its lines and rates give 0.28',
    'Tax and totals: PB-000013: line 1 credits -0.01, which is below zero',
  ]],
  // Of 4 desks at 300 with 120 of tax one was credited, then another, whose credit is reversed, and between the two this third one: half of the 600 and 60 that were left.
  ['the tax of a credit', [['erp_sales_bill_line', lineOf('sales_bill', 'SB-000009'), { tax: 29.9 }]], ['Tax and totals: SB-000009: 29.9 is its tax of line 1, and its part of what is left on the bill line is 30']],
  ['the amount of a credit', [['erp_sales_bill_line', lineOf('sales_bill', 'SB-000009'), { base_quantity: 2 }]],
    ['Orders: SO-000001 line 1, DESK: 8 billed, and its bills and credits come to 7', 'Tax and totals: SB-000009: 300 is its amount of line 1, and its part of what is left on the bill line is 600']],
  ['a reversal', [['erp_sales_bill_line', lineOf('sales_bill', 'SB-000010'), { tax: -29 }]], ['Tax and totals: SB-000010: -29 is its tax of line 1, and SB-000008 asks for -30']],
  ['an opening document', [['erp_sales_bill', `bill_number = 'SB-000012'`, { net: 1 }]], ['Tax and totals: SB-000012: 1 is its net, and an opening document has 0']],
]));

const valued = (document: string, line: number, day: string) => `source_document_number = '${document}' and source_line_number = ${line} and value_date = '${day}'`;
describe('8. value', () => {
  // Rule 133. The first value row of the screws that a report used, from before the day had an average of its own. How much that is depends on what had come in when the job was first at it: 0.82, or 0.88 a moment later.
  it('what is taken off without need', async () => {
    const first = `quantity = -16 and ${valued('RP-000007', 1, '2027-04-01')}`;
    const [{ amount }] = await company.database.query<{ amount: string }>(`select amount::text as amount from erp_value_ledger where ${first}`);
    expect(await foundWith([['erp_value_ledger', first, { kind: 'taken_off' }]], { costsAreWorkedOut: true })).toEqual([`Value: SCREW: ${-Number(amount)} is taken off on 2027-04-01, and a circle that took the last of it leaves 0`]);
  });

  each([
  ['a movement that is not valued in full', [['erp_value_ledger', valued('MI-000001', 2, '2027-03-09'), { quantity: -7 }]], ['Value: TUBE on MI-000001 line 2: -7.8 moved, and -7 is valued']],
  // 4 metres are left, at 3.10.
  ['the value of an item', [['erp_item_cost', item('TUBE'), { value: 12.5 }]], ['Value: TUBE: its stock is worth 12.5, and its value rows add up to 12.4']],
  ['the quantity it is worth that for', [['erp_item_cost', item('TUBE'), { quantity: 5 }]], ['Value: TUBE: 5 in stock are worth that, and its ledger rows add up to 4']],
  ['value without stock', [['erp_value_ledger', `${valued('PR-000001', 1, '2027-03-08')} and quantity = 30`, { value_date: '2027-03-07' }]], ['Value: TUBE: nothing in stock at the end of 2027-03-07, and that is worth 90']],
  // 40 metres are worth 124: the 30 that left first take 93, and 7.8 of the other 10 take 24.18 of 31.
  ['a cent of one issue on the other', [['erp_value_ledger', valued('MI-000001', 1, '2027-03-10'), { amount: -3.01 }], ['erp_value_ledger', valued('MI-000001', 2, '2027-03-10'), { amount: -0.77 }]],
    ['Value: TUBE on MI-000001 line 1: left at 93.01, and the average of 2027-03-09 gives 93', 'Value: TUBE on MI-000001 line 2: left at 24.17, and the average of 2027-03-09 gives 24.18']],
  // The first two tops that went back to MILL.
  ['a cent of what went back', [['erp_value_ledger', `kind = 'average' and quantity = -2 and stock_ledger = (select id from erp_stock_ledger where item = ${of('erp_item', 'code', 'TOP')} and quantity = -2 and source_object = 'erp_purchase_receipt' order by posted_at limit 1)`,
    { amount: (was) => String(Number(was) - 0.01) }]], ['Value: TOP on PR-000004 line 1: went back at 40.63, and it had come in at 40.62', 'Value: TOP: its stock is worth 155.07, and its value rows add up to 155.06']],
  // The screw that went to the desks for rework and came back on the same day. What its first value row has depends on what had come in when the job was first at it, as above; with the rows after it that is 0.05.
  ['a cent of what came back on the day it left', [['erp_value_ledger', `quantity = 1 and ${valued('MI-000005', 1, '2027-04-01')}`, { amount: (was) => (Number(was) + 0.01).toFixed(2) }]],
    ['Value: SCREW on MI-000005 line 1: came back at 0.06, and what had left on 2027-04-01 gives 0.05', 'Value: SCREW: its stock is worth 49.43, and its value rows add up to 49.44']],
  // Rule 133: an order that made screws of 16 screws takes them round. They leave at the average of the day before and not at that of the day, 0.86.
  ['what went round in a circle', [['erp_work_order', `order_number = 'WO-000003'`, { product: '(SCREW)' }]],
    ['Value: SCREW on RP-000007 line 1: left at 0.86, and the average before 2027-04-01, on which it went round in a circle, gives 0.82']],
  // Rule 132: what an order cost is on what it made, in progress or lost. Of 40 metres worth 124 it took 37.8 and gave 1.8 back, and nobody entered a rate for its minutes: 93 + 24.18 - 5.58. The supplier coated 13 at 6.00.
  ['what a work order cost', [['erp_work_order_cost', `order_number = 'WO-000001'`, { material: (was) => String(Number(was) + 1) }]], ['Value: WO-000001: it cost 190.6, and 189.6 is on what it made, in progress or lost']],
  ['what a work order made', [['erp_work_order_cost', `order_number = 'WO-000001'`, { made_value: (was) => String(Number(was) - 1), in_progress: 1 }]], ['Value: WO-000001: what it made is said to be worth 188.6, and its value rows add up to 189.6']],
  ], { costsAreWorkedOut: true });
});

const exported = (made: string, sheet: string, rest: string) => `export_file in (select id from erp_export_file where sheet = '${sheet}' and accounting_export = ${of('erp_accounting_export', 'export_number', made)}) and ${rest}`;
/** What the stock was worth on 31 March: 572.00 at the opening, 390.14 bought, 13.00 of freight, less 380.80 for production, 2.56 sold and 0.36 used. */
const WORTH = '591.42';
describe('9. the books', () => each([
  ['a month that does not add up', [['erp_accounts_closing', 'turn = 1', { figures: (was) => was.replace(`"end":"${WORTH}"`, '"end":"591.43"') }]], [`Books: The month in figures through 2027-03-31: 0 at the start and ${WORTH} of changes, and 591.43 at the end`]],
  ['the start of a month', [['erp_accounts_closing', 'turn = 4', { figures: (was) => was.replace(`"start":"${WORTH}"`, '"start":"591.43"') }]],
    [`Books: The month in figures through 2027-03-31: 591.43 at the start and 0 of changes, and ${WORTH} at the end`, `Books: The month in figures through 2027-03-31: 591.43 at the start, and the value rows before it add up to ${WORTH}`]],
  ['the end of a month', [['erp_accounts_closing', 'turn = 4', { figures: (was) => was.replaceAll(`"${WORTH}"`, '"591.43"') }]], [
    `Books: The month in figures through 2027-03-31: 591.43 at the end, and the value rows through that day add up to ${WORTH}`, `Books: The month in figures through 2027-03-31: 591.43 at the start, and the value rows before it add up to ${WORTH}`,
  ]],
  ['a journal that does not balance', [['erp_export_row', exported('AE-000001', 'cost_journal', `booked_for = 'own_use'`), { debit: 0.37 }]], ['Books: AE-000001: the cost journal of 2027-03-31 through 2027-03-31 has 1053.15 of debit and 1053.14 of credit']],
  ['a journal with another stock value', [['erp_export_row', exported('AE-000001', 'cost_journal', `booked_for = 'stock'`), { debit: 592.42 }], ['erp_export_row', exported('AE-000001', 'cost_journal', `booked_for = 'cost_of_goods'`), { credit: 351.14 }]],
    [`Books: The cost journals through 2027-03-31 book 592.42 of stock, and it is worth ${WORTH}`]],
  ['a bill that is in no export', [['erp_purchase_bill', `bill_number = 'PB-000002'`, { accounting_export: null }]],
    ['Books: AE-000001: PB-000002 is missing', 'Books: AE-000001: a row for PB-000002, which it does not hold', 'Books: AE-000003: PB-000002 is missing']],
  ['an opening bill in an export', [['erp_sales_bill', `bill_number = 'SB-000012'`, { accounting_export: '(AE-000001)' }]], ['Books: AE-000001: SB-000012 is in it and does not belong there', 'Books: AE-000001: SB-000012 is on 0 rows']],
  ['a write-off that is in no export', [['erp_export_match', `payable_entry in (select id from erp_payable_entry where kind = 'written_off')`, { payable_entry: null }]], [
    'Books: AE-000001: write-off on PB-000001 of 2027-03-24 is missing', 'Books: AE-000001: 2 rows of matches and write-offs of suppliers, and it holds 1', 'Books: AE-000001: matches and write-offs of suppliers with 106, and their entries come to 100',
    'Books: AE-000003: write-off on PB-000001 of 2027-03-24 is missing',
  ]],
  ['a bill that is in it twice', [['erp_export_row', exported('AE-000001', 'purchase_bills', `document = 'PB-000002'`), { document: 'PB-000001' }]], ['Books: AE-000001: PB-000001 is on 2 rows', 'Books: AE-000001: PB-000002 is on 0 rows']],
  ['the total of a bill', [['erp_export_row', exported('AE-000001', 'purchase_bills', `document = 'PB-000001'`), { total: 136.5 }]], ['Books: AE-000001: PB-000001 with 136.5, and its total is 136.4']],
  ['its amount in company currency', [['erp_export_row', exported('AE-000001', 'purchase_bills', `document = 'PB-000002'`), { company_amount: 0.11 }]], ['Books: AE-000001: the company amount of PB-000002 with 0.11, and on it stands 0.14']],
  ['its lines', [['erp_export_row', exported('AE-000001', 'purchase_bill_lines', `document = 'PB-000001'`), { amount: 125 }]], ['Books: AE-000001: the lines of PB-000001 with 125, and its row has 124']],
  ['its taxes', [['erp_export_row', exported('AE-000001', 'purchase_bill_taxes', `document = 'PB-000001'`), { tax: 12.5 }]], ['Books: AE-000001: the taxes of PB-000001 with 12.5, and its row has 12.4']],
  ['a payment', [['erp_export_row', exported('AE-000001', 'supplier_payments', `document = 'SP-000001'`), { amount: -100 }]], ['Books: AE-000001: SP-000001 with -100, and its amount is 100']],
  ['a match', [['erp_export_row', exported('AE-000001', 'matches', `document = 'PB-000001' and kind = 'match'`), { amount: 99 }]], ['Books: AE-000001: matches and write-offs of suppliers with 105, and their entries come to 106']],
], { costsAreWorkedOut: true }));

const LATER = '2027-04-03T09:00:00Z';
describe('10. nothing posted changes', () => {
  each([
    ['a document', [['erp_purchase_bill', `bill_number = 'PB-000001'`, { supplier_bill_number: 'M-2' }]], ['Posted: PB-000001: its supplier_bill_number was M-1 and is M-2']],
    ['a line', [['erp_delivery_line', lineOf('delivery', 'DL-000001'), { unit: 'KGM' }]], ['Posted: DL-000001 line 1: its unit was H87 and is KGM']],
    ['a row of a ledger', [['erp_stock_ledger', `source_document_number = 'SM-000002'`, { unit: 'KGM' }]], ['Posted: The row of SM-000002 of 2027-03-02 in erp_stock_ledger: its unit was H87 and is KGM']],
    ['a line that is gone', [['erp_stock_movement_line', lineOf('stock_movement', 'SM-000002'), { stock_movement: 'nowhere' }]],
      ['Posted: SM-000002 line 1 was posted and is gone', 'Stock: SM-000002 line 1, SCREW: the ledger has -7 in MAIN on 2027-03-02, and no posted line moves that']],
    ['reversed without a reversal', [['erp_cost_entry', `entry_number = 'CE-000001'`, { status: 'reversed' }]], ['Posted: CE-000001: its status was posted and is reversed']],
    ['in an export that does not exist', [['erp_sales_bill', `bill_number = 'SB-000004'`, { accounting_export: 'nowhere' }]], ['Posted: SB-000004: its accounting_export was empty and is nowhere']],
    ['a due date may be changed', [['erp_sales_bill', `bill_number = 'SB-000002'`, { due_date: '2027-05-01' }]], []],
  ], { memory });
  // Accounts were closed through 31 March on 2 April.
  each([
    ['a movement in a closed period', [['erp_stock_ledger', `source_document_number = 'SM-000002'`, { posted_at: LATER }]], ['Closed: The row of SM-000002 of 2027-03-02 in erp_stock_ledger was posted into the accounts closed through 2027-03-31']],
    ['a bill in a closed period', [['erp_purchase_bill', `bill_number = 'PB-000003'`, { posted_at: LATER }]], ['Closed: PB-000003 of 2027-03-20 was posted into the accounts closed through 2027-03-31']],
    ['a movement where only stock is closed', [['erp_stock_ledger', `source_document_number = 'SC-000001'`, { posted_at: LATER }], ['erp_stock_closing', `closed_through = '2027-03-31'`, { closed_through: '2027-04-01' }]],
      ['Closed: The row of SC-000001 of 2027-04-01 in erp_stock_ledger was posted into the stock closed through 2027-04-01']],
  ]);
  it('and every mistake is taken out again', async () => expect(await whatDoesNotAddUp(company.database, { memory, costsAreWorkedOut: true })).toEqual([]));
});
