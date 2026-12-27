import assert from 'node:assert/strict';
import { vi } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import type { Shop } from '../outside/shop';

/** The demo staff by the names of the tests: test/fixtures/stock-company.ts. Everybody who writes something that is saved is one of them. */
export const STAFF = {
  clerk: 'Marcus Reyes', manager: 'Dana Whitfield', production: 'Hanna Brandt', shopfloor: 'Tom Alder', sales: 'Owen Castellano', purchasing: 'Greta Lindholm', accountsManager: 'Edith Varga', masterData: 'Priya Nair',
  // Maple Lane has nobody who only inspects: whoever is responsible for quality does both.
  qualityManager: 'Ingrid Solberg', inspector: 'Ingrid Solberg',
};

/**
 * What the last two weeks brought at Maple Lane Furniture beside the story of maple-lane.ts: docs/stages/05/design.md, *Demo data*. It is done with the buttons, by the people whose work it is, on
 * the demo company as it is without it, and what they wrote is saved as src/data/outside/saved.json and src/data/planning/saved.json.
 *
 * Steel frames are welded here, coated by Stonebridge and assembled here. One lot of 8 came back with one scratched, and Maple Lane pays for that one. One lot of 10 is away and should have been back
 * yesterday. One of 12 is ordered and welded, and nobody has sent it. Ten drawers are made by a joinery that makes no fewer than twelve.
 *
 * Two customers order big desks, and Purchasing orders legs: 100 are on their way, and 40 stand on a draft that nobody has confirmed.
 */
