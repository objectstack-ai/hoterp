import { expect } from '@playwright/test';
import { PIECE } from '../company-data';
import { metres, pieces } from './desk';
import { calculate } from './first-days';
import type { Office } from './office';
import { billFrom, expectNone, expectReserved, expectStock, finishInspection, receive, startInspection, type StepsOnScreen } from './steps-in-common';

const COAT = '20 · Coat', ASSEMBLE = '10 · Assemble';
/** Somebody at the page of a work order. */
const workOrder = async (office: Office, product: string) => {
  const planner = await office.at('production');
  await planner.find('production', 'nav_work_orders', office.of(`work order of ${product}`));
  return planner;
};
/** What a work order has taken so far. */
const expectTaken = async (office: Office, taken: Record<string, number>) => {
  const planner = await workOrder(office, 'DESK');
  for (const [item, quantity] of Object.entries(taken)) await planner.rowReads('erp_work_order_material', item, { used_quantity: pieces(quantity) });
};
/** Whoever works reports what is done at *Assemble*. The desks wait to be inspected. */
const assemble = async (office: Office, good_quantity: number, minutes: number) => {
  const worker = await office.at('shopFloor');
  await worker.find('production', 'nav_to_do', ASSEMBLE);
  await worker.act('erp_work_order_operation', 'erp_report_operation', { asked: { good_quantity, minutes }, says: ['outcomeMessages', 'to_inspect'] });
  return worker;
};

