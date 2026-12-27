import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { WorkshopQuality } from '../../../src/reports/quality.report';
import { day } from '../../fixtures/stock-company';
import { refused } from '../../making/reports/floor';
import { openShop, type Shop } from './shop';

const done = { ok: true };
const DESK = {
  item: 'DESK', makes: 1,
  lines: [{ item: 'TOP', quantity: 1, how_taken: 'when_reported' as const }, { item: 'LEG', quantity: 4, how_taken: 'when_reported' as const }],
  operations: [{ operation_number: 10, name: 'Assemble', reported: true }, { operation_number: 20, name: 'Pack', reported: true }],
};

/** The last column of rule 213 of docs/stages/06-quality/design.md, with 115, 207, 211 and 219. The numbers are those of docs/stages/06-quality/examples.md. */
describe('Decisions about pieces that are held at an operation', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.inspectsMade('DESK', null);
    await shop.activeBill(DESK);
    await shop.holds({ TOP: 1000, LEG: 1000 });
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
  });

  const { decide, takeBack } = {
    decide: (...what: Parameters<Shop['held']['decide']>) => shop.held.decide(...what),
    /** Of the only *Scrap* on a hold. */
    takeBack: async (hold: string) => shop.held.takeBack((await shop.held.decisionsOn(hold)).find(({ decision }) => decision === 'scrap')!.id),
  };
  /** Finishes the only open inspection of an operation. Answers its id and that of the hold. */
  const finish = async (order: string, number: number, rejected = 0) => {
    const [{ id }, ...others] = (await shop.lookedAt(order, number)).filter(({ status }) => status === 'open');
    expect(others).toEqual([]);
    const { data, ...answer } = await shop.inspections.finish(id, rejected ? { rejected, reason: 'work' } : {});
    expect(answer).toMatchObject(done);
    return { inspection: id as string, hold: data.hold_id as string };
  };
  /** EX-06-145: Assemble is inspected, 10 of an order for 10 are assembled, 2 are rejected and 8 packed. */
  const twoRejected = async (packed = 8) => {
    const { id, number } = await shop.draft('DESK', 10);
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    const report = await shop.did(id, 10, 10);
    const { inspection, hold } = await finish(id, 10, 2);
    if (packed) await shop.did(id, 20, packed);
    return { id, number, report, inspection, hold };
  };
  /** The product is inspected, and so many of the 10 that are packed are rejected. */
  const packed = async (rejected: number, others = {}) => {
    await shop.inspectsMade('DESK');
    const { id, number } = await shop.released('DESK', 10, others);
    await shop.did(id, 10, 10);
    const report = await shop.did(id, 20, 10);
    return { id, number, report, ...(await finish(id, 20, rejected)) };
  };
  /** Good, scrapped, to inspect and held of an operation, and what is left to do there. */
  const at = async (order: string, number: number) => {
    const step = await shop.operation(order, number);
    return ['good_quantity', 'scrapped_quantity', 'to_inspect_quantity', 'held_quantity', 'left_to_do_quantity'].map((field) => Number(step[field] ?? 0));
  };
  const ready = async (order: string, number: number) => Number((await shop.operation(order, number)).ready_quantity);
  const desks = async () => (await shop.onHand())['DESK MAIN'] ?? 0;
  const numbers = async (order: string) => {
    const { made_quantity, open_quantity } = await shop.order(order);
    return [Number(made_quantity), Number(open_quantity)];
  };
  const refusedToPack = refused('MORE_THAN_GIVEN');

  it('EX-06-146 two are made again', async () => {
    const { id, hold } = await twoRejected();
    expect(await decide(hold, 'scrap', 2)).toMatchObject({ ok: true, data: { outcome: 'pieces' } });
    expect(await at(id, 10)).toEqual([8, 2, 0, 0, 2]);
    expect(await shop.held.heldAs(hold)).toMatchObject({ status: 'decided', left: 0, not_ok: 2 });
    expect(await shop.held.decisionsOn(hold)).toMatchObject([
      { decision: 'scrap', quantity: 2, decided_by: shop.people.Ana, document_record: null, inspection: null, ledger_row: null, taken_back: false },
    ]);
    expect(await shop.report(id, 10, 3)).toMatchObject(refused('MORE_THAN_WANTED'));
    await shop.did(id, 10, 2);
    await finish(id, 10);
    await shop.did(id, 20, 2);
    expect([await desks(), ...(await numbers(id)), await shop.of(id, 'taken_quantity')]).toEqual([10, 10, 0, { TOP: 12, LEG: 48 }]);
  });

  it('EX-06-147 two are repaired', async () => {
    const { id, report, inspection, hold } = await twoRejected();
    expect(await decide(hold, 'again', 2)).toMatchObject(done);
    expect(await at(id, 10)).toEqual([10, 0, 2, 0, 0]);
    const [second] = await shop.inspections.inspections({ hold });
    expect(second).toMatchObject({
      kind: 'made', status: 'open', quantity: 2, plan: shop.idOf('LOOK'), item: 'DESK', warehouse: null, work_order: id, source_record: report.id, source_document_number: report.report_number,
      operation: (await shop.operation(id, 10)).id,
    });
    expect(second.id).not.toBe(inspection);
    expect(await shop.held.decisionsOn(hold)).toMatchObject([{ decision: 'inspect_again', quantity: 2, inspection: second.id }]);
    expect(await shop.report(id, 20, 1)).toMatchObject(refusedToPack);
    expect(await at(id, 10)).toEqual([10, 0, 2, 0, 0]);
    await finish(id, 10);
    await shop.did(id, 20, 2);
    expect([await desks(), await shop.of(id, 'taken_quantity')]).toEqual([10, { TOP: 10, LEG: 40 }]);
  });

  it('EX-06-148 finished goods', async () => {
    await shop.inspectsMade('DESK');
    const { id, number } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    const report = await shop.did(id, 20, 10);
    expect(await shop.report(id, 20, 1)).toMatchObject({ ok: false });
    const now = async () => [await desks(), ...(await numbers(id)), ...(await at(id, 20)).filter((_, i) => i !== 1)];
    expect(await now()).toEqual([0, 0, 10, 10, 10, 0, 0]);
    const { hold } = await finish(id, 20, 1);
    expect(await now()).toEqual([9, 9, 1, 10, 0, 1, 0]);
    const { hold_number } = await shop.held.heldAs(hold);
    expect(await shop.tryFinish(id)).toMatchObject(refused('PIECES_NOT_PASSED_ON', `20 Pack: 1 are held (${hold_number}). A quality manager decides about them first.\n${number} is not finished.`));
    expect(await decide(hold, 'use', 1, { note: 'A scratch at the back' })).toMatchObject(done);
    expect(await now()).toEqual([10, 10, 0, 10, 0, 0, 0]);
    const rows = (await shop.ledger()).filter(({ reason }) => reason === 'made');
    expect(rows.map(({ quantity }) => Number(quantity))).toEqual([9, 1]);
    for (const row of rows) expect(row).toMatchObject({ source_record: report.id, source_line_number: 0, source_document_number: report.report_number, ledger_date: expect.stringContaining(day()) });
    // The decision keeps the row that is its own.
    expect(await shop.held.decisionsOn(hold)).toMatchObject([{ decision: 'use_as_is', note: 'A scratch at the back', ledger_row: rows[1].id }]);
    expect(await shop.tryFinish(id)).toMatchObject(done);
  });

  it('EX-06-171 repaired twice', async () => {
    const { id, hold } = await twoRejected();
    expect(await decide(hold, 'again', 2)).toMatchObject(done);
    const { hold: second } = await finish(id, 10, 1);
    expect(second).not.toBe(hold);
    expect(await decide(second, 'again', 1)).toMatchObject(done);
    await shop.did(id, 20, 1);
    expect(await shop.report(id, 20, 1)).toMatchObject(refusedToPack);
    await finish(id, 10);
    await shop.did(id, 20, 1);
    expect([await desks(), await shop.of(id, 'taken_quantity')]).toEqual([10, { TOP: 10, LEG: 40 }]);
  });

  it('EX-06-173 too many scrapped', async () => {
    const { id, hold } = await twoRejected(0);
    expect(await decide(hold, 'scrap', 2)).toMatchObject(done);
    expect(await at(id, 10)).toEqual([8, 2, 0, 0, 2]);
    expect(await takeBack(hold)).toMatchObject(done);
    // The example counts the two that are held among those that wait.
    expect(await at(id, 10)).toEqual([10, 0, 0, 2, 0]);
    expect(await shop.held.heldAs(hold)).toMatchObject({ status: 'open', left: 2, not_ok: 2 });
    expect(await shop.held.decisionsOn(hold)).toMatchObject([{ decision: 'scrap', taken_back: true }]);
    expect(await takeBack(hold)).toMatchObject(refused('DECISION_STAYS', 'This decision has been taken back already.'));

    const other = await twoRejected(0);
    expect(await decide(other.hold, 'scrap', 2)).toMatchObject(done);
    await shop.did(other.id, 10, 2);
    expect(await takeBack(other.hold)).toMatchObject(refused('MORE_THAN_WANTED', expect.stringContaining(`2 good at 10 Assemble are too many, because ${other.number} still wants 0.`)));
    expect([await at(other.id, 10), await shop.held.heldAs(other.hold)]).toMatchObject([[10, 2, 2, 0, 0], { status: 'decided', left: 0 }]);
  });

  it('EX-06-181 made again, and then found', async () => {
    const { id, hold } = await packed(2);
    /** Of Assemble good and left to do, of Pack good, scrapped and what waits or is held, what is ready there, and DESK. */
    const now = async () => {
      const [[good, , , , left], [ok, scrapped, waits, held]] = [await at(id, 10), await at(id, 20)];
      return [good, left, ok, scrapped, waits + held, await ready(id, 20), await desks()];
    };
    expect(await decide(hold, 'scrap', 2)).toMatchObject(done);
    expect(await now()).toEqual([10, 2, 8, 2, 0, 0, 8]);
    await shop.did(id, 10, 2);
    expect(await now()).toEqual([12, 0, 8, 2, 0, 2, 8]);
    expect(await takeBack(hold)).toMatchObject(done);
    expect(await now()).toEqual([12, 0, 10, 0, 2, 2, 8]);
    expect(await decide(hold, 'good', 2)).toMatchObject(done);
    expect(await now()).toEqual([12, 0, 10, 0, 0, 2, 10]);
    expect(await shop.report(id, 20, 2)).toMatchObject(refused('MORE_THAN_WANTED'));
  });

  it('rule 219: what was good after all does not count as not OK, on the hold and on its inspection; the rest is decided bit by bit', async () => {
    const { id, inspection, hold } = await packed(5);
    expect(await decide(hold, 'good', 2)).toMatchObject(done);
    expect(await decide(hold, 'use', 1, { note: 'It will do' })).toMatchObject(done);
    expect(await decide(hold, 'scrap', 3)).toMatchObject(refused('HOLD_HAS_LESS'));
    expect(await shop.held.heldAs(hold)).toMatchObject({ status: 'open', left: 2, not_ok: 3 });
    // Without a quantity: what is left.
    expect(await decide(hold, 'scrap')).toMatchObject(done);
    expect(await shop.held.heldAs(hold)).toMatchObject({ status: 'decided', left: 0, not_ok: 3 });
    expect(await shop.inspections.one(inspection)).toMatchObject({ rejected_quantity: 5, not_ok_quantity: 3 });
    expect([await at(id, 20), await desks()]).toEqual([[8, 2, 0, 0, 2], 8]);
    expect(await decide(hold, 'good')).toMatchObject(refused('HOLD_CLOSED'));
  });

  it('rule 219: Workshop Quality has one row for an operation of all orders, without second inspections, reversed reports and goods that were received', async () => {
    const { id, hold } = await twoRejected(0);
    expect(await decide(hold, 'good', 1)).toMatchObject(done);
    expect(await decide(hold, 'again', 1)).toMatchObject(done);
    await finish(id, 10, 1);
    // Another order, and one more whose report was a mistake.
    await packed(5);
    await twoRejected(0);
    const wrong = await twoRejected(0);
    expect(await shop.reverse(wrong.report.id)).toMatchObject(done);
    await shop.inspections.finished((await shop.inspections.inspections({ source_record: (await shop.inspections.receipt('PANEL', 30, { supplier: null })).id }))[0].id, 3);
    const { dataset, rows, values, runtimeFilter } = WorkshopQuality;
    const answer = await shop.call('inspector', 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions: rows, measures: values, runtimeFilter } });
    expect(answer).toMatchObject(done);
    const shown = answer.data.rows.map((row: Record<string, any>) => [row.item, row.operation_number, row.operation, row.month, Number(row.inspected), Number(row.not_ok), Number(row.not_ok_share)].join(' | ')).sort();
    const month = new Date().toISOString().slice(0, 7);
    expect(shown).toEqual([`Desk | 10 | Assemble | ${month} | 20 | 3 | 0.15`, `Desk | 20 | Pack | ${month} | 10 | 5 | 0.5`]);
  });

  it('rule 211: nothing is decided or taken back while the order is changed or when it is finished', async () => {
    const { id, number, hold } = await twoRejected();
    expect(await decide(hold, 'scrap', 1)).toMatchObject(done);
    await shop.reopen(id);
    const changed = refused('WORK_ORDER_NOT_RELEASED', expect.stringContaining(number));
    for (const [decision, others] of [['good', {}], ['use', { note: 'Why not' }], ['again', {}], ['scrap', {}]] as const) expect(await decide(hold, decision, 1, others), decision).toMatchObject(changed);
    expect(await takeBack(hold)).toMatchObject(changed);
    expect([await at(id, 10), await shop.held.heldAs(hold)]).toMatchObject([[9, 1, 0, 1, 0], { left: 1 }]);
    await shop.release(id);
    expect(await decide(hold, 'scrap', 1)).toMatchObject(done);
    expect(await shop.tryFinish(id, true)).toMatchObject(done);
    expect(await shop.held.takeBack((await shop.held.decisionsOn(hold))[0].id)).toMatchObject(changed);
    // One that is decided says so, whatever has become of the order.
    expect(await decide(hold, 'good')).toMatchObject(refused('HOLD_CLOSED'));
  });

  it('rule 13: a closed day refuses only what comes into stock', async () => {
    const { id, hold } = await packed(4);
    await shop.closeThrough(day());
    expect(await decide(hold, 'good', 1)).toMatchObject(refused('PERIOD_CLOSED'));
    expect(await decide(hold, 'use', 1, { note: 'It will do' })).toMatchObject(refused('PERIOD_CLOSED'));
    expect(await decide(hold, 'scrap', 1)).toMatchObject(done);
    expect(await decide(hold, 'again', 1)).toMatchObject(done);
    expect(await takeBack(hold)).toMatchObject(done);
    expect([await at(id, 20), await desks()]).toEqual([[10, 0, 1, 3, 0], 6]);
  });

  it('they come into the warehouse that the order has when they are decided, with the batch of their report', async () => {
    await shop.inspectsMade('PAINT');
    const { id, number } = await shop.released('PAINT', 10, { bill: null });
    await shop.did(id, 10, 10);
    const { hold } = await finish(id, 10, 4);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order', id, { product_warehouse: shop.idOf('SHOP') })).toMatchObject(done);
    await shop.release(id);
    expect(await decide(hold, 'good', 3)).toMatchObject(done);
    await shop.batchesOf('PAINT');
    expect(await shop.onHand()).toMatchObject({ [`PAINT ${number} MAIN`]: 6, [`PAINT ${number} SHOP`]: 3 });
    await shop.inspectsMade('PAINT', null);
  });

  it('Inspect Again with another plan, which has to be active', async () => {
    const { id, hold } = await twoRejected();
    const POLISH = (await shop.plan({ name: 'POLISH', checks: [] })).id;
    expect(await decide(hold, 'again', 1, { plan: POLISH })).toMatchObject(done);
    expect((await shop.inspections.inspections({ hold }))[0]).toMatchObject({ plan: POLISH, kind: 'made' });
    await finish(id, 10);
    await shop.good(shop.call('qualityManager', 'PATCH', `/data/erp_inspection_plan/${POLISH}`, { active: false }));
    expect(await decide(hold, 'again', 1, { plan: POLISH })).toMatchObject(refused('INSPECTION_PLAN_INACTIVE'));
    expect(await at(id, 10)).toEqual([10, 0, 0, 1, 0]);
  });

  it('only a Scrap of pieces is taken back, and only by who decides', async () => {
    const { hold } = await twoRejected();
    expect(await decide(hold, 'good', 1)).toMatchObject(done);
    const [good] = await shop.held.decisionsOn(hold);
    expect(await shop.held.takeBack(good.id)).toMatchObject(refused('DECISION_STAYS', 'Only a decision to scrap pieces at an operation is taken back. What was decided otherwise stays.'));
    expect(await decide(hold, 'scrap', 1)).toMatchObject(done);
    const scrap = (await shop.held.decisionsOn(hold))[1];
    expect(await shop.held.takeBack(scrap.id, 'inspector')).toMatchObject({ ok: false });
    // Goods from stock come back with the reversal of their issue.
    const held = await shop.held.hold('LEG', 3);
    expect(held).toMatchObject(done);
    const { data: { movement_number } } = await decide(held.data.id, 'scrap');
    const [ofGoods] = await shop.held.decisionsOn(held.data.id);
    expect(await shop.held.takeBack(ofGoods.id)).toMatchObject(refused('DECISION_STAYS', `This decision was carried out with ${movement_number}. Reverse that instead.`));
  });
});