export const playLastWeeks = async (shop: Shop) => {
  const { good, press, create, idOf } = shop;
  const { purchase, confirmOrder, orderOutside, editLine } = ordering(shop);
  const { receiveWork } = receiving(shop);
  const midnight = Date.parse(new Date().toISOString().slice(0, 10));
  /** Counted from the day on which the company is loaded, whatever day it is in the story. */
  const day = (days: number) => new Date(midnight + days * 86_400_000).toISOString().slice(0, 10);
  /** From here on it is this time on the day so many days ago. */
  const at = (ago: number, time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    const moment = midnight - ago * 86_400_000 + (hours! * 60 + minutes!) * 60_000;
    assert.ok(moment > now, `${ago} days ago at ${time} comes after what stands before it`);
    now = moment;
    vi.setSystemTime(moment);
  };
  let now = midnight - 30 * 86_400_000;
  vi.useFakeTimers({ toFake: ['Date'], now });
  const METRE = 'MTR';
  const WORKSHOP = idOf('WORKSHOP');

  const workOrder = async (product: string, quantity: number, start: number, due: number, note: string) => {
    const { id } = await create('production', 'erp_work_order', {
      product: idOf(product), quantity, start_on: day(start), due_on: day(due), note, material_warehouse: WORKSHOP, product_warehouse: WORKSHOP, reserve_stock: 'by_hand',
    });
    await shop.release(id);
    return id as string;
  };
  /** *Order Outside Work*, with the day that the supplier told, and Confirm. Answers the line. */
  const ordered = async (work: string, number: number, expected: number, changes: Record<string, unknown> = {}) => {
    const { drafts: [draft] } = await orderOutside([work], number);
    const [line] = await shop.rows('erp_purchase_order_line', { purchase_order: draft!.id });
    await good(editLine(line!.id, { expected_on: day(expected), ...changes }));
    await good(confirmOrder(draft!.id));
    return line!.id as string;
  };
  /** *Send*, and the clerk posts the draft. */
  const sent = async (work: string) => {
    await good(press('erp_work_order_operation', 'erp_send_outside_work', (await shop.operation(work, 20)).id, 'clerk'));
    const [draft] = await shop.rows('erp_material_issue', { work_order: work, status: 'draft' });
    await good(press('erp_material_issue', 'erp_post_material_issue', draft!.id, 'clerk'));
  };

  at(18, '09:00');
  const frames = await shop.bill('FRM-120', [
    { operation_number: 10, name: 'Weld', work_center: idOf('WELD'), setup_minutes: 20, minutes: 25, reported: true, instructions: 'Grind the seams flat before it goes to the coater.' },
    { operation_number: 20, name: 'Powder coat', service: idOf('SRV-PWD'), work_center: idOf('COATER'), instructions: 'Black, fine texture. Hang it by the holes for the feet.' },
    { operation_number: 30, name: 'Assemble', work_center: idOf('BENCH'), setup_minutes: 5, minutes: 10, reported: true },
  ], [['TUB-30', 4.2, 'when_reported', 10], ['FOT-M8', 4, 'when_reported', 30]]);
  await good(shop.activate(frames.id));
  const drawers = await shop.bill('DRW-450', [{ operation_number: 10, name: 'Make', service: idOf('SRV-DRW'), work_center: idOf('JOINER'), instructions: 'Dovetailed at the front. The knobs come with the order.' }], [['KNB-32', 1, 'by_hand', 10]]);
  await good(shop.activate(drawers.id));
  at(17, '10:30');
  await shop.receive('WORKSHOP', [{ item: 'TUB-30', quantity: 180, unit: METRE, unit_cost: 3.9 }, { item: 'FOT-M8', quantity: 160, unit: UNITS.piece, unit_cost: 0.55 }, { item: 'KNB-32', quantity: 40, unit: UNITS.piece, unit_cost: 0.8 }], { reason: 'opening_stock', note: 'Bought with the tools of the old forge.' });

  at(15, '08:30');
  const back = await workOrder('FRM-120', 8, -15, 1, 'The first lot of frames.');
  at(14, '15:30');
  await shop.did(back, 10, 8, 0, { minutes: 215 });
  at(14, '16:10');
  const coated = await ordered(back, 20, -6, { scrapped_is_paid: true });
  at(13, '09:20');
  await sent(back);

  at(12, '08:40');
  const away = await workOrder('FRM-120', 10, -12, 4, 'For the desks of a school.');
  at(10, '15:50');
  await shop.did(away, 10, 10, 0, { minutes: 265 });
  at(9, '10:00');
  await ordered(away, 20, -1);
  at(9, '11:20');
  const waiting = await purchase('S-1004', [{ item: 'LEG-710', quantity: 40, price: 11.9, warehouse: WORKSHOP, expected_on: day(3) }]);
  await good(shop.call('purchasing', 'PATCH', `/data/erp_purchase_order/${waiting.id}`, { note: 'They want to name a new price first.' }));
  at(8, '09:10');
  await sent(away);

  at(6, '10:40');
  await receiveWork([{ for: coated, good: 7, scrapped: 1 }], { from: 'S-1009', warehouse: 'WORKSHOP' });
  at(6, '14:00');
  const legs = await purchase('S-1004', [{ item: 'LEG-710', quantity: 100, price: 11.9, warehouse: WORKSHOP, expected_on: day(2) }]);
  await good(confirmOrder(legs.id));

  at(5, '08:30');
  const notSent = await workOrder('FRM-120', 12, -5, 12, 'For stock.');
  at(4, '09:00');
  const drawer = await workOrder('DRW-450', 10, -4, 16, 'For the next series of the big desk.');
  at(4, '11:00');
  await ordered(drawer, 10, 14, { quantity: 12 });

  const sold = async (customer: string, customer_order_number: string, note: string, line: Record<string, unknown>) => {
    const { id } = await create('sales', 'erp_sales_order', { customer: idOf(customer), currency: 'USD', warehouse: WORKSHOP, customer_order_number, note });
    await create('sales', 'erp_sales_order_line', { sales_order: id, item: idOf('DSK-180'), price: 689, warehouse: WORKSHOP, ...line });
    await good(press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales'));
  };
  at(3, '11:15');
  await sold('C-2001', 'BB-6114', 'For the office of a client who moves in soon.', { quantity: 8, promised_on: day(6) });
  at(2, '14:20');
  await sold('C-2003', 'MPL-2-131', 'For the study rooms in the new wing.', { quantity: 30, discount: 10, promised_on: day(40) });
  at(2, '15:40');
  await shop.did(notSent, 10, 12, 0, { minutes: 310 });
  at(2, '16:20');
  await ordered(notSent, 20, 10);

  return {
    /** The run that nobody asks for, of this night. */
    async tonight() {
      at(0, '02:00');
      const engine = shop.stack.kernel.getService<any>('objectql');
      await engine.insert('erp_planning_run', { slot: 'waiting', status: 'waiting', asked_by: null, asked_at: new Date().toISOString() }, { context: { isSystem: true } });
      await shop.stack.kernel.getService<any>('job').trigger('erp_work_planning_run');
    },
  };
};
