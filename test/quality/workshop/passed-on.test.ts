import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../../making/reports/floor';
import { openShop, type Shop } from './shop';

const STEPS = [
  { operation_number: 10, name: 'Assemble', reported: true },
  { operation_number: 20, name: 'Pack', reported: true },
];

/** Rules 210 and 211 of docs/stages/06-quality/design.md: what pieces that wait or are held change of a work order. */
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
  /** An order for 10 DESK, with this operation inspected. */
  const order = async (number = 10) => {
    const drafted = await shop.draft('DESK', 10, { bill: null, steps: STEPS });
    await shop.good(shop.inspects(drafted.id, number));
    await shop.release(drafted.id);
    return drafted;
  };
  /** So many good pieces wait, and so many are held: what else the operation had made has passed. Answers the inspection that is open and the hold. */
  const leaves = async (id: string, number: number, waits: number, held: number) => {
    const { inspections } = shop;
    const [first] = await shop.lookedAt(id, number);
    const { id: open } = waits ? (await shop.good(inspections.split(first.id, waits))) as { id: string } : { id: undefined };
    const finished = await shop.good(inspections.finish(first.id, held ? { rejected: held, reason: 'work' } : {}));
    return { waiting: open ? await inspections.one(open) : undefined, hold: held ? (await shop.rows('erp_hold', { id: finished.hold_id }))[0] : undefined };
  };

  it('the next operation gets the good pieces that neither wait nor are held, and is told of the others', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    await leaves(id, 10, 4, 2);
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
    const { id } = await order(20);
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 6);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 0, open_quantity: 10 });
    await leaves(id, 20, 3, 1);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 2, open_quantity: 8 });
    expect(await shop.progress(id, 20)).toEqual([6, 0, 0, 4, 4]);
  });

  it('Release of a reopened order counts what was passed on', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    await leaves(id, 10, 4, 0);
    await shop.did(id, 20, 5);
    await shop.reopen(id);
    await shop.release(id);
    expect(await shop.progress(id, 20)).toEqual([5, 0, 0, 1, 5]);
  });

  it('Release refuses when what now comes behind an operation has processed more than it has passed on', async () => {
    const { id } = await shop.draft('DESK', 10, { bill: null, steps: [STEPS[0], { operation_number: 20, name: 'Paint', reported: true }, { ...STEPS[1], operation_number: 30 }] });
    await shop.good(shop.inspects(id, 20));
    await shop.release(id);
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 10);
    await leaves(id, 20, 5, 0);
    await shop.reopen(id);
    // All ten that are painted are good, and that would be enough.
    const { id: paint } = await shop.operation(id, 20);
    await shop.good(shop.edit('erp_work_order_operation', paint, { operation_number: 5 }));
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', '10 Assemble has already processed 10, and 5 Paint before it has passed on 5.'));
    await shop.good(shop.edit('erp_work_order_operation', paint, { operation_number: 20 }));
    await shop.release(id);
  });

  it('the reversal of a report leaves the next operation what it has processed, without what waits', async () => {
    const { id } = await shop.released('DESK', 10, { bill: null, steps: STEPS });
    const { id: report } = await shop.did(id, 10, 4);
    // The second one is inspected.
    await shop.reopen(id);
    await shop.good(shop.inspects(id, 10));
    await shop.release(id);
    await shop.did(id, 10, 6);
    await leaves(id, 10, 3, 0);
    await shop.did(id, 20, 4);
    const [{ report_number }] = await shop.rows('erp_production_report', { id: report });
    // Without the first, 6 are good, and 3 of them wait.
    expect(await shop.reverse(report)).toMatchObject(
      refused('MORE_THAN_GIVEN', `${report_number} cannot be reversed, because 20 Pack has already processed what 10 Assemble passed on. Reverse its reports first.`),
    );
  });

  it('a work order is not finished while pieces wait or are held, and Finish Anyway does not pass over them', async () => {
    const { id, number } = await order();
    await shop.did(id, 10, 10);
    const stays = `${number} is not finished.`;
    const [all] = await shop.lookedAt(id, 10);
    const ten = `10 Assemble: 10 wait to be inspected (${all.inspection_number}). Finish the inspections first.`;
    for (const anyway of [false, true]) expect(await shop.tryFinish(id, anyway)).toMatchObject(refused('PIECES_NOT_PASSED_ON', `${ten}\n${stays}`));
    const { waiting, hold } = await leaves(id, 10, 4, 2);
    const waits = `10 Assemble: 4 wait to be inspected (${waiting!.inspection_number}). Finish the inspections first.`;
    const held = `10 Assemble: 2 are held (${hold!.hold_number}). A quality manager decides about them first.`;
    expect(await shop.tryFinish(id, true)).toMatchObject(refused('PIECES_NOT_PASSED_ON', [waits, held, stays].join('\n')));
    await shop.reopen(id);
    expect(await shop.tryFinish(id, true)).toMatchObject(refused('PIECES_NOT_PASSED_ON'));
    expect(await shop.order(id)).toMatchObject({ status: 'draft' });
  });

  it('the decisions about pieces wait for the card that builds them, and what is never possible is refused', async () => {
    const { id } = await order();
    await shop.did(id, 10, 10);
    const { hold } = await leaves(id, 10, 0, 2);
    const press = (action: string, params = {}) => shop.press('erp_hold', `erp_held_goods_${action}`, hold!.id, 'qualityManager', params);
    for (const [action, params] of [['good_after_all', {}], ['use_as_is', { note: 'A scratch' }], ['inspect_again', {}], ['scrap', {}]] as const)
      expect(await press(action, params), action).toMatchObject(refused('NOT_BUILT_YET'));
    expect(await press('return_to_supplier')).toMatchObject(
      refused('DECISION_NOT_FOR_PIECES', `${hold!.hold_number} is about pieces at an operation. They are in no stock, so they are not returned to a supplier.`),
    );
    expect(await shop.rows('erp_hold_decision', { hold: hold!.id })).toEqual([]);
  });

  // Rule 220. When it has a plan for received goods, that comes first (test/quality/hold-goods.test.ts).
  it('who is responsible for goods that are put aside by hand is that of the plan by which they are inspected when they are made', async () => {
    await shop.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
    await shop.good(shop.call('qualityManager', 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_made: shop.idOf('LOOK') }));
    await shop.good(shop.press('erp_stock_balance', 'erp_hold_goods', (await shop.at('LEG')).id, 'clerk', { quantity: 1, reason: 'work' }));
    expect(await shop.rows('erp_hold', { item: shop.idOf('LEG') })).toMatchObject([{ responsible: shop.people.Ana }]);
  });
});
