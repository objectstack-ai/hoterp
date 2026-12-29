import { expect } from '@playwright/test';
import { BOX, PIECE } from '../company-data';
import { boxes, pieces, type Entered, type Quantity } from './desk';
import type { Office } from './office';
import { prints } from './papers';
import { acceptDifference, billFrom, expectNone, expectNotOffered, expectReserved, expectStock, finishInspection, receive, startInspection, type StepsOnScreen } from './steps-in-common';

/** The clerk presses *Deliver* on an order: a draft with this one line, which can be lowered before it is posted. */
const deliver = async (office: Office, order: string, name: string, item: string, quantity: Quantity, less?: number) => {
  const clerk = await office.at('stockClerk');
  await clerk.find('sales', 'nav_sales_orders', office.of(order));
  office.know(name, await clerk.makes('erp_delivery', 'erp_sales_order', 'erp_deliver'));
  await clerk.reads('erp_delivery', { status: 'draft' });
  await clerk.rowReads('erp_delivery_line', 1, { item, quantity });
  if (less !== undefined) {
    await clerk.edit('erp_delivery', {}, 'erp_delivery_line', { 0: { quantity: less } });
    await clerk.rowReads('erp_delivery_line', 1, { item, quantity: pieces(less) });
  }
  await clerk.act('erp_delivery', 'erp_post_delivery');
  await clerk.reads('erp_delivery', { status: 'posted' });
  return clerk;
};
/** What is open of the first line of an order. */
const expectOpen = async (office: Office, order: string, open: number) => {
  const clerk = await office.at('stockClerk');
  await clerk.find('sales', 'nav_sales_orders', office.of(order));
  await clerk.rowReads('erp_sales_order_line', 1, { open_quantity: pieces(open) });
  return clerk;
};
/** What everybody owes, or is owed, today, as *Ageing* adds it up. Who is not named owes nothing. */
const expectOwed = async (office: Office, side: 'receivable' | 'payable', wanted: Record<string, number>) => {
  const accounts = await office.at('accounts');
  await accounts.open('money', `nav_${side}s`);
  const [object, action] = [`erp_${side}`, `erp_ageing_of_${side}s`];
  await accounts.shows(object, action, {}, () => accounts.pressInList(object, action));
  const rows = (await accounts.shownRows(object, action, 'rows')).filter(({ party }) => party && party !== accounts.words.companyText(object, action, 'total'));
  expect(rows.map(({ party, currency, total }) => [party, currency, total])).toEqual(Object.entries(wanted).map(([party, amount]) => [party, 'USD', amount.toFixed(2)]));
  await accounts.closeWindows();
};
/** Accounts enters a payment and answers its number. */
const enterPayment = async (office: Office, name: string, side: 'customer' | 'supplier', party: string, amount: number, lines: Entered[]) => {
  const accounts = await office.at('accounts');
  await accounts.open('money', `nav_${side}_payments`);
  office.know(name, await accounts.create(`erp_${side}_payment`, { [side]: party, money_account: 'Bank', amount }, `erp_${side}_payment_line`, lines));
  return accounts;
};

