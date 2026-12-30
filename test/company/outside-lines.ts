import type { Month } from './month';
import { PIECE } from './company-data';

const KILOGRAM = 'KGM';
/** The work of one supplier, by the unit in which it is counted. */
const WORK = [{ code: 'POWDER', unit: KILOGRAM, decimals: 3, service: 'MILLING', quantity: 5.125 }, { code: 'PLANK', unit: PIECE, decimals: 0, service: 'PLANING', quantity: 4 }];

/**
 * What the story does not have and the update has to meet (rule 13 of AGENTS.md): lines of outside work that differ in item and unit, for the job that marks them. Of each kind of work one line is on an order that was
 * reopened, whose hook could then write the unit of one line on the other, and one on an order that is confirmed, with a line on the draft of a receipt. Entered beside the story, and gone before it goes on, so no
 * number of the story knows of it.
 */
export const enterOutsideLines = async (m: Month) => {
  const { enter, of } = m;
  await enter('GRINDCO', 'masterData', 'erp_supplier', { code: 'GRINDCO', name: 'Grindco', currency: 'USD', payment_terms: of('30 days'), tax_rate: of('10 %') });
  await enter('GRINDER', 'production', 'erp_work_center', { code: 'GRINDER', name: 'At Grindco', supplier: of('GRINDCO') });
  await enter('BLOCK', 'masterData', 'erp_item', { code: 'BLOCK', name: 'Block', base_unit: PIECE, decimals: 0, tax_rate: of('10 %') });
  await enter('receipt of GRINDCO', 'stockClerk', 'erp_purchase_receipt', { supplier: of('GRINDCO'), warehouse: of('MAIN') });
  for (const { code, unit, decimals, service, quantity } of WORK) {
    const counted = { base_unit: unit, decimals, tax_rate: of('10 %') };
    await enter(code, 'masterData', 'erp_item', { code, name: code, ...counted });
    await enter(service, 'masterData', 'erp_item', { code: service, name: service, kind: 'service', ...counted });
    await enter(`bill of ${code}`, 'production', 'erp_bill_of_materials', { item: of(code), makes: 1 });
    await enter(`operation of ${code}`, 'production', 'erp_bill_of_materials_operation', { bill: of(`bill of ${code}`), operation_number: 10, name: service, service: of(service), work_center: of('GRINDER') });
    await enter(`BLOCK of ${code}`, 'production', 'erp_bill_of_materials_line', { bill: of(`bill of ${code}`), item: of('BLOCK'), quantity: 1, how_taken: 'by_hand', operation: of(`operation of ${code}`) });
    await m.press('production', 'erp_bill_of_materials', 'erp_activate_bill', `bill of ${code}`);
    await enter(`work order of ${code}`, 'production', 'erp_work_order', { product: of(code), quantity: 20, product_warehouse: of('MAIN'), material_warehouse: of('MAIN') });
    await m.press('production', 'erp_work_order', 'erp_release_work_order', `work order of ${code}`);
    const { id: work_order_operation } = await m.only('production', 'erp_work_order_operation', { work_order: of(`work order of ${code}`) });
    for (const order of ['confirmed', 'reopened']) {
      const name = `${order} order of ${code}`;
      await enter(name, 'purchasing', 'erp_purchase_order', { supplier: of('GRINDCO'), warehouse: of('MAIN') });
      await enter(`${name}/1`, 'purchasing', 'erp_purchase_order_line', { purchase_order: of(name), item: of(service), quantity, price: 2, work_order_operation });
      await m.press('purchasing', 'erp_purchase_order', 'erp_confirm_purchase_order', name);
    }
    await m.press('purchasing', 'erp_purchase_order', 'erp_reopen_purchase_order', `reopened order of ${code}`);
    await enter(`receipt of ${code}`, 'stockClerk', 'erp_purchase_receipt_line', { purchase_receipt: of('receipt of GRINDCO'), order_line: of(`confirmed order of ${code}/1`), quantity: 1 });
  }
};

/** The lines as they are marked, with what the job must not write on them. */
export const outsideLines = async (m: Month) => {
  const lines: Record<string, unknown> = {};
  for (const { code } of WORK)
    for (const [object, name] of [['erp_purchase_order_line', `confirmed order of ${code}/1`], ['erp_purchase_order_line', `reopened order of ${code}/1`], ['erp_purchase_receipt_line', `receipt of ${code}`]] as const) {
      const { item, unit, outside_work } = await m.one('stockClerk', object, name);
      lines[name] = [Object.keys(m.ids).find((one) => m.ids[one] === item), unit, outside_work];
    }
  return lines;
};
export const OUTSIDE_LINES = Object.fromEntries(WORK.flatMap(({ code, unit, service }) => [`confirmed order of ${code}/1`, `reopened order of ${code}/1`, `receipt of ${code}`].map((name) => [name, [service, unit, true]])));

/** Everything of it that is open: the draft is deleted, and the orders are cancelled. */
export const takeOutsideLinesAway = async (m: Month) => {
  const deleted = await m.day.people.stockClerk.call('DELETE', `/data/erp_purchase_receipt/${m.of('receipt of GRINDCO')}`);
  if (!deleted.ok) throw new Error(`The receipt is not deleted: ${deleted.code} ${deleted.message}`);
  for (const { code } of WORK) {
    for (const order of ['confirmed', 'reopened']) await m.press('purchasing', 'erp_purchase_order', 'erp_cancel_purchase_order', `${order} order of ${code}`);
    await m.press('production', 'erp_work_order', 'erp_cancel_work_order', `work order of ${code}`);
  }
};
