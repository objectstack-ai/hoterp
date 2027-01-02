import { vi } from 'vitest';
import type { Answer, User } from '../kit/app';
import type { TestDatabase } from '../kit/database';
import type { Day } from './company';

/** Who works in the company of reconciliation.test.ts, and with which permission set. */
export const PEOPLE = {
  masterData: 'erp_master_data', clerk: 'erp_stock_clerk', manager: 'erp_stock_manager', sales: 'erp_sales', purchasing: 'erp_purchasing', production: 'erp_production', shopFloor: 'erp_shop_floor',
  inspector: 'erp_inspector', qualityManager: 'erp_quality_manager', accounts: 'erp_accounts', accountsManager: 'erp_accounts_manager',
};
export type Person = keyof typeof PEOPLE;
type Row = Record<string, any>;
const [PIECE, BOX, METRE] = ['H87', 'XBX', 'MTR'];
/** The day on which everything is entered. What happened in March is dated back, as it is in a company that catches up with its paper. */
export const TODAY = '2027-04-01';
const march = (day: number) => `2027-03-${String(day).padStart(2, '0')}`;

/** A varied and short run of business, with every button pressed by whoever has the right to. `seen` is called at moments between, when everything has to add up too. */
export const doBusiness = async (day: Day<Person>, tomorrow: () => Promise<Day<Person>>, database: TestDatabase, seen: (moment: string) => Promise<void>) => {
  let { people } = day;
  const ids: Record<string, string> = {};
  const well = (answer: Answer, what: string) => {
    if (!answer.ok) throw new Error(`${what}: ${answer.status} ${answer.code} ${answer.message}`);
    return answer.data;
  };
  const press = async (by: User, object: string, action: string, id: string, params: Row = {}) => well(await by.action(object, action, params, id), action);
  const ticked = async (by: User, object: string, action: string, chosen: string[], params: Row = {}) =>
    well(await by.call('POST', `/actions/${object}/${action}`, { params: { ...params, _selectedIds: chosen } }), action);
  const change = async (by: User, object: string, id: string, values: Row) => well(await by.call('PATCH', `/data/${object}/${id}`, values), `change ${object}`);
  const find = (sql: string) => database.query<Row>(sql);
  const only = async (sql: string) => {
    const rows = await find(sql);
    if (rows.length !== 1) throw new Error(`${rows.length} rows: ${sql}`);
    return rows[0];
  };
  const soon = <T>(look: () => Promise<T>) => vi.waitFor(look, { timeout: 60_000, interval: 300 });

  /** A document with its lines, not posted yet. */
  const entered = async (by: User, object: string, values: Row, lines: Row[]) => {
    const { id } = await by.create(object, values);
    const made: string[] = [];
    for (const line of lines) made.push((await by.create(`${object}_line`, { [object.slice(4)]: id, ...line })).id);
    return { id, lines: made };
  };
  const moved = async (by: User, values: Row, lines: Row[]) => {
    const { id } = await entered(by, 'erp_stock_movement', values, lines);
    await press(by, 'erp_stock_movement', 'erp_post_movement', id);
    return id;
  };
  const ordered = async (side: 'sales' | 'purchase', values: Row, lines: Row[]) => {
    const [object, by] = side === 'sales' ? ['erp_sales_order', people.sales] as const : ['erp_purchase_order', people.purchasing] as const;
    const order = await entered(by, object, { warehouse: ids.MAIN, ...values }, lines);
    await press(by, object, `erp_confirm_${side}_order`, order.id);
    return order;
  };
  /** Goods come in or go out for lines of orders: `[order line, quantity, more]`. */
  const goods = async (object: 'erp_purchase_receipt' | 'erp_delivery', values: Row, lines: [string, number, Row?][]) => {
    const document = await entered(people.clerk, object, { warehouse: ids.MAIN, ...values }, lines.map(([order_line, quantity, more]) => ({ order_line, quantity, ...more })));
    await press(people.clerk, object, object === 'erp_delivery' ? 'erp_post_delivery' : 'erp_post_receipt', document.id);
    return document;
  };
  /** The draft that a button makes of ticked rows: what is typed over on it, and Post. */
  const billed = async (side: 'sales' | 'purchase', object: string, button: string, chosen: string[], values: Row, lines: Row[] = []) => {
    const bill = `erp_${side}_bill`;
    const id = (await ticked(people.accounts, object, button, chosen)).drafts[0].id as string;
    const own = await find(`select id from ${bill}_line where ${bill.slice(4)} = '${id}' order by line_number`);
    for (const [i, line] of lines.entries()) {
      if (own[i]) await change(people.accounts, `${bill}_line`, own[i].id, line);
      else await people.accounts.create(`${bill}_line`, { [bill.slice(4)]: id, ...line });
    }
    const { total } = await change(people.accounts, bill, id, values).then(() => only(`select total from ${bill} where id = '${id}'`));
    if (side === 'purchase') await change(people.accounts, bill, id, { total_on_paper: Number(total) });
    return id;
  };
  const postBill = (side: 'sales' | 'purchase', id: string, by = people.accounts) => press(by, `erp_${side}_bill`, `erp_post_${side}_bill`, id);
  const openItem = async (of: 'receivable' | 'payable', document: string) => (await only(`select id from erp_${of} where source_record = '${document}' and kind <> 'deposit'`)).id as string;
  const paid = async (side: 'customer' | 'supplier', party: string, amount: number, payment_date: string, lines: Row[], more: Row = {}) => {
    const object = `erp_${side}_payment`;
    const { id } = await entered(people.accounts, object, { [side]: ids[party], amount, payment_date, money_account: ids.Bank, ...more }, lines);
    await press(people.accounts, object, `erp_post_${side}_payment`, id);
    return id;
  };
  const inspectionOf = async (source: string) => (await only(`select id from erp_inspection where source_record = '${source}' and status = 'open'`)).id as string;
  const finished = (inspection: string, rejected: Row = {}) => press(people.inspector, 'erp_inspection', 'erp_finish_inspection', inspection, rejected);
  const newest = async (table: string, where: string) => (await find(`select * from ${table} where ${where} order by created_at desc limit 1`))[0];
  const operation = async (order: string, number: number) => (await only(`select id from erp_work_order_operation where work_order = '${order}' and operation_number = ${number}`)).id as string;
  const reported = async (order: string, number: number, values: Row, on: string) => {
    const { id } = await people.shopFloor.create('erp_production_report', { work_order: order, operation: await operation(order, number), report_date: on, ...values });
    await press(people.shopFloor, 'erp_production_report', 'erp_post_production_report', id);
    return id;
  };

  // The company.
  well(await day.owner.call('PUT', '/../settings/localization', { currency: 'USD' }), 'currency'); // outside /api/v1
  const make = async (by: User, object: string, records: Row[]) => {
    for (const values of records) ids[values.code ?? values.name] = (await by.create(object, values)).id;
  };
  const keeper = (await only(`select id from sys_user where email = 'manager@example.com'`)).id;
  const responsible = (await only(`select id from sys_user where email = 'qualitymanager@example.com'`)).id;
  await make(people.masterData, 'erp_warehouse', [{ code: 'MAIN', name: 'Main', keeper }, { code: 'SHOP', name: 'Shop', keeper }]);
  await make(people.accountsManager, 'erp_tax_rate', [{ name: '10 percent', percentage: 10 }, { name: 'Duty', percentage: 8.25, counts_as_cost: true }]);
  await make(people.accountsManager, 'erp_bill_category', [{ name: 'Freight', account: '6100' }]);
  await make(people.accountsManager, 'erp_money_account', [{ name: 'Bank', kind: 'bank', currency: 'USD' }]);
  await people.accountsManager.create('sys_exchange_rate', { currency: 'EUR', rate: 0.8, effective_date: march(1) });
  const settings = await only('select id from erp_settings');
  await change(people.accountsManager, 'erp_settings', settings.id, { stock_account: '1200', received_not_billed_account: '2100', cost_of_goods_account: '5000', scrap_account: '5100', production_account: '5200' });
  await make(people.qualityManager, 'erp_inspection_plan', [{ name: 'Look', responsible }]);
  await make(people.masterData, 'erp_supplier', [{ code: 'MILL', name: 'Mill' }, { code: 'METALCO', name: 'Metalco' }, { code: 'COATCO', name: 'Coatco' }, { code: 'HOLZ', name: 'Holz', currency: 'EUR' }].map((one) => ({ currency: 'USD', ...one })));
  await make(people.masterData, 'erp_customer', [{ code: 'NORTH', name: 'North', currency: 'USD' }, { code: 'SOUTH', name: 'South', currency: 'USD' }]);
  await make(people.masterData, 'erp_item', [
    { code: 'DESK', name: 'Desk' }, { code: 'FRAME', name: 'Frame' }, { code: 'TOP', name: 'Top' }, { code: 'SCREW', name: 'Screw' }, { code: 'TUBE', name: 'Tube', base_unit: METRE, decimals: 1, batch_tracked: true },
    { code: 'LEG', name: 'Leg' }, { code: 'COATING', name: 'Coating', kind: 'service' }, { code: 'DELIVERY', name: 'Delivery', kind: 'service' },
  ].map((one) => ({ base_unit: PIECE, decimals: 0, tax_rate: ids['10 percent'], ...one })));
  await people.masterData.create('erp_item_unit', { item: ids.SCREW, unit: BOX, base_units_per_unit: 200 });
  for (const [item, plans] of [['TOP', { inspect_when_received: ids.Look }], ['DESK', { inspect_when_returned: ids.Look }]] as const) await change(people.qualityManager, 'erp_item', ids[item], plans);
  for (const batch_number of ['T1', 'T2']) ids[batch_number] = (await people.masterData.create('erp_batch', { item: ids.TUBE, batch_number })).id;
  await make(people.production, 'erp_work_center', [{ code: 'WELD', name: 'Welding' }, { code: 'BENCH', name: 'Bench' }, { code: 'OUT', name: 'Coatco', supplier: ids.COATCO }]);
  const billOf = async (item: string, operations: Row[], lines: Row[]) => {
    const { id } = await people.production.create('erp_bill_of_materials', { item: ids[item], makes: 1 });
    for (const one of operations) await people.production.create('erp_bill_of_materials_operation', { bill: id, ...one });
    for (const one of lines) await people.production.create('erp_bill_of_materials_line', { bill: id, ...one });
    await press(people.production, 'erp_bill_of_materials', 'erp_activate_bill', id);
  };
  await billOf('FRAME', [
    { operation_number: 10, name: 'Weld', work_center: ids.WELD, setup_minutes: 10, minutes: 6, reported: true }, { operation_number: 20, name: 'Coat', work_center: ids.OUT, service: ids.COATING },
  ], [{ item: ids.TUBE, quantity: 2.4, waste_percent: 5 }]);
  await billOf('DESK', [{ operation_number: 10, name: 'Assemble', work_center: ids.BENCH, minutes: 30, reported: true, plan: ids.Look }], [
    { item: ids.FRAME, quantity: 1 }, { item: ids.TOP, quantity: 1 }, { item: ids.SCREW, quantity: 8, waste_percent: 5 },
  ]);
  await seen('before anything has happened');

  // Goods without an order: opening stock, a sale, a purchase that is billed later, own use, a transfer and a movement that is reversed.
  await moved(people.manager, { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: ids.MAIN, movement_date: march(1) }, [{ item: ids.SCREW, quantity: 5, unit: BOX, unit_cost: 10 }, { item: ids.TOP, quantity: 4, unit_cost: 18 }, { item: ids.DESK, quantity: 5, unit_cost: 90 }]);
  await moved(people.clerk, { movement_type: 'issue', reason: 'own_use', from_warehouse: ids.MAIN, movement_date: march(2) }, [{ item: ids.SCREW, quantity: 7 }]);
  const bought = await moved(people.manager, { movement_type: 'receipt', reason: 'purchase', to_warehouse: ids.MAIN, supplier: ids.METALCO, movement_date: march(2) }, [{ item: ids.SCREW, quantity: 100, unit_cost: 0.06 }]);
  const sold = await moved(people.clerk, { movement_type: 'issue', reason: 'sale', from_warehouse: ids.MAIN, customer: ids.SOUTH, movement_date: march(3) }, [{ item: ids.SCREW, quantity: 50 }]);
  await moved(people.clerk, { movement_type: 'transfer', from_warehouse: ids.MAIN, to_warehouse: ids.SHOP, movement_date: march(3) }, [{ item: ids.SCREW, quantity: 20 }]);
  const wrong = await moved(people.manager, { movement_type: 'issue', reason: 'scrap', from_warehouse: ids.MAIN, movement_date: march(4) }, [{ item: ids.SCREW, quantity: 30 }]);
  await press(people.manager, 'erp_stock_movement', 'erp_reverse_movement', wrong, { movement_date: march(5) });
  await seen('after goods without an order');

  // Orders. A deposit is paid for the first one.
  const north = await ordered('sales', { customer: ids.NORTH, order_date: march(1), deposit_percent: 30 }, [
    { item: ids.DESK, quantity: 10, price: 300, promised_on: march(19) }, { item: ids.SCREW, quantity: 1, unit: BOX, price: 15 }, { item: ids.DELIVERY, quantity: 1, price: 50 },
  ]);
  const south = await ordered('sales', { customer: ids.SOUTH, order_date: march(1) }, [{ item: ids.DESK, quantity: 4, price: 320, discount: 5, promised_on: march(22) }]);
  const third = await ordered('sales', { customer: ids.SOUTH, order_date: march(2) }, [{ item: ids.SCREW, quantity: 40, price: 0.1 }]);
  await paid('customer', 'NORTH', 1011.45, march(3), [{ order: north.id, amount: 1011.45 }]);
  const tops = await ordered('purchase', { supplier: ids.MILL, order_date: march(1) }, [{ item: ids.TOP, quantity: 13, price: 20 }]);
  const tubes = await ordered('purchase', { supplier: ids.METALCO, order_date: march(1) }, [{ item: ids.TUBE, quantity: 50, price: 3 }]);
  const screws = await ordered('purchase', { supplier: ids.HOLZ, order_date: march(1) }, [{ item: ids.SCREW, quantity: 3, unit: BOX, price: 9.99, tax_rate: ids.Duty }]);
  await goods('erp_purchase_receipt', { supplier: ids.METALCO, receipt_date: march(8) }, [[tubes.lines[0], 30, { batch: ids.T1 }], [tubes.lines[0], 10, { batch: ids.T2 }]]);
  await goods('erp_purchase_receipt', { supplier: ids.HOLZ, receipt_date: march(8) }, [[screws.lines[0], 2]]);
  const top = await goods('erp_purchase_receipt', { supplier: ids.MILL, receipt_date: march(10) }, [[tops.lines[0], 13]]);
  await seen('while tops wait to be inspected');
  await finished(await inspectionOf(top.id), { rejected: 3, reason: 'material', what_is_wrong: 'Scratched' });
  const badTops = await newest('erp_hold', `source_record = '${top.id}'`);
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_return_to_supplier', badTops.id, { quantity: 2, replacement: true });
  const back = await newest('erp_purchase_receipt', `kind = 'return'`);
  await press(people.clerk, 'erp_purchase_receipt', 'erp_post_receipt', back.id);
  await goods('erp_purchase_receipt', { supplier: ids.MILL }, [[tops.lines[0], 2]]).then(({ id }) => inspectionOf(id)).then((one) => finished(one));
  await seen('with a top still held');

  // Frames: material by hand from two batches, one of them brought back; welding; and coating by a supplier.
  const frames = await people.production.create('erp_work_order', { product: ids.FRAME, quantity: 15, product_warehouse: ids.MAIN, material_warehouse: ids.MAIN, start_on: march(8) });
  await press(people.production, 'erp_work_order', 'erp_release_work_order', frames.id);
  const material = (await only(`select id from erp_work_order_material where work_order = '${frames.id}'`)).id;
  const issued = async (kind: 'issue' | 'return', on: string, values: Row, lines: Row[]) => {
    const { id } = await entered(people.clerk, 'erp_material_issue', { kind, work_order: frames.id, issue_date: on, warehouse: ids.MAIN, ...values }, lines);
    await press(people.clerk, 'erp_material_issue', 'erp_post_material_issue', id);
    return id;
  };
  await issued('issue', march(9), {}, [{ material, batch: ids.T1, quantity: 30 }, { material, batch: ids.T2, quantity: 7.8 }]);
  await issued('return', march(12), {}, [{ material, batch: ids.T2, quantity: 1.8 }]);
  const mistaken = await reported(frames.id, 10, { good_quantity: 2, minutes: 5 }, march(9));
  await press(people.production, 'erp_production_report', 'erp_reverse_production_report', mistaken, { report_date: march(10) });
  await reported(frames.id, 10, { good_quantity: 15, scrapped_quantity: 1, scrap_reason: 'work', minutes: 105 }, march(10));
  const coat = await operation(frames.id, 20);
  await ticked(people.purchasing, 'erp_work_order_operation', 'erp_order_outside_work', [coat]);
  const coating = await newest('erp_purchase_order', `supplier = '${ids.COATCO}'`);
  const coatingLine = (await only(`select id from erp_purchase_order_line where purchase_order = '${coating.id}'`)).id;
  await change(people.purchasing, 'erp_purchase_order_line', coatingLine, { price: 6 });
  await press(people.purchasing, 'erp_purchase_order', 'erp_confirm_purchase_order', coating.id);
  await issued('issue', march(11), { work_order_operation: coat, pieces_quantity: 12 }, []);
  await seen('while frames are at the supplier');
  // Twelve went on paper and fourteen come back: the other two must have gone without it.
  await goods('erp_purchase_receipt', { supplier: ids.COATCO, receipt_date: march(15) }, [[coatingLine, 13, { scrapped_quantity: 1, scrap_reason: 'work' }]]);
  await seen('with frames from the supplier');

  // Desks, which are inspected at their only operation. Two are held: one is scrapped, and one still waits for a decision when all is over.
  const desks = await people.production.create('erp_work_order', { product: ids.DESK, quantity: 13, product_warehouse: ids.MAIN, material_warehouse: ids.MAIN, sales_order_line: north.lines[0] });
  await press(people.production, 'erp_work_order', 'erp_release_work_order', desks.id);
  const first = await reported(desks.id, 10, { good_quantity: 8, minutes: 240 }, march(17));
  await finished(await inspectionOf(first), { rejected: 2, reason: 'work', what_is_wrong: 'It wobbles' });
  const badDesks = await newest('erp_hold', `source_record = '${first}'`);
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_scrap', badDesks.id, { quantity: 1, note: 'Broken' });
  const second = await reported(desks.id, 10, { good_quantity: 5, minutes: 150 }, march(18));
  await finished(await inspectionOf(second));
  await seen('with a desk held at its operation');

  // Deliveries. One is reversed, and a desk comes back and is scrapped.
  await goods('erp_delivery', { customer: ids.NORTH }, [[north.lines[0], 6], [north.lines[1], 1], [north.lines[2], 1]]);
  const never = await goods('erp_delivery', { customer: ids.SOUTH }, [[south.lines[0], 2]]);
  await press(people.manager, 'erp_delivery', 'erp_reverse_delivery', never.id);
  const last = await goods('erp_delivery', { customer: ids.SOUTH }, [[south.lines[0], 4]]);
  await press(people.clerk, 'erp_delivery', 'erp_return_delivery', last.id);
  const returned = await newest('erp_delivery', `kind = 'return'`);
  await change(people.clerk, 'erp_delivery_line', (await only(`select id from erp_delivery_line where delivery = '${returned.id}'`)).id, { quantity: 1 });
  await press(people.clerk, 'erp_delivery', 'erp_post_delivery', returned.id);

  // Bills to customers, a credit, money, and what is undone again.
  const firstBill = await billed('sales', 'erp_sales_order', 'erp_bill_sales_orders', [north.id], {}, [{}, {}, {}, { category: ids.Freight, description: 'By express', quantity: 1, price: 12.34, tax_rate: ids['10 percent'] }]);
  await seen('with a draft');
  await postBill('sales', firstBill);
  await seen('after the first bill');
  await finished(await inspectionOf(returned.id), { rejected: 1, reason: 'damaged_on_the_way', what_is_wrong: 'A leg is off' });
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_scrap', (await newest('erp_hold', `source_record = '${returned.id}'`)).id, { note: 'Not worth repairing' });
  const secondBill = await billed('sales', 'erp_sales_order', 'erp_bill_sales_orders', [south.id], {});
  await postBill('sales', secondBill);
  const plainBill = await billed('sales', 'erp_stock_movement', 'erp_bill_sold_goods', [sold], { bill_date: march(3) }, [{ price: 0.17 }]);
  await postBill('sales', plainBill);
  await press(people.accountsManager, 'erp_sales_bill', 'erp_reverse_sales_bill', plainBill, { bill_date: march(20) });
  const cheaper = (await press(people.accounts, 'erp_sales_bill', 'erp_credit_sales_bill', firstBill, { price_only: true })).drafts[0].id;
  for (const { id, line_number } of await find(`select id, line_number from erp_sales_bill_line where sales_bill = '${cheaper}'`)) {
    if (Number(line_number) === 1) await change(people.accounts, 'erp_sales_bill_line', id, { price: 33.33 });
    else well(await people.accounts.call('DELETE', `/data/erp_sales_bill_line/${id}`), 'delete');
  }
  await postBill('sales', cheaper);
  const nothing = await paid('customer', 'NORTH', 500, march(24), []);
  await press(people.accountsManager, 'erp_customer_payment', 'erp_reverse_customer_payment', nothing, { payment_date: march(25) });
  const item = await openItem('receivable', secondBill);
  await paid('customer', 'SOUTH', 900, TODAY, [{ receivable: item, amount: 900, written_off: 2.5, write_off_reason: 'bank_charge' }]);
  const written = await only(`select id from erp_receivable_entry where kind = 'written_off'`);
  await ticked(people.accounts, 'erp_receivable_entry', 'erp_undo_receivable_entry', [written.id]);
  await seen('after money from customers');

  // Suppliers' bills: dearer than agreed, with a cent typed over, in euros with a tax that is a cost, with freight that is spread, and a credit for what went back.
  const dearer = await billed('purchase', 'erp_purchase_order', 'erp_bill_purchase_orders', [tubes.id], { bill_date: march(10), supplier_bill_number: 'M-1' }, [{ price: 3.1 }]);
  await press(people.purchasing, 'erp_purchase_bill', 'erp_accept_difference', dearer);
  await postBill('purchase', dearer);
  await postBill('purchase', await billed('purchase', 'erp_purchase_order', 'erp_bill_purchase_orders', [screws.id], { bill_date: march(12), supplier_bill_number: 'H-1' }));
  const topsBill = await billed('purchase', 'erp_purchase_receipt', 'erp_bill_receipts', [top.id], { bill_date: march(20), supplier_bill_number: 'B-1' }, [{}, { category: ids.Freight, description: 'Freight', quantity: 1, price: 13, tax_rate: ids['10 percent'] }]);
  const typed = await only(`select id, tax from erp_purchase_bill_tax where purchase_bill = '${topsBill}'`);
  await change(people.accounts, 'erp_purchase_bill_tax', typed.id, { tax: Number((Number(typed.tax) + 0.01).toFixed(2)) });
  await change(people.accounts, 'erp_purchase_bill', topsBill, { total_on_paper: Number((await only(`select total from erp_purchase_bill where id = '${topsBill}'`)).total) });
  await postBill('purchase', topsBill);
  await postBill('purchase', await billed('purchase', 'erp_stock_movement', 'erp_bill_bought_goods', [bought], { bill_date: march(4), supplier_bill_number: 'M-0' }));
  const freight = (await only(`select id from erp_purchase_bill_line where purchase_bill = '${topsBill}' and category is not null`)).id;
  const entry = await entered(people.accounts, 'erp_cost_entry', { kind: 'added_cost', spread: 'by_value', entry_date: march(20), purchase_bill_line: freight }, [{ receipt_line: top.lines[0] }, { movement_line: (await only(`select id from erp_stock_movement_line where stock_movement = '${bought}'`)).id }]);
  await press(people.accounts, 'erp_cost_entry', 'erp_post_cost_entry', entry.id);
  await paid('supplier', 'METALCO', 100, march(24), [{ payable: await openItem('payable', dearer), amount: 100, written_off: 6, write_off_reason: 'early_payment_discount' }]);
  await seen('after money to suppliers');

  // What the rules have a special case for. Goods that a customer brings back after their bill, credited in two parts of which one is taken back; a line below zero; what is settled outside.
  const more = await goods('erp_delivery', { customer: ids.NORTH }, [[north.lines[0], 4]]);
  await postBill('sales', await billed('sales', 'erp_sales_order', 'erp_bill_sales_orders', [north.id], {}, [{}, { category: ids.Freight, description: 'Fetched by the customer', quantity: -1, price: 7.77, tax_rate: ids['10 percent'] }]));
  await press(people.clerk, 'erp_delivery', 'erp_return_delivery', more.id);
  const fromNorth = await newest('erp_delivery', `kind = 'return'`);
  await change(people.clerk, 'erp_delivery_line', (await only(`select id from erp_delivery_line where delivery = '${fromNorth.id}'`)).id, { quantity: 3 });
  await press(people.clerk, 'erp_delivery', 'erp_post_delivery', fromNorth.id);
  await finished(await inspectionOf(fromNorth.id));
  const credited = async (side: 'sales' | 'purchase', order: string, quantity: number, values: Row = {}, line: Row = {}) => {
    const id = await billed(side, `erp_${side}_order`, `erp_credit_${side}_orders`, [order], values, [{ quantity, ...line }]);
    await postBill(side, id);
    return id;
  };
  await credited('sales', north.id, 1);
  const secondCredit = await credited('sales', north.id, 1);
  await credited('sales', north.id, 1);
  await press(people.accountsManager, 'erp_sales_bill', 'erp_reverse_sales_bill', secondCredit);
  const given = await moved(people.clerk, { movement_type: 'issue', reason: 'sale', from_warehouse: ids.MAIN, customer: ids.SOUTH }, [{ item: ids.SCREW, quantity: 10 }]);
  const gift = (await only(`select id from erp_stock_movement_line where stock_movement = '${given}'`)).id;
  const settled = (await ticked(people.accountsManager, 'erp_stock_movement_line', 'erp_settle_sold_lines', [gift], { note: 'A gift' })).drafts[0].id;
  await change(people.accountsManager, 'erp_sales_bill_line', (await only(`select id from erp_sales_bill_line where sales_bill = '${settled}'`)).id, { price: 0.05 });
  await postBill('sales', settled, people.accountsManager);
  await seen('after credits with a quantity');

  // What was open before HotERP, a match by hand that is undone and made again, money paid back, and an amount that nobody will pay.
  const opening = await people.accountsManager.create('erp_sales_bill', { customer: ids.SOUTH, kind: 'opening', opening_amount: 70, bill_date: march(1), reference: 'OLD-1' });
  await postBill('sales', opening.id, people.accountsManager);
  const twice = await people.accountsManager.create('erp_sales_bill', { customer: ids.SOUTH, kind: 'opening', opening_amount: 71, bill_date: march(1), reference: 'OLD-2' });
  await postBill('sales', twice.id, people.accountsManager);
  await press(people.accountsManager, 'erp_sales_bill', 'erp_reverse_sales_bill', twice.id);
  const onAccount = await paid('customer', 'SOUTH', 50, march(28), []);
  const [old, unused] = [await openItem('receivable', opening.id), await openItem('receivable', onAccount)];
  const matched = async () => {
    await ticked(people.accounts, 'erp_receivable', 'erp_match_receivables', [old, unused]);
    return (await newest('erp_receivable_entry', `receivable = '${old}' and kind = 'matched'`)).id as string;
  };
  await ticked(people.accounts, 'erp_receivable_entry', 'erp_undo_receivable_entry', [await matched()]);
  await matched();
  await ticked(people.accountsManager, 'erp_receivable', 'erp_write_off_receivables', [old], { reason: 'will_not_be_paid' });
  const tooMuch = await paid('customer', 'NORTH', 30, TODAY, []);
  await paid('customer', 'NORTH', 20, TODAY, [{ receivable: await openItem('receivable', tooMuch), amount: 20 }], { kind: 'paid_back' });
  await seen('with a match made twice');

  // A supplier is billed for goods that never come, takes goods back and credits a part, and a cost entry is reversed.
  const early = await ordered('purchase', { supplier: ids.HOLZ }, [{ item: ids.TOP, quantity: 6, price: 17.77, tax_rate: ids.Duty }]);
  const ahead = await entered(people.accounts, 'erp_purchase_bill', { supplier: ids.HOLZ, bill_date: TODAY, supplier_bill_number: 'H-2' }, [{ order_line: early.lines[0], quantity: 6 }]);
  await change(people.accounts, 'erp_purchase_bill', ahead.id, { total_on_paper: Number((await only(`select total from erp_purchase_bill where id = '${ahead.id}'`)).total) });
  await postBill('purchase', ahead.id);
  await seen('billed and not here');
  const come = await goods('erp_purchase_receipt', { supplier: ids.HOLZ }, [[early.lines[0], 5]]);
  await finished(await inspectionOf(come.id));
  await press(people.clerk, 'erp_purchase_receipt', 'erp_return_receipt', come.id);
  const toHolz = await newest('erp_purchase_receipt', `kind = 'return'`);
  await change(people.clerk, 'erp_purchase_receipt_line', (await only(`select id from erp_purchase_receipt_line where purchase_receipt = '${toHolz.id}'`)).id, { quantity: 2 });
  await press(people.clerk, 'erp_purchase_receipt', 'erp_post_receipt', toHolz.id);
  await press(people.purchasing, 'erp_purchase_order', 'erp_close_purchase_order', early.id);
  await credited('purchase', early.id, 1, { supplier_bill_number: 'HC-1' });
  await credited('purchase', early.id, 1, { supplier_bill_number: 'HC-2' }, { amount: 15.5 });
  const wrongCome = await goods('erp_purchase_receipt', { supplier: ids.MILL }, [[(await ordered('purchase', { supplier: ids.MILL }, [{ item: ids.TOP, quantity: 2, price: 21 }])).lines[0], 2]]);
  await press(people.manager, 'erp_purchase_receipt', 'erp_reverse_receipt', wrongCome.id);
  const again = await entered(people.accounts, 'erp_cost_entry', { kind: 'added_cost', spread: 'by_quantity', entry_date: TODAY, amount: 10 }, [{ receipt_line: come.lines[0] }]);
  await press(people.accounts, 'erp_cost_entry', 'erp_post_cost_entry', again.id);
  await press(people.accountsManager, 'erp_cost_entry', 'erp_reverse_cost_entry', again.id);
  await seen('after what suppliers took back');

  // Goods put aside by hand and looked at again; legs that are coated outside and inspected after it, one scrapped, taken back and scrapped again; pieces that came back as they were.
  const balance = await only(`select id from erp_stock_balance where item = '${ids.SCREW}' and warehouse = '${ids.SHOP}'`);
  await press(people.clerk, 'erp_stock_balance', 'erp_hold_goods', balance.id, { quantity: 5, reason: 'material', what_is_wrong: 'Rusty' });
  const rusty = (await newest('erp_hold', `warehouse = '${ids.SHOP}'`)).id;
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_inspect_again', rusty, { quantity: 3, plan: ids.Look, note: 'Cleaned' });
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_good_after_all', rusty, { quantity: 1 });
  // The last of them is reworked at the desks, and comes back: it is held again.
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_rework', rusty, { quantity: 1, work_order: desks.id });
  await press(people.clerk, 'erp_material_issue', 'erp_post_material_issue', (await newest('erp_material_issue', `work_order = '${desks.id}'`)).id);
  await seen('with a screw out for rework');
  await press(people.clerk, 'erp_work_order', 'erp_return_materials', desks.id);
  await press(people.clerk, 'erp_material_issue', 'erp_post_material_issue', (await newest('erp_material_issue', `work_order = '${desks.id}' and kind = 'return'`)).id);
  await billOf('LEG', [
    { operation_number: 10, name: 'Cut', work_center: ids.BENCH, minutes: 1, reported: true }, { operation_number: 20, name: 'Coat legs', work_center: ids.OUT, service: ids.COATING, plan: ids.Look },
    { operation_number: 30, name: 'Pack', work_center: ids.BENCH, minutes: 1, reported: true },
  ], [{ item: ids.SCREW, quantity: 2 }]);
  const legs = await people.production.create('erp_work_order', { product: ids.LEG, quantity: 8, product_warehouse: ids.MAIN, material_warehouse: ids.MAIN });
  await press(people.production, 'erp_work_order', 'erp_release_work_order', legs.id);
  await reported(legs.id, 10, { good_quantity: 8, minutes: 8 }, TODAY);
  const legCoat = await operation(legs.id, 20);
  const outside = await ordered('purchase', { supplier: ids.COATCO }, [{ item: ids.COATING, quantity: 8, price: 1.5, work_order_operation: legCoat }]);
  const sent = async (kind: string, pieces_quantity: number) => {
    const { id } = await entered(people.clerk, 'erp_material_issue', { kind, work_order: legs.id, issue_date: TODAY, warehouse: ids.MAIN, work_order_operation: legCoat, pieces_quantity }, []);
    await press(people.clerk, 'erp_material_issue', 'erp_post_material_issue', id);
  };
  await sent('issue', 4);
  await sent('return', 1);
  const legsBack = await goods('erp_purchase_receipt', { supplier: ids.COATCO }, [[outside.lines[0], 5]]);
  await sent('issue', 2);
  const coated = await only(`select production_report as id from erp_purchase_receipt_line where id = '${legsBack.lines[0]}'`);
  await finished(await inspectionOf(coated.id), { rejected: 2, reason: 'work', what_is_wrong: 'Runs in the paint' });
  const badLegs = (await newest('erp_hold', `source_record = '${coated.id}'`)).id;
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_scrap', badLegs, { quantity: 1, note: 'Too thick' });
  await seen('with a leg scrapped after its receipt');
  await press(people.qualityManager, 'erp_hold_decision', 'erp_held_goods_take_back', (await newest('erp_hold_decision', `hold = '${badLegs}'`)).id);
  await seen('with a leg held again');
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_scrap', badLegs, { quantity: 1, note: 'Too thick after all' });
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_use_as_is', badLegs, { quantity: 1, note: 'It is at the back' });
  await reported(legs.id, 30, { good_quantity: 3, minutes: 3 }, TODAY);
  await seen('with legs in stock');

  // Goods that all go back after their bill, with the freight that was added to them, and are not credited in full; goods whose receipt is reversed after their bill. A due date is changed.
  const screwsBack = await ordered('purchase', { supplier: ids.MILL }, [{ item: ids.SCREW, quantity: 4, price: 1 }]);
  const cameFirst = await goods('erp_purchase_receipt', { supplier: ids.MILL }, [[screwsBack.lines[0], 4]]);
  const carried = await entered(people.accounts, 'erp_cost_entry', { kind: 'added_cost', spread: 'by_quantity', entry_date: TODAY, amount: 3 }, [{ receipt_line: cameFirst.lines[0] }]);
  await press(people.accounts, 'erp_cost_entry', 'erp_post_cost_entry', carried.id);
  const neverCame = await moved(people.manager, { movement_type: 'receipt', reason: 'purchase', to_warehouse: ids.MAIN, supplier: ids.MILL }, [{ item: ids.SCREW, quantity: 5, unit_cost: 0.07 }]);
  await postBill('purchase', await billed('purchase', 'erp_stock_movement', 'erp_bill_bought_goods', [neverCame], { supplier_bill_number: 'B-3' }));
  await seen('before goods go back');
  await press(people.manager, 'erp_stock_movement', 'erp_reverse_movement', neverCame);
  await postBill('purchase', await billed('purchase', 'erp_purchase_order', 'erp_bill_purchase_orders', [screwsBack.id], { supplier_bill_number: 'B-2' }));
  await press(people.clerk, 'erp_purchase_receipt', 'erp_return_receipt', cameFirst.id);
  await press(people.clerk, 'erp_purchase_receipt', 'erp_post_receipt', (await newest('erp_purchase_receipt', `kind = 'return'`)).id);
  await press(people.purchasing, 'erp_purchase_order', 'erp_close_purchase_order', screwsBack.id);
  await credited('purchase', screwsBack.id, 4, { supplier_bill_number: 'BC-2' }, { amount: 3 });
  await press(people.accounts, 'erp_sales_bill', 'erp_change_sales_bill_due_date', secondBill, { due_date: '2027-05-01' });
  await seen('with goods that are all gone');

  // Amounts that quantity and price do not give, and need not: a supplier's bill credited *price only*, in two parts (rule 57), and what was billed outside (rule 60).
  // A cent of the tax of that bill was typed, and the credits do not give it back (rule 72).
  const [ofBill, ofOld] = [
    await moved(people.manager, { movement_type: 'receipt', reason: 'purchase', to_warehouse: ids.MAIN, supplier: ids.MILL }, [{ item: ids.SCREW, quantity: 8, unit_cost: 0.5 }]),
    await moved(people.manager, { movement_type: 'receipt', reason: 'purchase', to_warehouse: ids.MAIN, supplier: ids.MILL }, [{ item: ids.SCREW, quantity: 4, unit_cost: 0.7 }]),
  ];
  const onPaper = async (bill: string) => change(people.accounts, 'erp_purchase_bill', bill, { total_on_paper: Number((await only(`select total from erp_purchase_bill where id = '${bill}'`)).total) });
  const partly = await billed('purchase', 'erp_stock_movement', 'erp_bill_bought_goods', [ofBill], { supplier_bill_number: 'B-4' }, [{ tax_rate: ids['10 percent'] }]);
  await change(people.accounts, 'erp_purchase_bill_tax', (await only(`select id from erp_purchase_bill_tax where purchase_bill = '${partly}'`)).id, { tax: 0.41 });
  await onPaper(partly);
  await postBill('purchase', partly);
  for (const [number, amount] of [['BC-4', 1.05], ['BC-5', 2.95]] as const) {
    const allowance = (await press(people.accounts, 'erp_purchase_bill', 'erp_credit_purchase_bill', partly, { price_only: true })).drafts[0].id as string;
    await change(people.accounts, 'erp_purchase_bill_line', (await only(`select id from erp_purchase_bill_line where purchase_bill = '${allowance}'`)).id, { amount });
    await change(people.accounts, 'erp_purchase_bill', allowance, { supplier_bill_number: number });
    await onPaper(allowance);
    await postBill('purchase', allowance);
  }
  const oldLine = (await only(`select id from erp_stock_movement_line where stock_movement = '${ofOld}'`)).id;
  const outsideBill = (await ticked(people.accountsManager, 'erp_stock_movement_line', 'erp_settle_bought_lines', [oldLine], { note: 'Billed in the old books' })).drafts[0].id as string;
  await change(people.accountsManager, 'erp_purchase_bill_line', (await only(`select id from erp_purchase_bill_line where purchase_bill = '${outsideBill}'`)).id, { amount: 3 });
  await postBill('purchase', outsideBill, people.accountsManager);
  await seen('with amounts that were typed');

  // Orders that are closed, reopened, cancelled and finished.
  await press(people.sales, 'erp_sales_order', 'erp_reopen_sales_order', third.id);
  await change(people.sales, 'erp_sales_order_line', third.lines[0], { quantity: 25 });
  await press(people.sales, 'erp_sales_order', 'erp_close_sales_order', south.id);
  await press(people.purchasing, 'erp_purchase_order', 'erp_reopen_purchase_order', early.id);
  await press(people.production, 'erp_work_order', 'erp_reopen_work_order', legs.id);
  await change(people.production, 'erp_work_order', legs.id, { quantity: 9 });
  await press(people.production, 'erp_work_order', 'erp_finish_work_order', frames.id, { finish_anyway: true });
  const givenUp = await people.production.create('erp_work_order', { product: ids.FRAME, quantity: 2, product_warehouse: ids.MAIN, material_warehouse: ids.MAIN });
  await press(people.production, 'erp_work_order', 'erp_release_work_order', givenUp.id);
  await press(people.production, 'erp_work_order', 'erp_cancel_work_order', givenUp.id);
  await seen('with orders in every state');

  // A count, and March is closed, first stock and then accounts, opened again and closed again.
  const count = await entered(people.clerk, 'erp_stock_count', { warehouse: ids.SHOP }, []);
  await people.clerk.create('erp_stock_count_line', { stocktake: count.id, item: ids.SCREW, counted_quantity: 19 });
  await press(people.manager, 'erp_stock_count', 'erp_post_count', count.id);

  // Goods that move in odd ways: by a unit that does not come out even, in batches, and taken back again. A work order is changed between its reports, so each took and brought what the order said by then.
  await make(people.masterData, 'erp_item', [
    { code: 'PANEL', name: 'Panel', base_unit: PIECE, decimals: 0, batch_tracked: true }, { code: 'RAIL', name: 'Rail', base_unit: PIECE, decimals: 0 }, { code: 'SHEET', name: 'Sheet', base_unit: METRE, decimals: 2 },
  ]);
  await people.masterData.create('erp_item_unit', { item: ids.SHEET, unit: 'FOT', base_units_per_unit: 0.3048 });
  await billOf('PANEL', [{ operation_number: 10, name: 'Cut', work_center: ids.BENCH, minutes: 1, reported: true }, { operation_number: 20, name: 'Glue', work_center: ids.BENCH, minutes: 1, reported: true, plan: ids.Look }],
    [{ item: ids.SHEET, quantity: 1.25, waste_percent: 3 }]);
  await billOf('RAIL', [{ operation_number: 10, name: 'Coat rails', work_center: ids.OUT, service: ids.COATING }], [{ item: ids.SHEET, quantity: 0.33, how_taken: 'when_reported' }]);
  await moved(people.manager, { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: ids.MAIN }, [{ item: ids.SHEET, quantity: 101, unit: 'FOT', unit_cost: 1 }]);
  const wrongWay = await moved(people.clerk, { movement_type: 'transfer', from_warehouse: ids.MAIN, to_warehouse: ids.SHOP }, [{ item: ids.SHEET, quantity: 1.5 }, { item: ids.SHEET, quantity: 7, unit: 'FOT' }]);
  await press(people.manager, 'erp_stock_movement', 'erp_reverse_movement', wrongWay);
  const panels = await people.production.create('erp_work_order', { product: ids.PANEL, quantity: 7, product_warehouse: ids.MAIN, material_warehouse: ids.MAIN });
  const pack = await people.production.create('erp_work_order_operation', { work_order: panels.id, operation_number: 30, name: 'Pack', work_center: ids.BENCH, minutes: 1, reported: true });
  const release = () => press(people.production, 'erp_work_order', 'erp_release_work_order', panels.id);
  await release();
  const reopened = async (what: () => Promise<unknown>) => {
    await press(people.production, 'erp_work_order', 'erp_reopen_work_order', panels.id);
    await what();
    await release();
  };
  const takeBack = (report: string) => press(people.production, 'erp_production_report', 'erp_reverse_production_report', report);
  const cutPanels = () => reported(panels.id, 10, { good_quantity: 3, scrapped_quantity: 1, scrap_reason: 'work', minutes: 4 }, TODAY);
  const glued = async (rejected: Row = {}) => {
    const report = await reported(panels.id, 20, { good_quantity: 3, minutes: 3 }, TODAY);
    await finished(await inspectionOf(report), rejected);
    return report;
  };
  const [firstCut, notLast] = [await cutPanels(), await glued()];
  await seen('with panels that wait to be packed');
  await takeBack(notLast);
  await takeBack(firstCut);
  await reopened(async () => well(await people.production.call('DELETE', `/data/erp_work_order_operation/${pack.id}`), 'delete'));
  await cutPanels();
  const doubtful = await glued({ rejected: 2, reason: 'work', what_is_wrong: 'Glue on the edge' });
  const badPanels = (await newest('erp_hold', `source_record = '${doubtful}'`)).id;
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_use_as_is', badPanels, { quantity: 1, note: 'It is at the back' });
  await press(people.qualityManager, 'erp_hold', 'erp_held_goods_good_after_all', badPanels, { quantity: 1 });
  await seen('with panels that came in three times');
  await takeBack(doubtful);
  await reopened(() => change(people.production, 'erp_work_order', panels.id, { quantity: 9, product_warehouse: ids.SHOP }));
  await glued();
  await seen('with panels in stock');
  // The sheets run short: a report takes what is there, and the next one what the order owes.
  const { on_hand } = await only(`select on_hand from erp_stock_balance where item = '${ids.SHEET}' and warehouse = '${ids.MAIN}'`);
  await moved(people.manager, { movement_type: 'issue', reason: 'scrap', from_warehouse: ids.MAIN }, [{ item: ids.SHEET, quantity: Number((Number(on_hand) - 1).toFixed(2)) }]);
  await reported(panels.id, 10, { good_quantity: 4, minutes: 4, report_anyway: true }, TODAY);
  await seen('with sheets owed');
  await moved(people.manager, { movement_type: 'receipt', reason: 'found', to_warehouse: ids.MAIN }, [{ item: ids.SHEET, quantity: 30 }]);
  await reported(panels.id, 10, { minutes: 1 }, TODAY);
  const extra = await entered(people.clerk, 'erp_material_issue', { kind: 'issue', work_order: panels.id, issue_date: TODAY, warehouse: ids.MAIN }, [{ item: ids.SHEET, quantity: 0.75 }]);
  await press(people.clerk, 'erp_material_issue', 'erp_post_material_issue', extra.id);
  await press(people.manager, 'erp_material_issue', 'erp_reverse_material_issue', extra.id);
  // Rails are made by a supplier alone: their receipt takes the sheets and brings the rails, and is reversed.
  const rails = await people.production.create('erp_work_order', { product: ids.RAIL, quantity: 5, product_warehouse: ids.SHOP, material_warehouse: ids.MAIN });
  await press(people.production, 'erp_work_order', 'erp_release_work_order', rails.id);
  const railsOrder = await ordered('purchase', { supplier: ids.COATCO }, [{ item: ids.COATING, quantity: 5, price: 1, work_order_operation: await operation(rails.id, 10) }]);
  const railsCame = await goods('erp_purchase_receipt', { supplier: ids.COATCO }, [[railsOrder.lines[0], 2], [railsOrder.lines[0], 1, { scrapped_quantity: 1, scrap_reason: 'work' }]]);
  await seen('with rails from the supplier');
  await press(people.manager, 'erp_purchase_receipt', 'erp_reverse_receipt', railsCame.id);
  // Returns that never should have been: one of a customer, one to a supplier.
  const northAgain = await ordered('sales', { customer: ids.NORTH, order_date: TODAY }, [{ item: ids.SHEET, quantity: 10, unit: 'FOT', price: 1 }]);
  const cut = await goods('erp_delivery', { customer: ids.NORTH }, [[northAgain.lines[0], 10, { unit: 'FOT' }]]);
  await press(people.clerk, 'erp_delivery', 'erp_return_delivery', cut.id);
  const cutBack = (await newest('erp_delivery', `kind = 'return'`)).id;
  await press(people.clerk, 'erp_delivery', 'erp_post_delivery', cutBack);
  await press(people.manager, 'erp_delivery', 'erp_reverse_delivery', cutBack);
  const sheets = await ordered('purchase', { supplier: ids.MILL }, [{ item: ids.SHEET, quantity: 12, price: 2 }]);
  const sheetsCame = await goods('erp_purchase_receipt', { supplier: ids.MILL }, [[sheets.lines[0], 12]]);
  await press(people.clerk, 'erp_purchase_receipt', 'erp_return_receipt', sheetsCame.id);
  const sheetsBack = (await newest('erp_purchase_receipt', `kind = 'return'`)).id;
  await press(people.clerk, 'erp_purchase_receipt', 'erp_post_receipt', sheetsBack);
  await press(people.manager, 'erp_purchase_receipt', 'erp_reverse_receipt', sheetsBack);
  // Something leaves between the counting and Post, and a batch is counted by its number.
  const sheetCount = await entered(people.clerk, 'erp_stock_count', { warehouse: ids.MAIN }, []);
  await people.clerk.create('erp_stock_count_line', { stocktake: sheetCount.id, item: ids.SHEET, counted_quantity: 31 });
  await moved(people.clerk, { movement_type: 'issue', reason: 'own_use', from_warehouse: ids.MAIN }, [{ item: ids.SHEET, quantity: 2.5 }]);
  await press(people.manager, 'erp_stock_count', 'erp_post_count', sheetCount.id);
  const panelCount = await entered(people.clerk, 'erp_stock_count', { warehouse: ids.SHOP }, []);
  const ofPanels = (await only(`select id from erp_batch where item = '${ids.PANEL}'`)).id;
  await people.clerk.create('erp_stock_count_line', { stocktake: panelCount.id, item: ids.PANEL, batch: ofPanels, counted_quantity: 4 });
  await press(people.manager, 'erp_stock_count', 'erp_post_count', panelCount.id);
  await seen('after goods that moved in odd ways');

  // The next day: accounts are closed two minutes after the last posting at the earliest, because one may still be on its way (*How it is posted*, docs/stages/03/design.md).
  ({ people } = await tomorrow());
  const close = (day: string) => soon(async () => well(await people.accountsManager.call('POST', '/actions/erp_accounts_closing/erp_close_accounts', { params: { closed_through: day } }), 'close accounts'));
  const makeExport = async (through: string) => {
    const { id } = well(await people.accounts.call('POST', '/actions/erp_accounting_export/erp_make_accounting_export', { params: { through } }), 'export');
    await soon(async () => only(`select id from erp_accounting_export where id = '${id}' and status = 'made'`));
    return id as string;
  };
  // Nothing that is kept differs from the ledgers after all of that, and stock is closed only when somebody has looked (rule 403 of docs/stages/07/design.md).
  const { check } = well(await people.manager.call('POST', '/actions/erp_check/erp_check_now', { params: {} }), 'check now');
  await soon(async () => only(`select id from erp_check where check_number = '${check}' and status = 'done' and found = 0`));
  await people.manager.create('erp_stock_closing', { closed_through: march(31) });
  await close(march(31));
  await seen('after closing March');
  await makeExport(march(31));
  await seen('after the export of March');
  await close(march(15)); // it opens the days after it again
  await postBill('sales', await billed('sales', 'erp_stock_movement', 'erp_bill_sold_goods', [sold], { bill_date: march(30) }, [{ price: 0.16 }]));
  // A day in between, for which the journal of the 31st has booked everything already (rule 91), and then the 31st once more.
  await close(march(20));
  await close(march(31));
  // What takes back something of the first export goes out in the second, which is taken back and made again.
  await press(people.accountsManager, 'erp_supplier_payment', 'erp_reverse_supplier_payment', (await only(`select id from erp_supplier_payment where status = 'posted'`)).id);
  const takenBack = await makeExport(TODAY);
  await seen('after the second export');
  await press(people.accountsManager, 'erp_accounting_export', 'erp_take_export_back', takenBack);
  await soon(async () => only(`select id from erp_accounting_export where id = '${takenBack}' and status = 'taken_back'`));
  await makeExport(TODAY);
  const costsAreWorkedOut = () => soon(async () => {
    const waiting = await find(`select l.id from erp_stock_ledger l where l.reason <> 'transfer' and not exists (select from erp_item_cost c where c.item = l.item and c.valued_through > l.posted_at)
      union all select v.id from erp_value_ledger v where not exists (select from erp_item_cost c where c.item = v.item and c.valued_through > v.posted_at) and v.kind <> 'average'`);
    if (waiting.length) throw new Error(`${waiting.length} rows are not valued yet`);
  });
  await costsAreWorkedOut();
};