/** From Friday 19 March, when the first desks leave, to Friday 26 March, when something stays open over the end of the month. */
export const TRADE_DAYS: StepsOnScreen = {
  'CT-33': {
    async does(office) {
      const clerk = await deliver(office, 'SO-2', 'wrong delivery', 'Desk', pieces(4));
      await clerk.hasNoButton('erp_delivery', 'erp_reverse_delivery');
      await expectStock(office, 'DESK', pieces(10));
      const manager = await office.at('stockManager');
      await manager.find('sales', 'nav_deliveries', office.of('wrong delivery'));
      await manager.act('erp_delivery', 'erp_reverse_delivery');
      await manager.reads('erp_delivery', { status: 'reversed' });
      await expectStock(office, 'DESK', pieces(14));
      await clerk.find('sales', 'nav_sales_orders', office.of('SO-2'));
      await clerk.reads('erp_sales_order', { delivered: 'nothing' });
      await expectOpen(office, 'SO-2', 4);
      // Reversing gives nothing back that was reserved (rule 40), and the job does (rule 43).
      await expectReserved(office, 'SO-2', 4);
    },
  },
  'CT-34': {
    async does(office) {
      await deliver(office, 'SO-1', 'first delivery of desks', 'Desk', pieces(10), 6);
      await expectStock(office, 'DESK', pieces(8));
      await expectOpen(office, 'SO-1', 4);
    },
  },
  'CT-35': {
    async does(office) {
      const accounts = await office.at('accounts');
      await accounts.find('sales', 'nav_sales_orders', office.of('SO-1'));
      office.know('first bill of SO-1', await accounts.drafts('erp_sales_bill', 'erp_sales_order', 'erp_bill_sales_orders'));
      await accounts.reads('erp_sales_bill', { status: 'draft', use_deposits: true });
      const lines = [{ item: 'Desk', quantity: 6, unit: PIECE, price: 300, amount: 1800 }, { item: 'Screw', quantity: 1, unit: BOX, price: 15, amount: 15 }, { item: 'Delivery', quantity: 1, unit: PIECE, price: 50, amount: 50 }];
      for (const [i, line] of lines.entries()) await accounts.rowReads('erp_sales_bill_line', i + 1, line);
      // Purchasing sees the bills from suppliers and none to customers, so there is nothing that it could post.
      await expectNotOffered(office, { to: 'purchasing', own: ['money', 'nav_purchase_bills'], right: 'accounts' }, 'money', 'nav_sales_bills');
      await accounts.openRow(office.of('first bill of SO-1'));
      await accounts.act('erp_sales_bill', 'erp_post_sales_bill');
      await accounts.reads('erp_sales_bill', { status: 'posted', net: 1865, tax: 186.5, total: 2051.5, due_date: '2027-04-18' });
      await accounts.rowReads('erp_receivable', 1, { open_amount: 1040.05, due_date: '2027-04-18' });
      const { unit } = office.words;
      await prints(accounts, 'erp_sales_bill', 'erp_print_sales_bill', {
        page: 'erp_sales_bill_print', heading: 'Bill ${record.bill_number}', says: { customer: 'North', bill_date: '2027-03-19', due_date: '2027-04-18', paper_net: 1865, paper_tax: 186.5, paper_total: 2051.5 },
        lines: [['DESK', 6, unit(PIECE), 300, accounts.money(1800)], ['SCREW', 1, unit(BOX), 15, accounts.money(15)], ['DELIVERY', 1, unit(PIECE), 50, accounts.money(50)]],
      });
      // Nothing of the deposit is left.
      await accounts.open('money', 'nav_receivables');
      await accounts.view('erp_receivable', 'default');
      await accounts.rowReads('erp_receivable', office.of('deposit of NORTH'), { kind: 'deposit', amount: -1011.45, open_amount: 0 });
    },
  },
  'CT-36': {
    async does(office) {
      await deliver(office, 'SO-1', 'second delivery of desks', 'Desk', pieces(4));
      await deliver(office, 'SO-2', 'delivery to SOUTH', 'Desk', pieces(4));
      await expectNone(office, 'DESK');
      for (const order of ['SO-1', 'SO-2']) await (await expectOpen(office, order, 0)).reads('erp_sales_order', { delivered: 'all' });
    },
  },
  'CT-37': {
    async does(office) {
      const accounts = await office.at('accounts');
      await accounts.open('sales', 'nav_sales_orders');
      await accounts.forTicked('erp_sales_order', 'erp_bill_sales_orders', [office.of('SO-1'), office.of('SO-2')]);
      const numbers = await accounts.madeDocuments('erp_sales_order', 'erp_bill_sales_orders', ['North', 'South']);
      await accounts.closeWindows();
      for (const [i, [name, customer, net, tax, total]] of ([['second bill of SO-1', 'North', 1200, 120, 1320], ['bill of SO-2', 'South', 1216, 121.6, 1337.6]] as const).entries()) {
        await accounts.find('money', 'nav_sales_bills', office.know(name, numbers[i]));
        await accounts.act('erp_sales_bill', 'erp_post_sales_bill');
        await accounts.reads('erp_sales_bill', { status: 'posted', customer, net, tax, total, due_date: '2027-04-21' });
        await accounts.rowReads('erp_receivable', 1, { open_amount: total, due_date: '2027-04-21' });
      }
    },
  },
  'CT-38': {
    async does(office) {
      const accounts = await billFrom(office, 'order to COATCO', 'bill of COATCO', { supplier_bill_number: 'C-500', total_on_paper: 100.1 }, { item: 'Coating', quantity: 14, unit: PIECE, price: 6 }, { 0: { price: 6.5 } });
      await accounts.reads('erp_purchase_bill', { net: 91, tax: 9.1, total: 100.1 });
      await acceptDifference(office, 'bill of COATCO', { reasons: ['higher_price'], places: { line: '1' } });
      await accounts.reads('erp_purchase_bill', { status: 'posted', due_date: '2027-04-21' });
      await accounts.rowReads('erp_payable', 1, { open_amount: 100.1, due_date: '2027-04-21' });
    },
  },
  'CT-39': {
    async does(office) {
      const clerk = await office.at('stockClerk');
      await clerk.find('sales', 'nav_deliveries', office.of('delivery to SOUTH'));
      office.know('return of a desk', await clerk.makes('erp_delivery', 'erp_delivery', 'erp_return_delivery', { asked: { replacement_wanted: false } }));
      await clerk.rowReads('erp_delivery_line', 1, { item: 'Desk', quantity: pieces(4) });
      await clerk.edit('erp_delivery', {}, 'erp_delivery_line', { 0: { quantity: 1 } });
      await clerk.act('erp_delivery', 'erp_post_delivery', { says: ['outcomeMessages', 'to_inspect'] });
      await clerk.reads('erp_delivery', { kind: 'return', status: 'posted' });
      await expectStock(office, 'DESK', pieces(1), { waiting: pieces(1), usable: pieces(0) });
      await expectOpen(office, 'SO-2', 0);
    },
  },
  'CT-40': {
    async does(office) {
      const inspector = await startInspection(office, 'Desk', 'inspection of the returned desk', pieces(1));
      await finishInspection(inspector, pieces(0), pieces(1), { rejected: 1, reason: 'damaged_on_the_way', what_is_wrong: 'The top is broken' });
      await expectStock(office, 'DESK', pieces(1), { held: pieces(1), usable: pieces(0) });
      const manager = await office.at('qualityManager');
      await manager.open('quality', 'nav_held_goods');
      await manager.rowReads('erp_hold', 'Desk', { left_quantity: pieces(1), what_is_wrong: 'The top is broken', reason: 'damaged_on_the_way' });
      await manager.openRow('Desk');
      await manager.act('erp_hold', 'erp_held_goods_scrap', { asked: { note: 'Not worth a repair' } });
      await manager.reads('erp_hold', { status: 'decided', left_quantity: pieces(0) });
      await expectNone(office, 'DESK');
    },
  },
  'CT-41': {
    async does(office) {
      const accounts = await office.at('accounts');
      await accounts.find('sales', 'nav_sales_orders', office.of('SO-2'));
      office.know('credit of SO-2', await accounts.drafts('erp_sales_bill', 'erp_sales_order', 'erp_credit_sales_orders'));
      await accounts.rowReads('erp_sales_bill_line', 1, { item: 'Desk', quantity: 1, unit: PIECE, amount: 304 });
      await accounts.act('erp_sales_bill', 'erp_post_sales_bill');
      await accounts.reads('erp_sales_bill', { status: 'posted', kind: 'credit', net: 304, tax: 30.4, total: 334.4 });
      await accounts.rowReads('erp_receivable', 1, { open_amount: 0 });
      await prints(accounts, 'erp_sales_bill', 'erp_print_sales_bill', {
        page: 'erp_sales_bill_print', heading: 'Credit ${record.bill_number}', says: { customer: 'South', bill_date: '2027-03-24', paper_net: 304, paper_tax: 30.4, paper_total: 334.4 }, lines: [['DESK', 1, office.words.unit(PIECE), 320, accounts.money(304)]],
      });
      await accounts.find('money', 'nav_sales_bills', office.of('bill of SO-2'));
      await accounts.rowReads('erp_receivable', 1, { open_amount: 1003.2, credited_amount: 334.4 });
    },
  },
  'CT-42': {
    async does(office) {
      await expectOwed(office, 'receivable', { North: 2360.05, South: 1003.2 });
      const accounts = await enterPayment(office, 'wrong payment', 'customer', 'North', 1000, []);
      await accounts.act('erp_customer_payment', 'erp_post_customer_payment');
      await expectOwed(office, 'receivable', { North: 1360.05, South: 1003.2 });
      const manager = await office.at('accountsManager');
      await manager.find('money', 'nav_customer_payments', office.of('wrong payment'));
      await manager.act('erp_customer_payment', 'erp_reverse_customer_payment');
      await manager.reads('erp_customer_payment', { status: 'reversed', amount: 1000 });
      await expectOwed(office, 'receivable', { North: 2360.05, South: 1003.2 });
      // Both are kept.
      await accounts.open('money', 'nav_customer_payments');
      await accounts.rowReads('erp_customer_payment', office.of('wrong payment'), { status: 'reversed', amount: 1000 });
      await accounts.rowReads('erp_customer_payment', accounts.words.option('erp_customer_payment', 'status', 'reversal'), { customer: 'North', amount: 1000 });
    },
  },
  'CT-43': {
    async does(office) {
      const accounts = await enterPayment(office, 'payment of NORTH', 'customer', 'North', 2360.05, [
        { receivable: office.of('first bill of SO-1'), amount: 1040.05 }, { receivable: office.of('second bill of SO-1'), amount: 1320 },
      ]);
      await accounts.act('erp_customer_payment', 'erp_post_customer_payment');
      await enterPayment(office, 'payment of SOUTH', 'customer', 'South', 1000, [{ receivable: office.of('bill of SO-2'), amount: 1000 }]);
      await accounts.act('erp_customer_payment', 'erp_post_customer_payment');
      await expectOwed(office, 'receivable', { South: 3.2 });
    },
  },
  'CT-44': {
    async does(office) {
      const accounts = await enterPayment(office, 'payment to METALCO', 'supplier', 'Metalco', 136.4, [{ payable: office.of('bill of METALCO for TUBE'), amount: 136.4 }]);
      await accounts.reads('erp_supplier_payment', { approval: 'not_needed' });
      await accounts.act('erp_supplier_payment', 'erp_post_supplier_payment');
      await expectOwed(office, 'payable', { Coatco: 100.1, Mill: 300.3 });
    },
  },
  'CT-45': {
    async does(office) {
      const accounts = await enterPayment(office, 'payment to MILL', 'supplier', 'Mill', 294.29, [{ payable: office.of('bill of MILL'), amount: 294.29, written_off: 6.01, write_off_reason: 'early_payment_discount' }]);
      await accounts.refused('erp_supplier_payment', 'erp_post_supplier_payment', 'APPROVAL_NEEDED', { reasons: ['payment_above'], places: { document: office.of('payment to MILL'), amount: '294.29', limit: '250.00', currency: 'USD' } });
      await accounts.hasNoButton('erp_supplier_payment', 'erp_approve_supplier_payment');
      const manager = await office.at('accountsManager');
      await manager.find('money', 'nav_supplier_payments', office.of('payment to MILL'));
      await manager.shows('erp_supplier_payment', 'erp_approve_supplier_payment');
      await manager.closeWindows();
      await accounts.act('erp_supplier_payment', 'erp_post_supplier_payment');
      await accounts.reads('erp_supplier_payment', { status: 'posted', approval: 'given', approved_amount: 294.29 });
      await accounts.find('money', 'nav_purchase_bills', office.of('bill of MILL'));
      await accounts.rowReads('erp_payable', 1, { open_amount: 0, paid_amount: 294.29, written_off_amount: 6.01 });
      await expectOwed(office, 'payable', { Coatco: 100.1 });
    },
  },
  'CT-46': {
    async does(office) {
      const clerk = await office.at('stockClerk');
      await clerk.open('stock', 'nav_counts');
      office.know('count', await clerk.create('erp_stock_count', { warehouse: 'Main Warehouse' }, 'erp_stock_count_line', [{ item: 'SCREW', counted_quantity: 680 }]));
      const manager = await office.at('stockManager');
      await manager.find('stock', 'nav_counts', office.of('count'));
      await manager.act('erp_stock_count', 'erp_post_count');
      await manager.reads('erp_stock_count', { status: 'posted' });
      await manager.rowReads('erp_stock_count_line', 1, { item: 'Screw', counted_quantity: 680, system_quantity: 682, difference: -2 });
      await expectStock(office, 'SCREW', pieces(680));
    },
  },
  'CT-47': {
    async does(office) {
      const buyer = await office.at('purchasing');
      await buyer.open('purchasing', 'nav_purchase_orders');
      office.know('order of SCREW', await buyer.create('erp_purchase_order', { supplier: 'Metalco', warehouse: 'Main Warehouse' }, 'erp_purchase_order_line', [{ item: 'SCREW', quantity: 2, unit: BOX, price: 12 }]));
      await buyer.act('erp_purchase_order', 'erp_confirm_purchase_order');
      await buyer.reads('erp_purchase_order', { status: 'confirmed', total: 24, billed: 'nothing' });
      const clerk = await receive(office, 'order of SCREW', 'receipt of SCREW', { item: 'Screw', quantity: boxes(2) });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt');
      await expectStock(office, 'SCREW', pieces('1,080'));
      const accounts = await office.at('accounts');
      await accounts.find('purchasing', 'nav_purchase_orders', office.of('order of SCREW'));
      await accounts.reads('erp_purchase_order', { delivered: 'all', billed: 'nothing' });
    },
  },
  'CT-48': {
    async does(office) {
      const sales = await office.at('sales');
      await sales.open('sales', 'nav_sales_orders');
      office.know('SO-3', await sales.create('erp_sales_order', { customer: 'North', warehouse: 'Main Warehouse' }, 'erp_sales_order_line', [{ item: 'SCREW', quantity: 1, unit: BOX, price: 15 }]));
      await sales.act('erp_sales_order', 'erp_confirm_sales_order');
      await sales.reads('erp_sales_order', { status: 'confirmed', total: 15, tax: 1.5, total_with_tax: 16.5 });
      await deliver(office, 'SO-3', 'delivery of SO-3', 'Screw', boxes(1));
      await expectStock(office, 'SCREW', pieces(880));
      const accounts = await office.at('accounts');
      await accounts.find('sales', 'nav_sales_orders', office.of('SO-3'));
      await accounts.reads('erp_sales_order', { delivered: 'all', billed: 'nothing' });
    },
  },
};
