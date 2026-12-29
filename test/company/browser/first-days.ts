import { expect } from '@playwright/test';
import { BOX, METRE, PIECE } from '../company-data';
import { metres, pieces, boxes, type Said } from './desk';
import type { Office } from './office';
import { prints } from './papers';
import { expectNotOffered, expectStock, type StepsOnScreen } from './steps-in-common';

const DESK = 'Desk', FRAME = 'Frame', TOP = 'Top', TUBE = 'Tube', SCREW = 'Screw';
/** *Calculate* above the suggestions, and the run to its end. */
export const calculate = async (office: Office, said: Said) => {
  const desk = await office.at('production', 'computer');
  await desk.open('planning', 'nav_suggestions');
  await desk.pressInList('erp_suggestion', 'erp_calculate_plan');
  await desk.answer('erp_suggestion', 'erp_calculate_plan');
  // Whoever waits for it looks again.
  await expect(async () => {
    await desk.open('planning', 'nav_planning_runs');
    await desk.rowReads('erp_planning_run', 1, { status: 'done', asked_by: 'production', ...said }, { timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
};

/** Monday 1 March and Wednesday 3 March. */
export const FIRST_DAYS: StepsOnScreen = {
  'CT-01': {
    async does(office) {
      const manager = await office.at('stockManager');
      await manager.open('stock', 'nav_movements');
      office.know('opening stock', await manager.create('erp_stock_movement', { movement_type: 'receipt', reason: 'opening_stock', to_warehouse: 'Main Warehouse' }, 'erp_stock_movement_line', [
        { item: 'SCREW', quantity: 1000, unit_cost: 0.05 }, { item: 'TOP', quantity: 2, unit_cost: 18 },
      ]));
      await manager.act('erp_stock_movement', 'erp_post_movement');
      await manager.reads('erp_stock_movement', { status: 'posted', movement_type: 'receipt', reason: 'opening_stock' });
      await expectStock(office, 'SCREW', pieces('1,000'));
      await expectStock(office, 'TOP', pieces(2));
      // What the goods are worth is not the clerk's to know.
      await expectNotOffered(office, { to: 'stockClerk', own: ['stock', 'nav_on_hand'], right: 'accounts' }, 'costs', 'nav_stock_value_on_a_day', 'nav_cost_reports');
    },
  },
  'CT-02': {
    async does(office) {
      const sales = await office.at('sales');
      await sales.open('sales', 'nav_sales_orders');
      office.know('SO-1', await sales.create('erp_sales_order', { customer: 'North', warehouse: 'Main Warehouse', deposit_percent: 30 }, 'erp_sales_order_line', [
        { item: 'DESK', quantity: 10, price: 300, promised_on: '2027-03-19' }, { item: 'SCREW', quantity: 1, unit: BOX, price: 15 }, { item: 'DELIVERY', quantity: 1, price: 50 },
      ]));
      await sales.act('erp_sales_order', 'erp_confirm_sales_order');
      await sales.reads('erp_sales_order', { status: 'confirmed', total: 3065, tax: 306.5, total_with_tax: 3371.5, deposit_amount: 1011.45 });
      await sales.rowReads('erp_sales_order_line', 1, { item: DESK, quantity: pieces(10), open_quantity: pieces(10), reserved_quantity: pieces(0), promised_on: '2027-03-19', price: 300, amount: 3000 });
      await sales.rowReads('erp_sales_order_line', 2, { item: SCREW, quantity: boxes(1), open_quantity: pieces(200), reserved_quantity: pieces(200), price: 15, amount: 15 });
      await sales.rowReads('erp_sales_order_line', 3, { item: 'Delivery', quantity: pieces(1), open_quantity: pieces(1), price: 50, amount: 50 });
      const { unit } = office.words;
      await prints(sales, 'erp_sales_order', 'erp_print_sales_order', {
        page: 'erp_sales_order_print', heading: 'Order Confirmation ${record.order_number}', says: { customer: 'North', order_date: '2027-03-01', total: 3065, tax: 306.5, total_with_tax: 3371.5 },
        lines: [['DESK', 10, unit(PIECE), 300, sales.money(3000)], ['SCREW', 1, unit(BOX), 15, sales.money(15)], ['DELIVERY', 1, unit(PIECE), 50, sales.money(50)]],
      });
      await prints(sales, 'erp_sales_order', 'erp_print_deposit_request', { page: 'erp_deposit_request', heading: 'Deposit Request for Order ${record.order_number}', says: { customer: 'North', total_with_tax: 3371.5, deposit_amount: 1011.45 } });
    },
  },
  'CT-03': {
    async does(office) {
      const sales = await office.at('sales');
      await sales.open('sales', 'nav_sales_orders');
      office.know('SO-2', await sales.create('erp_sales_order', { customer: 'South', warehouse: 'Main Warehouse' }, 'erp_sales_order_line', [{ item: 'DESK', quantity: 4, price: 320, discount: 5, promised_on: '2027-03-22' }]));
      await sales.act('erp_sales_order', 'erp_confirm_sales_order');
      await sales.reads('erp_sales_order', { status: 'confirmed', total: 1216, tax: 121.6, total_with_tax: 1337.6 });
      await sales.rowReads('erp_sales_order_line', 1, { item: DESK, quantity: pieces(4), price: 320, discount: 5, amount: 1216 });
    },
  },
  'CT-04': {
    atTheComputer: true,
    async does(office) {
      await calculate(office, { suggestions: 4, messages: 0, not_planned: 0 });
      const desk = await office.at('production', 'computer');
      await desk.open('planning', 'nav_suggestions');
      await desk.counts('erp_suggestion', 'to_order', 2);
      await desk.rowReads('erp_suggestion', 'TOP', { item: TOP, quantity: pieces(13), supplier: 'Mill', needed_on: '2027-03-15', start_on: '2027-03-10', late_by: null, waits_for: null });
      await desk.rowReads('erp_suggestion', 'TUBE', { item: TUBE, quantity: metres(40), supplier: 'Metalco', needed_on: '2027-03-08', start_on: '2027-03-05', late_by: null, waits_for: null });
      await desk.view('erp_suggestion', 'to_make');
      await desk.counts('erp_suggestion', 'to_make', 2);
      await desk.rowReads('erp_suggestion', 'DESK', { item: DESK, quantity: pieces(15), needed_on: '2027-03-19', start_on: '2027-03-15', late_by: null, waits_for: null });
      await desk.rowReads('erp_suggestion', 'FRAME', { item: FRAME, quantity: pieces(15), needed_on: '2027-03-15', start_on: '2027-03-08', late_by: null, waits_for: null });
      await desk.open('planning', 'nav_plan_messages');
      await desk.counts('erp_plan_message', 'to_see', 0);
      await desk.open('planning', 'nav_plan_late');
      await desk.counts('erp_plan_late_line', 'default', 0);
      await desk.open('planning', 'nav_not_planned');
      await desk.counts('erp_plan_item', 'could_not_be_planned', 0);
    },
  },
  'CT-05': {
    atTheComputer: true,
    async does(office) {
      const buyer = await office.at('purchasing', 'computer');
      await buyer.open('planning', 'nav_suggestions');
      await buyer.forTicked('erp_suggestion', 'erp_order_suggestions', ['TOP', 'TUBE']);
      const [ofMill, ofMetalco] = await buyer.madeDocuments('erp_suggestion', 'erp_order_suggestions', ['Mill', 'Metalco']);
      await buyer.closeWindows();
      for (const [name, number, supplier, total, line] of [
        ['order to MILL', ofMill, 'Mill', 260, { item: TOP, quantity: pieces(13), expected_on: '2027-03-15' }],
        ['order to METALCO', ofMetalco, 'Metalco', 120, { item: TUBE, quantity: metres(40), expected_on: '2027-03-08' }],
      ] as const) {
        await buyer.find('purchasing', 'nav_purchase_orders', office.know(name, number));
        await buyer.reads('erp_purchase_order', { status: 'draft', supplier, total });
        await buyer.rowReads('erp_purchase_order_line', 1, line);
      }
    },
  },
  'CT-06': {
    atTheComputer: true,
    async does(office) {
      const planner = await office.at('production', 'computer');
      await planner.open('planning', 'nav_suggestions');
      await planner.view('erp_suggestion', 'to_make');
      await planner.forTicked('erp_suggestion', 'erp_make_suggestions', ['DESK', 'FRAME']);
      const [ofDesk, ofFrame] = await planner.madeDocuments('erp_suggestion', 'erp_make_suggestions', ['DESK', 'FRAME']);
      await planner.closeWindows();
      for (const [name, number, product, start_on, due_on] of [['work order of FRAME', ofFrame, FRAME, '2027-03-08', '2027-03-15'], ['work order of DESK', ofDesk, DESK, '2027-03-15', '2027-03-19']] as const) {
        await planner.find('production', 'nav_work_orders', office.know(name, number));
        await planner.reads('erp_work_order', { status: 'draft', product, quantity: pieces(15), start_on, due_on });
      }
    },
  },
  'CT-07': {
    async does(office) {
      const accounts = await office.at('accounts');
      await accounts.open('money', 'nav_customer_payments');
      office.know('deposit of NORTH', await accounts.create('erp_customer_payment', { customer: 'North', money_account: 'Bank', amount: 1011.45 }, 'erp_customer_payment_line', [{ order: office.of('SO-1'), amount: 1011.45 }]));
      await accounts.act('erp_customer_payment', 'erp_post_customer_payment');
      await accounts.reads('erp_customer_payment', { status: 'posted', amount: 1011.45 });
      await accounts.open('money', 'nav_receivables');
      await accounts.rowReads('erp_receivable', office.of('deposit of NORTH'), { kind: 'deposit', customer: 'North', order: office.of('SO-1'), amount: -1011.45, open_amount: -1011.45 });
    },
  },
  'CT-08': {
    async does(office) {
      const buyer = await office.at('purchasing');
      const planner = await office.at('production');
      for (const order of ['order to MILL', 'order to METALCO']) {
        // Production reads the order as it stands, and has no *Confirm* there. Purchasing has it on the same page.
        await planner.find('purchasing', 'nav_purchase_orders', office.of(order));
        await planner.reads('erp_purchase_order', { status: 'draft' });
        await planner.hasNoButton('erp_purchase_order', 'erp_confirm_purchase_order');
        await buyer.find('purchasing', 'nav_purchase_orders', office.of(order));
        await buyer.act('erp_purchase_order', 'erp_confirm_purchase_order');
        await buyer.reads('erp_purchase_order', { status: 'confirmed' });
      }
      // Of METALCO, whose order is open now.
      await prints(buyer, 'erp_purchase_order', 'erp_print_purchase_order', {
        page: 'erp_purchase_order_print', heading: 'Purchase Order ${record.order_number}', says: { supplier: 'Metalco', total: 120, tax: 12, total_with_tax: 132 }, lines: [['TUBE', 40, office.words.unit(METRE), 3, buyer.money(120)]],
      });
    },
  },
  'CT-09': {
    async does(office) {
      const sales = await office.at('sales');
      await sales.find('sales', 'nav_sales_orders', office.of('SO-1'));
      // The desks are not made yet.
      office.know('delivery of the screws', await sales.makes('erp_delivery', 'erp_sales_order', 'erp_deliver', { says: ['outcomeMessages', 'not_on_hand'] }));
      // Sales has the button, because a delivery of services alone is theirs to post. One with goods is not.
      await sales.refused('erp_delivery', 'erp_post_delivery', 'GOODS_ON_DELIVERY', { places: { document: office.of('delivery of the screws') } });
      await sales.reads('erp_delivery', { status: 'draft' });
      const clerk = await office.at('stockClerk');
      await clerk.find('sales', 'nav_deliveries', office.of('delivery of the screws'));
      await clerk.rowReads('erp_delivery_line', 1, { item: SCREW, quantity: boxes(1) });
      await clerk.rowReads('erp_delivery_line', 2, { item: 'Delivery', quantity: pieces(1) });
      await clerk.act('erp_delivery', 'erp_post_delivery');
      await clerk.reads('erp_delivery', { status: 'posted' });
      const { unit } = office.words;
      // What is still to come stands on it too: the desks.
      await prints(clerk, 'erp_delivery', 'erp_print_delivery_note', {
        page: 'erp_delivery_note', heading: 'Delivery Note ${record.delivery_number}', says: { customer: 'North', delivery_date: '2027-03-03' },
        lines: [[`${office.of('SO-1')} · 2 · SCREW`, SCREW, 1, unit(BOX)], [`${office.of('SO-1')} · 3 · DELIVERY`, 1, unit(PIECE)], [office.of('SO-1'), 1, 'DESK', 10, unit(PIECE)]],
      });
      await expectStock(office, 'SCREW', pieces(800));
    },
  },
};