/** Monday 15 March, when the frames come back, and Wednesday 17 March, when the desks are made. */
export const DESKS_DAYS: StepsOnScreen = {
  'CT-20': {
    async does(office) {
      const clerk = await receive(office, 'order to COATCO', 'receipt of the frames', { item: 'Coating', quantity: pieces(15) });
      await clerk.edit('erp_purchase_receipt', {}, 'erp_purchase_receipt_line', { 0: { quantity: 14, scrapped_quantity: 1, scrap_reason: 'work' } });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt', { says: ['outcomeMessages', 'reported'] });
      const planner = await workOrder(office, 'FRAME');
      await planner.rowReads('erp_work_order_operation', COAT, { good_quantity: pieces(14), scrapped_quantity: pieces(1) });
      await planner.open('production', 'nav_outside_work_production');
      await planner.view('erp_work_order_operation', 'outside_at_supplier');
      await planner.counts('erp_work_order_operation', 'outside_at_supplier', 0);
      await expectStock(office, 'FRAME', pieces(14));
      await clerk.find('purchasing', 'nav_purchase_orders', office.of('order to COATCO'));
      await clerk.rowReads('erp_purchase_order_line', 1, { item: 'Coating', open_quantity: pieces(1) });
    },
  },
  'CT-21': {
    async does(office) {
      const planner = await workOrder(office, 'FRAME');
      office.know('return of TUBE', await planner.makes('erp_material_issue', 'erp_work_order', 'erp_return_materials'));
      await planner.reads('erp_material_issue', { kind: 'return', status: 'draft' });
      await planner.rowReads('erp_material_issue_line', 1, { item: 'Tube', batch: 'T1', quantity: metres(37.8) });
      await planner.edit('erp_material_issue', {}, 'erp_material_issue_line', { 0: { quantity: 1.8 } });
      const clerk = await office.at('stockClerk');
      await clerk.find('production', 'nav_material_issues', office.of('return of TUBE'));
      await clerk.rowReads('erp_material_issue_line', 1, { item: 'Tube', batch: 'T1', quantity: metres(1.8) });
      await clerk.act('erp_material_issue', 'erp_post_material_issue');
      await expectStock(office, 'TUBE', metres(4));
      await (await workOrder(office, 'FRAME')).rowReads('erp_work_order_material', 'Tube', { used_quantity: metres(36) });
    },
  },
  'CT-22': {
    async does(office) {
      const planner = await workOrder(office, 'FRAME');
      expect(await planner.act('erp_work_order', 'erp_finish_work_order', { says: ['outcomeMessages', 'purchase_orders'] })).toContain(office.of('order to COATCO'));
      await planner.reads('erp_work_order', { status: 'finished', made_quantity: pieces(14) });
    },
  },
  'CT-23': {
    async does(office) {
      const buyer = await office.at('purchasing');
      await buyer.find('purchasing', 'nav_purchase_orders', office.of('order to COATCO'));
      await buyer.act('erp_purchase_order', 'erp_close_purchase_order');
      await buyer.reads('erp_purchase_order', { status: 'closed' });
      await buyer.rowReads('erp_purchase_order_line', 1, { item: 'Coating', open_quantity: pieces(0) });
    },
  },
  'CT-24': {
    async does(office) {
      const clerk = await receive(office, 'order to MILL', 'second receipt of TOP', { item: 'Top', quantity: pieces(2) });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt', { says: ['outcomeMessages', 'to_inspect'] });
      await expectStock(office, 'TOP', pieces(15), { waiting: pieces(2), usable: pieces(13) });
      const inspector = await startInspection(office, 'Top', 'inspection of the second tops', pieces(2));
      // Two pieces came, so there are two to measure and not three (rule 205).
      await inspector.fillIn([{ value: 25 }, { value: 25 }, { result: 'ok' }]);
      for (const [i, what] of ['Thickness', 'Thickness', 'No scratches'].entries()) await inspector.rowReads('erp_inspection_check', i + 1, { what, result: 'ok' });
      await finishInspection(inspector, pieces(2), pieces(0));
      await expectStock(office, 'TOP', pieces(15));
      await clerk.find('purchasing', 'nav_purchase_orders', office.of('order to MILL'));
      await clerk.rowReads('erp_purchase_order_line', 1, { item: 'Top', open_quantity: pieces(0) });
    },
  },
  'CT-25': {
    async does(office) {
      const accounts = await billFrom(office, 'order to MILL', 'bill of MILL', { supplier_bill_number: 'W-77', total_on_paper: 300.3 }, { item: 'Top', quantity: 13, unit: PIECE, price: 20, amount: 260 }, {
        1: { category: 'Freight', quantity: 1, price: 13, tax_rate: '10 percent' },
      });
      await accounts.reads('erp_purchase_bill', { net: 273, tax: 27.3, total: 300.3 });
      await accounts.act('erp_purchase_bill', 'erp_post_purchase_bill');
      await accounts.reads('erp_purchase_bill', { status: 'posted', due_date: '2027-04-14' });
      await accounts.rowReads('erp_payable', 1, { open_amount: 300.3, due_date: '2027-04-14' });

      await accounts.open('costs', 'nav_cost_entries');
      office.know('spread freight', await accounts.create('erp_cost_entry', { kind: 'added_cost', amount: 13, spread: 'by_value', purchase_bill_line: `${office.of('bill of MILL')} · 2` }, 'erp_cost_entry_line', [
        { receipt_line: `${office.of('first receipt of TOP')} · 1` }, { receipt_line: `${office.of('second receipt of TOP')} · 1` },
      ]));
      await accounts.act('erp_cost_entry', 'erp_post_cost_entry');
      await accounts.reads('erp_cost_entry', { status: 'posted', entry_date: '2027-03-15' });
      await accounts.rowReads('erp_cost_entry_line', 1, { share: 11 });
      await accounts.rowReads('erp_cost_entry_line', 2, { share: 2 });
    },
  },
  'CT-26': {
    atTheComputer: 'the plan',
    async does(office) {
      const planner = await workOrder(office, 'DESK');
      await planner.edit('erp_work_order', { quantity: 14 });
      await planner.reads('erp_work_order', { status: 'draft', quantity: pieces(14) });
      // The plan is read at a desk.
      await calculate(office, { suggestions: 0, messages: 0, not_planned: 0 });
      const desk = await office.at('production', 'computer');
      await desk.open('planning', 'nav_suggestions');
      await desk.counts('erp_suggestion', 'to_order', 0);
      await desk.view('erp_suggestion', 'to_make');
      await desk.counts('erp_suggestion', 'to_make', 0);
      await desk.open('planning', 'nav_plan_messages');
      await desk.counts('erp_plan_message', 'to_see', 0);
    },
  },
  'CT-27': {
    async does(office) {
      const planner = await workOrder(office, 'DESK');
      await planner.act('erp_work_order', 'erp_release_work_order');
      await planner.reads('erp_work_order', { status: 'released', quantity: pieces(14) });
      for (const [item, quantity] of [['Frame', 14], ['Top', 14], ['Screw', 118]] as const)
        await planner.rowReads('erp_work_order_material', item, { planned_quantity: pieces(quantity), reserved_quantity: pieces(quantity) });
      await planner.rowReads('erp_work_order_operation', ASSEMBLE, { planned_minutes: 440 });
    },
  },
  'CT-28': {
    async does(office) {
      const worker = await assemble(office, 10, 320);
      await worker.reads('erp_work_order_operation', { good_quantity: pieces(10), to_inspect_quantity: pieces(10), minutes_reported: 320 });
      await expectTaken(office, { Frame: 10, Top: 10, Screw: 85 });
      await expectStock(office, 'FRAME', pieces(4));
      await expectStock(office, 'TOP', pieces(5));
      await expectStock(office, 'SCREW', pieces(715));
      await expectNone(office, 'DESK');
    },
  },
  'CT-29': {
    async does(office) {
      const inspector = await startInspection(office, 'Desk', 'inspection of ten desks', pieces(10));
      await finishInspection(inspector, pieces(9), pieces(1), { rejected: 1, reason: 'work', what_is_wrong: 'A leg is loose' });
      await expectStock(office, 'DESK', pieces(9));
      await (await workOrder(office, 'DESK')).rowReads('erp_work_order_operation', ASSEMBLE, { to_inspect_quantity: pieces(0), held_quantity: pieces(1) });
    },
  },
  'CT-30': {
    async does(office) {
      const manager = await office.at('qualityManager');
      await manager.open('quality', 'nav_held_goods');
      await manager.rowReads('erp_hold', 'Desk', { left_quantity: pieces(1), what_is_wrong: 'A leg is loose', reason: 'work' });
      await manager.openRow('Desk');
      await manager.act('erp_hold', 'erp_held_goods_inspect_again', { asked: { note: 'The leg was glued' } });
      await manager.reads('erp_hold', { status: 'decided', left_quantity: pieces(0) });
      const inspector = await startInspection(office, 'Desk', 'inspection of the repaired desk', pieces(1));
      await finishInspection(inspector, pieces(1), pieces(0));
      await expectStock(office, 'DESK', pieces(10));
      await (await workOrder(office, 'DESK')).rowReads('erp_work_order_operation', ASSEMBLE, { to_inspect_quantity: pieces(0), held_quantity: pieces(0) });
    },
  },
  'CT-31': {
    async does(office) {
      const worker = await assemble(office, 4, 115);
      await worker.reads('erp_work_order_operation', { good_quantity: pieces(14), minutes_reported: 435 });
      const inspector = await startInspection(office, 'Desk', 'inspection of four desks', pieces(4));
      await finishInspection(inspector, pieces(4), pieces(0));
      await expectTaken(office, { Frame: 14, Top: 14, Screw: 118 });
      await expectStock(office, 'DESK', pieces(14));
      await expectNone(office, 'FRAME');
      await expectStock(office, 'TOP', pieces(1));
      await expectStock(office, 'SCREW', pieces(682));
    },
  },
  'CT-32': {
    async does(office) {
      const planner = await workOrder(office, 'DESK');
      await planner.act('erp_work_order', 'erp_finish_work_order');
      await planner.reads('erp_work_order', { status: 'finished', made_quantity: pieces(14) });
      // The desks go to the orders that wait for them.
      await expectReserved(office, 'SO-1', 10);
      await expectReserved(office, 'SO-2', 4);
    },
  },
};
