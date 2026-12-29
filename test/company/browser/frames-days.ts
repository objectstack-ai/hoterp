import { expect } from '@playwright/test';
import { METRE } from '../company-data';
import { metres, New, pieces, type Said } from './desk';
import { prints } from './papers';
import { acceptDifference, billFrom, expectStock, finishInspection, receive, startInspection, type StepsOnScreen } from './steps-in-common';

const TUBE = 'Tube';
/** From Monday 8 March, when the tubes come, to Monday 15 March, when the desks are released. */
export const FRAMES_DAYS: StepsOnScreen = {
  'CT-10': {
    async does(office) {
      const clerk = await receive(office, 'order to METALCO', 'receipt of TUBE', { item: 'Tube', quantity: metres(40) });
      await clerk.edit('erp_purchase_receipt', {}, 'erp_purchase_receipt_line', { 0: { batch: new New('erp_batch', 'T1', { batch_number: 'T1' }) } });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt');
      await clerk.reads('erp_purchase_receipt', { status: 'posted' });
      await expectStock(office, 'TUBE', metres(40));
    },
  },
  'CT-11': {
    async does(office) {
      const planner = await office.at('production');
      await planner.find('production', 'nav_work_orders', office.of('work order of FRAME'));
      // It says something else when a material is short.
      await planner.act('erp_work_order', 'erp_release_work_order');
      await planner.reads('erp_work_order', { status: 'released', quantity: pieces(15) });
      await planner.rowReads('erp_work_order_operation', '10 · Weld', { planned_minutes: 100, ready_quantity: pieces(15) });
      await planner.rowReads('erp_work_order_material', TUBE, { planned_quantity: metres(37.8), still_needed_quantity: metres(37.8), reserved_quantity: metres(37.8) });
    },
  },
  'CT-12': {
    async does(office) {
      const planner = await office.at('production');
      await planner.find('production', 'nav_work_orders', office.of('work order of FRAME'));
      office.know('issue of TUBE', await planner.makes('erp_material_issue', 'erp_work_order', 'erp_issue_materials'));
      const clerk = await office.at('stockClerk');
      await clerk.find('production', 'nav_material_issues', office.of('issue of TUBE'));
      await clerk.rowReads('erp_material_issue_line', 1, { item: TUBE, quantity: metres(37.8) });
      await clerk.edit('erp_material_issue', {}, 'erp_material_issue_line', { 0: { batch: 'T1' } });
      await clerk.act('erp_material_issue', 'erp_post_material_issue');
      await clerk.reads('erp_material_issue', { status: 'posted' });
      await expectStock(office, 'TUBE', metres(2.2));
      await planner.find('production', 'nav_work_orders', office.of('work order of FRAME'));
      await planner.rowReads('erp_work_order_material', TUBE, { used_quantity: metres(37.8), still_needed_quantity: metres(0) });
    },
  },
  'CT-13': {
    async does(office) {
      const welder = await office.at('shopFloor');
      await welder.find('production', 'nav_to_do', '10 · Weld');
      await welder.act('erp_work_order_operation', 'erp_report_operation', { asked: { good_quantity: 15, minutes: 105, scrapped_quantity: 1, scrap_reason: 'work' } });
      await welder.reads('erp_work_order_operation', { good_quantity: pieces(15), scrapped_quantity: pieces(1), minutes_reported: 105 });
      const planner = await office.at('production');
      await planner.find('production', 'nav_work_orders', office.of('work order of FRAME'));
      await planner.rowReads('erp_work_order_operation', '20 · Coat', { ready_quantity: pieces(15) });
    },
  },
  'CT-14': {
    async does(office) {
      const buyer = await office.at('purchasing');
      await buyer.open('purchasing', 'nav_outside_work_purchasing');
      await buyer.forTicked('erp_work_order_operation', 'erp_order_outside_work', ['20 · Coat']);
      const [ofCoatco] = await buyer.madeDocuments('erp_work_order_operation', 'erp_order_outside_work', ['Coatco']);
      await buyer.isAt('erp_purchase_order');
      await buyer.closeWindows();
      expect(await buyer.itsNumber()).toBe(office.know('order to COATCO', ofCoatco));
      await buyer.reads('erp_purchase_order', { status: 'draft', supplier: 'Coatco' });
      await buyer.rowReads('erp_purchase_order_line', 1, { item: 'Coating', quantity: pieces(15), price: 6, amount: 90 });
      await buyer.act('erp_purchase_order', 'erp_confirm_purchase_order');
      await buyer.reads('erp_purchase_order', { status: 'confirmed', total: 90 });
    },
  },
  'CT-15': {
    async does(office) {
      const planner = await office.at('production');
      await planner.find('production', 'nav_outside_work_production', '20 · Coat');
      office.know('frames to COATCO', await planner.makes('erp_material_issue', 'erp_work_order_operation', 'erp_send_outside_work'));
      const clerk = await office.at('stockClerk');
      await clerk.find('production', 'nav_material_issues', office.of('frames to COATCO'));
      await clerk.reads('erp_material_issue', { status: 'draft', pieces_quantity: pieces(15), supplier_name: 'Coatco' });
      await clerk.hasNoLines('erp_material_issue_line');
      await clerk.act('erp_material_issue', 'erp_post_material_issue');
      await clerk.reads('erp_material_issue', { status: 'posted' });
      await prints(clerk, 'erp_material_issue', 'erp_print_shipping_note', {
        page: 'erp_shipping_note', heading: 'Shipping Note ${record.issue_number}', says: { issue_date: '2027-03-10', supplier_name: 'Coatco', purchase_orders: office.of('order to COATCO'), pieces_quantity: pieces(15) },
        lines: [[office.of('work order of FRAME'), 'Frame', 20, 'Coat']],
      });
      await planner.open('production', 'nav_outside_work_production');
      await planner.view('erp_work_order_operation', 'outside_at_supplier');
      if (planner.isPhone) {
        // ⚠ A fault of the console (#827, objectstack#46990): the planner has had this page open before, and more often than not it shows the 0 pieces of then, though the server has answered 15. A person presses
        // *Refresh*, and so does the test. Take this branch away, and leave the line below for both, in the pull request that brings the platform with the repair.
        await planner.openRow('20 · Coat');
        await planner.refresh();
        await planner.reads('erp_work_order_operation', { supplier_name: 'Coatco', at_supplier_quantity: pieces(15) });
      } else await planner.rowReads('erp_work_order_operation', '20 · Coat', { supplier_name: 'Coatco', at_supplier_quantity: pieces(15) });
    },
  },
  'CT-16': {
    async does(office) {
      const clerk = await receive(office, 'order to MILL', 'first receipt of TOP', { item: 'Top', quantity: pieces(13) });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt', { says: ['outcomeMessages', 'to_inspect'] });
      await clerk.reads('erp_purchase_receipt', { status: 'posted' });
      await expectStock(office, 'TOP', pieces(15), { waiting: pieces(13), usable: pieces(2) });
    },
  },
  'CT-17': {
    async does(office) {
      const inspector = await startInspection(office, 'Top', 'inspection of the first tops', pieces(13));
      await inspector.fillIn([{ value: 25 }, { value: 25.5 }, { value: 24.4, note: 'Too thin' }, { result: 'not_ok', note: 'Scratched' }]);
      const checks: Said[] = [{ what: 'Thickness', value: 25, result: 'ok' }, { what: 'Thickness', value: 25.5, result: 'ok' }, { what: 'Thickness', value: 24.4, result: 'not_ok', note: 'Too thin' }, { what: 'No scratches', result: 'not_ok', note: 'Scratched' }];
      for (const [i, said] of checks.entries()) await inspector.rowReads('erp_inspection_check', i + 1, said);
      // Finishing it is not the clerk's, who sees it as it stands. The inspector has the button there a moment later.
      const clerk = await office.at('stockClerk');
      await clerk.find('quality', 'nav_to_inspect', office.of('inspection of the first tops'));
      await clerk.reads('erp_inspection', { status: 'in_progress' });
      await clerk.hasNoButton('erp_inspection', 'erp_finish_inspection');
      await finishInspection(inspector, pieces(11), pieces(2), { rejected: 2, reason: 'material', what_is_wrong: 'Too thin and scratched' });
      await expectStock(office, 'TOP', pieces(15), { held: pieces(2), usable: pieces(13) });
      // What happens to them is not the inspector's to say.
      await inspector.open('quality', 'nav_held_goods');
      await inspector.openRow('Top');
      await inspector.hasNoButton('erp_hold', 'erp_held_goods_return_to_supplier');
    },
  },
  'CT-18': {
    async does(office) {
      const manager = await office.at('qualityManager');
      await manager.open('quality', 'nav_held_goods');
      await manager.rowReads('erp_hold', 'Top', { left_quantity: pieces(2), what_is_wrong: 'Too thin and scratched', reason: 'material' });
      await manager.openRow('Top');
      const hold = await manager.itsNumber();
      office.know('return of TOP', await manager.makes('erp_purchase_receipt', 'erp_hold', 'erp_held_goods_return_to_supplier', { asked: { replacement: true } }));
      const clerk = await office.at('stockClerk');
      await clerk.find('purchasing', 'nav_receipts', office.of('return of TOP'));
      await clerk.reads('erp_purchase_receipt', { kind: 'return', status: 'draft' });
      await clerk.rowReads('erp_purchase_receipt_line', 1, { item: 'Top', quantity: pieces(2) });
      await clerk.act('erp_purchase_receipt', 'erp_post_receipt');
      await expectStock(office, 'TOP', pieces(13));
      await manager.open('quality', 'nav_held_goods');
      await manager.view('erp_hold', 'default');
      await manager.rowReads('erp_hold', hold, { status: 'decided', left_quantity: pieces(0) });
      await clerk.find('purchasing', 'nav_purchase_orders', office.of('order to MILL'));
      await clerk.rowReads('erp_purchase_order_line', 1, { item: 'Top', open_quantity: pieces(2) });
    },
  },
  'CT-19': {
    async does(office) {
      const accounts = await billFrom(office, 'order to METALCO', 'bill of METALCO for TUBE', { supplier_bill_number: 'M-1001', total_on_paper: 136.4 }, { item: 'Tube', quantity: 40, unit: METRE, price: 3 }, { 0: { price: 3.1 } });
      await accounts.reads('erp_purchase_bill', { net: 124, tax: 12.4, total: 136.4 });
      await acceptDifference(office, 'bill of METALCO for TUBE', { reasons: ['higher_price'], places: { line: '1' } });
      await accounts.reads('erp_purchase_bill', { status: 'posted', due_date: '2027-03-24' });
      await accounts.rowReads('erp_payable', 1, { open_amount: 136.4, due_date: '2027-03-24' });
      await office.month.costsAreWorkedOut();
      await accounts.open('costs', 'nav_item_costs');
      await accounts.rowReads('erp_item_cost', 'TUBE', { average: 3.1, value: 6.82, quantity: metres(2.2) });
    },
  },
};
