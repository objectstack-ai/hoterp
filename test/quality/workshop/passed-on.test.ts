import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../../making/reports/floor';
import { openShop, type Shop } from './shop';

const STEPS = [
  { operation_number: 10, name: 'Assemble', reported: true },
  { operation_number: 20, name: 'Pack', reported: true },
];

/** Rules 210 and 211 of docs/stages/06-quality/design.md: what pieces that wait or are held change of a work order, whatever has made them wait. */
describe('What an operation has passed on', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.empty());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const order = () => shop.released('DESK', 10, { bill: null, steps: STEPS });

  it('the next operation gets the good pieces that neither wait nor are held, and is told of the others', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    await shop.waits(id, 10, 4);
    await shop.held(id, 10, 2);
    // Good, scrapped, minutes, ready, left to do. Nobody makes pieces again that only wait.
    expect(await shop.progress(id, 10)).toEqual([10, 0, 0, 0, 0]);
    expect(await shop.progress(id, 20)).toEqual([0, 0, 0, 4, 10]);
    expect(await shop.report(id, 20, 5)).toMatchObject(
      refused('MORE_THAN_GIVEN', '5 at 20 Pack are too many, because 4 are ready there. Of the pieces of 10 Assemble, 4 wait to be inspected and 2 are held.'),
    );
    await shop.did(id, 20, 4);
    expect(await shop.report(id, 20, 1)).toMatchObject(refused('MORE_THAN_GIVEN'));
    expect(await shop.order(id)).toMatchObject({ made_quantity: 4, open_quantity: 6 });
  });

  it('what waits or is held at the last operation is not made yet, and is still open', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 6);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 6, open_quantity: 4 });
    await shop.waits(id, 20, 3);
    await shop.held(id, 20, 1);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 2, open_quantity: 8 });
    expect(await shop.progress(id, 20)).toEqual([6, 0, 0, 4, 4]);
  });

  it('Release of a reopened order counts what was passed on', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 6);
    await shop.reopen(id);
    // The four that nobody has packed.
    await shop.waits(id, 10, 4);
    await shop.release(id);
    expect(await shop.progress(id, 20)).toEqual([6, 0, 0, 0, 4]);
  });

  it('Release refuses when what now comes behind an operation has processed more than it has passed on', async () => {
    const { id } = await shop.released('DESK', 10, { bill: null, steps: [STEPS[0], { operation_number: 20, name: 'Paint', reported: true }, { ...STEPS[1], operation_number: 30 }] });
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 10);
    await shop.waits(id, 20, 5);
    await shop.reopen(id);
    // All ten that are painted are good, and that would be enough.
    const { id: paint } = await shop.operation(id, 20);
    await shop.good(shop.edit('erp_work_order_operation', paint, { operation_number: 5 }));
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', '10 Assemble has already processed 10, and 5 Paint before it has passed on 5.'));
    await shop.good(shop.edit('erp_work_order_operation', paint, { operation_number: 20 }));
    await shop.release(id);
  });

  it('the reversal of a report leaves the next operation what it has processed, without what waits', async () => {
    const { id } = await order();
    const { id: report } = await shop.did(id, 10, 4);
    await shop.did(id, 10, 6);
    await shop.waits(id, 10, 3);
    await shop.did(id, 20, 4);
    const [{ report_number }] = await shop.rows('erp_production_report', { id: report });
    // Without it 6 are good, and 3 of them wait.
    expect(await shop.reverse(report)).toMatchObject(
      refused('MORE_THAN_GIVEN', `${report_number} cannot be reversed, because 20 Pack has already processed what 10 Assemble passed on. Reverse its reports first.`),
    );
  });

  it('a work order is not finished while pieces wait or are held, and Finish Anyway does not pass over them', async () => {
    const { id, number } = await order();
    await shop.did(id, 10, 10);
    const inspection = await shop.waits(id, 10, 4);
    const waits = `10 Assemble: 4 wait to be inspected (${inspection.inspection_number}). Finish the inspections first.`;
    const stays = `${number} is not finished.`;
    for (const anyway of [false, true]) expect(await shop.tryFinish(id, anyway)).toMatchObject(refused('PIECES_NOT_PASSED_ON', `${waits}\n${stays}`));
    const hold = await shop.held(id, 10, 2);
    const held = `10 Assemble: 2 are held (${hold.hold_number}). A quality manager decides about them first.`;
    expect(await shop.tryFinish(id, true)).toMatchObject(refused('PIECES_NOT_PASSED_ON', [waits, held, stays].join('\n')));
    await shop.reopen(id);
    expect(await shop.tryFinish(id, true)).toMatchObject(refused('PIECES_NOT_PASSED_ON'));
    expect(await shop.order(id)).toMatchObject({ status: 'draft' });
  });

  it('the reversal, the inspection and the hold of pieces wait for the cards that build them, and what is never possible is refused', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    const inspection = await shop.waits(id, 10, 4);
    const hold = await shop.held(id, 10, 2);
    const press = (action: string, params = {}) => shop.press('erp_hold', `erp_held_goods_${action}`, hold.id, 'qualityManager', params);
    expect(await shop.press('erp_inspection', 'erp_finish_inspection', inspection.id, 'inspector', {})).toMatchObject(refused('NOT_BUILT_YET'));
    for (const [action, params] of [['good_after_all', {}], ['use_as_is', { note: 'A scratch' }], ['inspect_again', {}], ['scrap', {}]] as const)
      expect(await press(action, params), action).toMatchObject(refused('NOT_BUILT_YET'));
    expect(await press('return_to_supplier')).toMatchObject(
      refused('DECISION_NOT_FOR_PIECES', `${hold.hold_number} is about pieces at an operation. They are in no stock, so they are not returned to a supplier.`),
    );
    expect(await shop.rows('erp_hold_decision', { hold: hold.id })).toEqual([]);
  });

  // Rule 220. When it has a plan for received goods, that comes first (test/quality/hold-goods.test.ts).
  it('who is responsible for goods that are put aside by hand is that of the plan by which they are inspected when they are made', async () => {
    await shop.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
    await shop.good(shop.call('qualityManager', 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_made: shop.idOf('LOOK') }));
    await shop.good(shop.press('erp_stock_balance', 'erp_hold_goods', (await shop.at('LEG')).id, 'clerk', { quantity: 1, reason: 'work' }));
    expect(await shop.rows('erp_hold', { item: shop.idOf('LEG') })).toMatchObject([{ responsible: shop.people.Ana }]);
  });
});
