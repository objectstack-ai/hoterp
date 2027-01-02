import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** A refusal of a hook has the code of its status, one of a button its own. */
const SAVED = 'RESOURCE_CONFLICT';
const refused = (code: string, ...said: string[]) => ({ ok: false, code, ...(said.length ? { message: expect.stringMatching(new RegExp(said.join('[^]*'))) } : {}) });

/** The shelves of a warehouse and what moves between them. The numbers are those of docs/stages/07/examples.md, part 7E. */
describe('Shelves in a warehouse', () => {
  let room: Shelfroom;
  beforeAll(async () => {
    room = await openShelfroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());
  afterEach(() => room.allAddsUp());

  /** EX-07-141: 20 DESK received without a shelf, 12 of them put on A1 and 8 on B1. */
  const putAway = async () => {
    await room.put('DESK', { '–': 20 });
    return room.carried(['DESK', 12, null, 'A1'], ['DESK', 8, null, 'B1']);
  };
  /** An issue from MAIN: `['DESK', 5, null]`. */
  const issueOf = (...lines: Parameters<Shelfroom['linesOn']>) => room.draft({ type: 'issue', from: 'MAIN', lines: room.linesOn(...lines) });
  /** The walking order: the shelves as a list sorted by their place has them. */
  const walk = async () => (await room.rows('erp_shelf')).sort((a, b) => (a.place < b.place ? -1 : 1)).map(({ code }) => code);

  it('EX-07-141 received and put away', async () => {
    await room.put('DESK', { '–': 20 });
    expect(await room.on('DESK')).toEqual({ '–': 20 });
    expect(await room.stockIn('DESK')).toMatchObject({ on_hand: 20, free: 20 });
    await room.carried(['DESK', 12, null, 'A1'], ['DESK', 8, null, 'B1']);
    expect(await room.on('DESK')).toEqual({ A1: 12, B1: 8 });
    expect(await room.stockIn('DESK')).toMatchObject({ on_hand: 20, free: 20 });
    expect(new Set((await room.ledger()).filter(({ shelf }) => shelf).map(({ reason }) => reason))).toEqual(new Set(['moved_within']));
  });

  it('EX-07-142 an order from two shelves', async () => {
    await putAway();
    const order = await room.sold(15);
    expect((await room.line('sales', order.line)).reserved).toBe(15);
    const answer = room.well(await room.press('erp_sales_order', 'erp_deliver', order.id, 'clerk'));
    const [{ id }] = await room.rows('erp_delivery');
    expect(answer).toBeTruthy();
    expect(await room.shelfLines(id, 'delivery')).toEqual([['DESK', 15, null, '–']]);
    room.well(await room.fillIn(id, 'delivery'));
    expect(await room.shelfLines(id, 'delivery')).toEqual([['DESK', 12, null, 'A1'], ['DESK', 3, null, 'B1']]);
    room.well(await room.postGoods('sales', { id }));
    expect(await room.on('DESK')).toEqual({ B1: 5 });
    expect((await room.line('sales', order.line)).reserved).toBe(0);
  });

  it('EX-07-143 not on that shelf', async () => {
    await putAway();
    expect(await room.post((await issueOf(['DESK', 13, 'A1'])).id)).toMatchObject(refused('NOT_ENOUGH_STOCK', 'MAIN A1', '13 asked, 12 on hand', 'B1 \\(8\\)'));
    expect(await room.on('DESK')).toEqual({ A1: 12, B1: 8 });
  });

  it('EX-07-144 no shelf named', async () => {
    await room.put('DESK', { '–': 2, A1: 10 });
    const { id } = await issueOf(['DESK', 5]);
    expect(await room.post(id)).toMatchObject(refused('NOT_ENOUGH_STOCK', 'not on a shelf in MAIN: 5 asked, 2 on hand', 'A1 \\(10\\)'));
    room.well(await room.fillIn(id));
    expect(await room.shelfLines(id)).toEqual([['DESK', 2, null, '–'], ['DESK', 3, null, 'A1']]);
    room.well(await room.post(id));
    expect(await room.on('DESK')).toEqual({ A1: 7 });
  });

  describe('GLUE of two batches', () => {
    beforeEach(async () => {
      await room.batch('GLUE', 'G1', day(50));
      await room.batch('GLUE', 'G2', day(20));
      await room.put('GLUE', { A2: 3 }, { batch: 'G1' });
      await room.put('GLUE', { B1: 2, '–': 1 }, { batch: 'G2' });
    });

    it('EX-07-145 expiry before the way', async () => {
      const { id } = await issueOf(['GLUE', 5]);
      room.well(await room.fillIn(id));
      expect(await room.shelfLines(id)).toEqual([['GLUE', 1, 'G2', '–'], ['GLUE', 2, 'G2', 'B1'], ['GLUE', 2, 'G1', 'A2']]);
    });

    it('EX-07-146 a batch is named, or a shelf', async () => {
      const batch = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', batch: 'G2', quantity: 2 }] });
      const shelf = await issueOf(['GLUE', 2, 'A2']);
      for (const { id } of [batch, shelf]) room.well(await room.fillIn(id));
      expect(await room.shelfLines(batch.id)).toEqual([['GLUE', 1, 'G2', '–'], ['GLUE', 1, 'G2', 'B1']]);
      expect(await room.shelfLines(shelf.id)).toEqual([['GLUE', 2, 'G1', 'A2']]);
    });

    it('a line leaves to a later one what it wants of its batch, and still chooses its shelves first (rule 385)', async () => {
      const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 4 }, { item: 'GLUE', batch: 'G2', quantity: 1 }] });
      room.well(await room.fillIn(id));
      // Two of the three of G2 are for line 1: the one that is not on a shelf, and one of B1. What it was split into comes after line 2.
      expect(await room.shelfLines(id)).toEqual([['GLUE', 1, 'G2', '–'], ['GLUE', 1, 'G2', 'B1'], ['GLUE', 1, 'G2', 'B1'], ['GLUE', 2, 'G1', 'A2']]);
    });
  });

  it('EX-07-147 moving what is reserved', async () => {
    await room.put('DESK', { A1: 10 });
    const order = await room.sold(10);
    await room.carried(['DESK', 10, 'A1', 'A2']);
    expect((await room.line('sales', order.line)).reserved).toBe(10);
    expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: room.linesOn(['DESK', 1, 'A2']) })).toMatchObject({ ok: false, message: expect.stringContaining(order.number) });
    expect(await room.on('DESK')).toEqual({ A2: 10 });
  });

  it('EX-07-148 a shelf with stock', async () => {
    await room.put('DESK', { A1: 5 });
    expect(await room.tryShelf('A11', 'A1')).toMatchObject(refused(SAVED, 'Goods have been on A1'));
    expect(await room.editShelf('A1', { active: false })).toMatchObject(refused(SAVED, 'DESK: 5 on hand'));
    expect(await room.editShelf('A', { active: false })).toMatchObject(refused(SAVED, 'stands in it and is active'));
    room.well(await room.editShelf('A2', { active: false }));
  });

  it('EX-07-149 a wrong place', async () => {
    await room.put('DESK', { A1: 5 });
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [] });
    expect(await room.addLine(id, { item: 'DESK', quantity: 1, shelf: room.shelfOf('A') })).toMatchObject(refused(SAVED, 'other shelves stand in A'));
    const shop = await room.draft({ type: 'issue', from: 'SHOP', lines: [] });
    expect(await room.addLine(shop.id, { item: 'DESK', quantity: 1, shelf: room.shelfOf('A1') })).toMatchObject(refused(SAVED, 'not in the warehouse'));
    for (const [from, to] of [['A1', 'A1'], [null, null]] as const)
      expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: room.linesOn(['DESK', 1, from, to]) })).toMatchObject(refused('SAME_WAREHOUSE'));
    room.well(await room.editShelf('B', { stands_in: room.shelfOf('A') }));
    expect(await room.editShelf('A', { stands_in: room.shelfOf('B') })).toMatchObject(refused(SAVED, 'cannot stand in itself'));
    expect(await room.on('DESK')).toEqual({ A1: 5 });
  });

  it('EX-07-150 a shelf is moved', async () => {
    await room.put('DESK', { A2: 5 });
    const before = (await room.ledger()).length;
    room.well(await room.editShelf('A2', { stands_in: room.shelfOf('B'), code: 'B2' }));
    expect(await walk()).toEqual(['A', 'A1', 'B', 'B1', 'B2']);
    room.well(await room.editShelf('B1', { walk_number: 2 }));
    room.well(await room.editShelf('A2', { walk_number: 1 }));
    expect(await walk()).toEqual(['A', 'A1', 'B', 'B2', 'B1']);
    expect(await room.onHand()).toEqual({ 'DESK MAIN B2': 5 });
    expect((await room.ledger()).length).toBe(before);
  });

  it('EX-07-154 yesterday\'s paper', async () => {
    await room.put('DESK', { '–': 10 }, { date: day(-5) });
    await room.carried(['DESK', 10, null, 'A1']);
    room.well(await room.move({ type: 'issue', from: 'MAIN', date: day(-2), lines: room.linesOn(['DESK', 3, 'A1']) }));
    expect(await room.on('DESK')).toEqual({ A1: 7 });
    expect(await room.move({ type: 'issue', from: 'MAIN', date: day(-6), lines: room.linesOn(['DESK', 1, 'A1']) })).toMatchObject(refused('NOT_ENOUGH_STOCK_THEN'));
  });

  it('EX-07-157 reversed after it was put away', async () => {
    const receipt = await room.put('DESK', { '–': 10 });
    const transfer = await room.carried(['DESK', 10, null, 'A1']);
    expect(await room.reverse(receipt.id)).toMatchObject(refused('NOT_ENOUGH_STOCK', 'A1'));
    room.well(await room.reverse(transfer.id));
    expect(await room.on('DESK')).toEqual({ '–': 10 });
    room.well(await room.reverse(receipt.id));
    expect(await room.onHand()).toEqual({});
  });

  it('EX-07-158 the usual shelf', async () => {
    await room.usually('DESK', 'A1');
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10 }] });
    room.well(await room.press('erp_purchase_order', 'erp_receive', order.id, 'clerk'));
    const [draft] = await room.rows('erp_purchase_receipt');
    expect(await room.shelfLines(draft.id, 'return to a supplier')).toEqual([['DESK', 10, null, 'A1']]);
    // The lines of a reversal say where the goods were too (rule 391).
    room.well(await room.press('erp_purchase_receipt', 'erp_post_receipt', draft.id, 'clerk'));
    const reversal = room.well(await room.press('erp_purchase_receipt', 'erp_reverse_receipt', draft.id, 'manager'));
    expect(await room.shelfLines(reversal.id, 'return to a supplier')).toEqual([['DESK', 10, null, 'A1']]);
    const second = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 10 }] });
    expect(await room.shelfLines(second.id)).toEqual([['DESK', 10, null, 'A1']]);
    room.well(await room.editLine(second.lines[0], { shelf: null }));
    room.well(await room.editLine(second.lines[0], { quantity: 9 }));
    expect(await room.shelfLines(second.id)).toEqual([['DESK', 9, null, '–']]);
    const third = await room.draft({ type: 'receipt', to: 'SHOP', lines: [{ item: 'DESK', quantity: 10 }] });
    expect(await room.shelfLines(third.id)).toEqual([['DESK', 10, null, '–']]);
  });

  it('EX-07-162 to another warehouse', async () => {
    await room.put('DESK', { A1: 5 });
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: room.linesOn(['DESK', 2, 'A1']) });
    expect(await room.onHand()).toEqual({ 'DESK MAIN A1': 3, 'DESK SHOP': 2 });
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: room.linesOn(['DESK', 2, null, 'A2']) });
    expect(await room.onHand()).toEqual({ 'DESK MAIN A1': 3, 'DESK MAIN A2': 2 });
  });

  it('Fill In takes nothing from the shelf that a line of a transfer within the warehouse puts goods on (rule 385)', async () => {
    await room.put('DESK', { A1: 5, A2: 4 });
    const { id } = await room.draft({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: room.linesOn(['DESK', 6, undefined, 'A1']) });
    expect(room.well(await room.fillIn(id))).toMatchObject({ outcome: 'partly' });
    expect(await room.shelfLines(id)).toEqual([['DESK', 4, null, 'A2'], ['DESK', 2, null, '–']]);
  });

  it('EX-07-165 no shelves at all', async () => {
    await room.receive('SHOP', [{ item: 'DESK', quantity: 10 }]);
    await room.issue('SHOP', [{ item: 'DESK', quantity: 4 }]);
    const rows = await room.rows('erp_stock_balance', { warehouse: room.idOf('SHOP') });
    expect(rows.map(({ on_hand, batch_key, shelf }) => [Number(on_hand), batch_key, shelf])).toEqual([[6, '-', null]]);
    const lines = await room.rows('erp_stock_movement_line');
    expect(lines.map(({ shelf, to_shelf, shelf_place }) => [shelf, to_shelf, shelf_place])).toEqual([[null, null, '000000'], [null, null, '000000']]);
    // So its papers have no column *shelf*, and its button is *Fill in Batches*.
    const papers = await room.rows('erp_stock_movement');
    expect(papers.map(({ on_shelves, slip_with_shelves }) => [on_shelves, slip_with_shelves])).toEqual([[false, false], [false, false]]);
  });

  it('EX-07-167 who may', async () => {
    await room.put('DESK', { A1: 4, '–': 4 });
    const within = (by: 'clerk' | 'employee') => room.call(by, 'POST', '/data/erp_stock_movement', { movement_type: 'transfer', from_warehouse: room.idOf('MAIN'), to_warehouse: room.idOf('MAIN') });
    room.well(await room.move({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: room.linesOn(['DESK', 4, null, 'A1']) }, 'clerk'));
    expect(await room.tryShelf('C', undefined, 'clerk')).toMatchObject({ ok: false, status: 403 });
    await room.usually('DESK', 'A1', 'clerk');
    const held = room.well(await room.hold('DESK', 1, { by: 'clerk' })).id;
    room.well(await room.moveOn('erp_hold', held, 'A2', 'clerk'));
    expect((await room.call('employee', 'GET', '/data/erp_shelf')).data.records).toHaveLength(5);
    expect(await within('employee')).toMatchObject({ ok: false, status: 403 });
    room.well(await room.tryShelf('C', undefined, 'masterData'));
  });

  it('EX-07-170 a used shelf is divided', async () => {
    await room.put('DESK', { A1: 5 });
    const issue = await room.moved({ type: 'issue', from: 'MAIN', lines: room.linesOn(['DESK', 5, 'A1']) });
    expect(await room.tryShelf('A11', 'A1')).toMatchObject(refused(SAVED, 'Goods have been on A1'));
    room.well(await room.editShelf('A1', { active: false }));
    room.well(await room.reverse(issue.id));
    expect(await room.on('DESK')).toEqual({ A1: 5 });
    room.well(await room.post((await issueOf(['DESK', 5, 'A1'])).id));
    expect(await room.on('DESK')).toEqual({});
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    expect(await room.addLine(receipt.id, { item: 'DESK', quantity: 1, shelf: room.shelfOf('A1') })).toMatchObject(refused(SAVED, 'is inactive'));
  });

  it('EX-07-173 Put Away', async () => {
    await room.put('DESK', { '–': 10 });
    await room.put('BOARD', { '–': 6 });
    room.well(await room.hold('DESK', 4));
    await room.usually('DESK', 'A1');
    const ticked = [(await room.rowOn('DESK', '–')).id, (await room.rowOn('BOARD', '–')).id];
    const { made } = room.well(await room.pressTicked('erp_stock_balance', 'erp_put_away', ticked, 'clerk'));
    const [draft, ...others] = (await room.rows('erp_stock_movement')).filter(({ status }) => status === 'draft');
    expect(others).toEqual([]);
    expect(made).toEqual([{ id: draft.id, transfer: draft.movement_number, warehouse: 'MAIN', lines: 2, without: 1 }]); // the number opens the draft by its id
    expect([draft.movement_type, draft.from_warehouse, draft.to_warehouse]).toEqual(['transfer', room.idOf('MAIN'), room.idOf('MAIN')]);
    const lines = await room.rows('erp_stock_movement_line', { stock_movement: draft.id });
    const read = lines.map(({ item, quantity, shelf, to_shelf }) => [room.codeOf(item), Number(quantity), room.codeOfShelf(shelf), room.codeOfShelf(to_shelf)]).sort();
    expect(read).toEqual([['BOARD', 6, '–', '–'], ['DESK', 6, '–', 'A1']]);
    expect(await room.post(draft.id)).toMatchObject(refused('SAME_WAREHOUSE'));
    room.well(await room.editLine(lines.find(({ to_shelf }) => !to_shelf)!.id, { to_shelf: room.shelfOf('B1') }));
    room.well(await room.post(draft.id));
    expect([await room.on('DESK'), await room.on('BOARD')]).toEqual([{ '–': 4, A1: 6 }, { B1: 6 }]);
  });

  it('EX-07-174 more than there is', async () => {
    await room.put('DESK', { A1: 3, B1: 2 });
    room.well(await room.holdOn('DESK', 'B1', 1));
    const { id } = await issueOf(['DESK', 6]);
    room.well(await room.fillIn(id));
    expect(await room.shelfLines(id)).toEqual([['DESK', 3, null, 'A1'], ['DESK', 1, null, 'B1'], ['DESK', 2, null, '–']]);
    expect(await room.post(id)).toMatchObject(refused('NOT_ENOUGH_STOCK'));
  });

  it('EX-07-175 the warehouse of a draft changes', async () => {
    await room.put('DESK', { A1: 3 });
    await room.receive('SHOP', [{ item: 'DESK', quantity: 5 }]);
    const { id } = await issueOf(['DESK', 3, 'A1']);
    room.well(await room.call('clerk', 'PATCH', `/data/erp_stock_movement/${id}`, { from_warehouse: room.idOf('SHOP') }));
    expect(await room.shelfLines(id)).toEqual([['DESK', 3, null, '–']]);
    room.well(await room.post(id));
    expect(await room.onHand()).toEqual({ 'DESK MAIN A1': 3, 'DESK SHOP': 2 });
  });

  it('EX-07-179 two lines without a shelf', async () => {
    await room.put('DESK', { '–': 6, A1: 10 });
    const { id } = await issueOf(['DESK', 4], ['DESK', 4]);
    room.well(await room.fillIn(id));
    expect(await room.shelfLines(id)).toEqual([['DESK', 4, null, '–'], ['DESK', 2, null, '–'], ['DESK', 2, null, 'A1']]);
  });

  it('a hundred boxes on a shelf are filled in by the unit of the line', async () => {
    await room.put('SCREW', { A1: 300, B1: 500 });
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'SCREW', quantity: 2, unit: UNITS.box }] });
    room.well(await room.fillIn(id));
    room.well(await room.post(id));
    expect(await room.on('SCREW')).toEqual({ B1: 400 });
  });
});
