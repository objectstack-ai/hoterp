import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openAside, type Aside } from './aside';

/** Rule 215 of docs/stages/06-quality/design.md. */
describe('Block Batch and Unblock Batch', () => {
  let room: Aside;
  beforeAll(async () => {
    room = await openAside();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  const glue = (quantity: number, batch?: string) => ({ item: 'GLUE', quantity, ...(batch ? { batch } : {}) });
  /** On hand from before, which nothing of quality has seen. */
  const has = async (batch: string, quantity: number, { to = 'MAIN', date = day(-2), expires_on = day(30) } = {}) => {
    if (!(await room.rows('erp_batch', { batch_number: batch })).length) await room.batch('GLUE', batch, expires_on);
    await room.receive(to, [glue(quantity, batch)], { reason: 'opening_stock', date });
  };
  const refused = { ok: false, status: 409, code: 'BATCH_BLOCKED' };

  it('EX-06-133 a bad batch', async () => {
    await has('L1', 10);
    await has('L1', 4, { to: 'SHOP' });
    const blocked = await room.block('L1');
    expect(blocked).toMatchObject({ ok: true, data: { on_hand: '10.000 @ MAIN, 4.000 @ SHOP' } });
    const own: Parameters<Aside['move']>[0] = { type: 'issue', reason: 'own_use', from: 'MAIN', lines: [glue(1, 'L1')] };
    const { name } = (await room.rows('sys_user', { id: room.people.Ana }))[0];
    expect(await room.move(own, 'manager')).toMatchObject({
      ...refused, message: `Line 1: batch L1 of GLUE is blocked: It does not dry. Until ${name} unblocks it, it can only be scrapped or returned to the supplier.`,
    });
    expect(await room.move({ ...own, date: day(-1) }, 'manager')).toMatchObject(refused);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [glue(2, 'L1')] });
    await room.moved({ type: 'issue', reason: 'scrap', from: 'MAIN', lines: [glue(3, 'L1')] });
    const free = async () => (await room.press('erp_item', 'erp_stock_by_warehouse', room.idOf('GLUE'), 'sales')).data.stock.map((row: Record<string, unknown>) => [row.warehouse, row.on_hand, row.usable]);
    expect(await free()).toEqual([['MAIN', 5, 0], ['SHOP', 6, 0]]);
    // GLUE is inspected when it comes, also of a blocked batch.
    await room.receive('MAIN', [glue(5, 'L1')], { reason: 'purchase' });
    expect(await room.unblock('L1')).toMatchObject({ ok: true });
    expect(await room.at('GLUE', 'MAIN', 'L1')).toMatchObject({ on_hand: 10, waiting: 5, held: 0, usable: 5 });
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 10, 'GLUE L1 SHOP': 6 });
    expect((await room.at('GLUE', 'SHOP', 'L1')).usable).toBe(6);
    expect((await free())[1]).toEqual(['SHOP', 6, 6]);
  });

  it('EX-06-134 the other batch', async () => {
    await has('L1', 10, { expires_on: day(5) });
    await has('L2', 5);
    await room.block('L1');
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [glue(7)] });
    expect(await room.press('erp_stock_movement', 'erp_fill_in_batches', id, 'clerk')).toMatchObject({ ok: true, data: { outcome: 'partly', left: 1 } });
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ batch, quantity }) => [room.codeOf(batch), Number(quantity)])).toEqual([['L2', 5], [null, 2]]);
  });

  it('EX-06-164 what is held and what waits of a blocked batch stays so', async () => {
    await has('L1', 10);
    await room.block('L1');
    await room.held({ ...glue(4, 'L1') });
    await room.waits({ ...glue(3, 'L1') });
    // The second Hold Goods with 4, as the routine sees it.
    expect(await room.postRows({ ...glue(0, 'L1'), held: 4 })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(await room.move({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [glue(1, 'L1')] })).toMatchObject(refused);
    await room.unblock('L1');
    expect(await room.at('GLUE', 'MAIN', 'L1')).toMatchObject({ on_hand: 10, held: 4, waiting: 3, usable: 3 });
  });

  it('Fill in Batches takes no more of a batch than is usable here', async () => {
    await has('L1', 10, { expires_on: day(5) });
    await has('L2', 5);
    await room.held({ ...glue(4, 'L1') });
    await room.waits({ ...glue(3, 'L1') });
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [glue(7)] });
    await room.press('erp_stock_movement', 'erp_fill_in_batches', id, 'clerk');
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement: id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ batch, quantity }) => [room.codeOf(batch), Number(quantity)])).toEqual([['L1', 3], ['L2', 4]]);
  });

  it('a reason is needed, a batch is blocked once, and unblocked only while it is blocked', async () => {
    await has('L1', 1);
    expect(await room.block('L1', '  ')).toMatchObject({ ok: false, status: 400 });
    expect(await room.block('L1', 'x'.repeat(1001))).toMatchObject({ ok: false, status: 400 });
    expect(await room.unblock('L1')).toMatchObject({ ok: false, code: 'BATCH_NOT_BLOCKED', message: 'Batch L1 of GLUE is not blocked.' });
    await room.block('L1');
    const [{ blocked_since, blocked_because, blocked_by }] = await room.rows('erp_batch', { id: room.idOf('L1') });
    expect([blocked_because, blocked_by]).toEqual(['It does not dry', room.people.Ana]);
    expect(Math.abs(Date.parse(blocked_since) - Date.now())).toBeLessThan(60_000);
    expect(await room.block('L1', 'Again')).toMatchObject({ ok: false, code: 'BATCH_ALREADY_BLOCKED', message: 'Batch L1 of GLUE is blocked already: It does not dry.' });
    await room.unblock('L1');
    expect((await room.rows('erp_batch', { id: room.idOf('L1') }))[0]).toMatchObject({ blocked_since: null, blocked_because: null, blocked_by: null });
    expect(await room.block('L1')).toMatchObject({ ok: true });
  });

  it('a batch of which nothing is on hand is blocked too, and what comes in later with it', async () => {
    await room.batch('GLUE', 'L9');
    expect(await room.block('L9')).toMatchObject({ ok: true, data: { outcome: 'nothing_on_hand' } });
    await room.receive('SHOP', [glue(2, 'L9')], { reason: 'found' });
    expect(await room.move({ type: 'issue', from: 'SHOP', lines: [glue(1, 'L9')] })).toMatchObject(refused);
  });

  it('the answer names only the warehouses that still have some of it', async () => {
    await has('L1', 10);
    await has('L1', 4, { to: 'SHOP' });
    await room.issue('MAIN', [glue(10, 'L1')]);
    expect(await room.block('L1')).toMatchObject({ ok: true, data: { on_hand: '4.000 @ SHOP' } });
    await has('L2', 3);
    await room.issue('MAIN', [glue(3, 'L2')]);
    expect(await room.block('L2')).toMatchObject({ ok: true, data: { outcome: 'nothing_on_hand' } });
  });

  it('who blocked it has left the company', async () => {
    await has('L1', 3);
    await room.block('L1');
    await room.asSystem('erp_batch', { id: room.idOf('L1'), blocked_by: null });
    expect((await room.move({ type: 'issue', from: 'MAIN', lines: [glue(1, 'L1')] })).message).toContain('Until a quality manager unblocks it');
  });

  it('counting and reversing it stay possible', async () => {
    await has('L1', 10);
    const out = await room.issue('MAIN', [glue(2, 'L1')]);
    await room.block('L1');
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', out.id, 'manager')).toMatchObject({ ok: true });
    const count = await room.startCount();
    await room.add(count.id, 'GLUE', 9, 'L1');
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 9 });
  });

  it('it is refused in the late check too: blocked after the lines were read', async () => {
    await has('L1', 10);
    await room.block('L1');
    for (const reason of ['sale', 'own_use', 'used_in_making', 'sample']) expect(await room.postRows({ ...glue(-1, 'L1'), reason })).toMatchObject(refused);
    for (const reason of ['scrap', 'returned_to_supplier']) expect(await room.postRows({ ...glue(-1, 'L1'), reason })).toMatchObject({ ok: true });
  });

  describe('with orders', () => {
    beforeEach(() => room.trusted('GLUE'));

    it('a delivery of it is refused, and a return to the supplier is posted', async () => {
      await room.batch('GLUE', 'L1', day(30));
      const bought = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'GLUE', quantity: 10 }] });
      const came = await room.received({ with: 'QUICKBOARDS', lines: [{ for: bought.lines[0], quantity: 10, batch: 'L1' }] });
      const { line } = await room.sold(4, { lines: [{ item: 'GLUE', quantity: 4 }] });
      await room.block('L1');
      expect(await room.tried('sales', { with: 'NORTH', lines: [{ for: line, quantity: 1, batch: 'L1' }] })).toMatchObject(refused);
      await room.cameBack('purchase', came, room.some(came, 3));
      expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 7 });
    });

    // Rule 215 names Where Did It Go for what has left already, so whoever blocks may press it. Their positions see no price and no cost, and the action reads with the system's rights.
    it('the quality manager who blocks it finds out who got it and whom it came from, without a price', async () => {
      await room.batch('GLUE', 'L1', day(30));
      const bought = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'GLUE', quantity: 10, price: 37.13 }] });
      const came = await room.received({ with: 'QUICKBOARDS', lines: [{ for: bought.lines[0], quantity: 10, batch: 'L1' }] });
      await room.receive('MAIN', [{ ...glue(2, 'L1'), unit_cost: 53.79 }], { reason: 'opening_stock' });
      const { line } = await room.sold(4, { lines: [{ item: 'GLUE', quantity: 4, price: 91.37 }] });
      const went = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 4, batch: 'L1' }] });
      await room.block('L1');
      const ask = async (action: string, by: 'qualityManager' | 'production') => {
        const { ok, message, data } = await room.press('erp_batch', action, room.idOf('L1'), by);
        expect(ok, message).toBe(true);
        return data;
      };
      const [where, what] = [await ask('erp_where_did_it_go', 'qualityManager'), await ask('erp_what_is_in_it', 'qualityManager')];
      expect(where.sold).toEqual([{ date: day(), party: 'North', item: 'GLUE', batch: 'L1', quantity: '4', document: went.number }]);
      expect(what.received.purchase).toEqual([{ date: day(), party: 'Quick Boards', item: 'GLUE', batch: 'L1', quantity: '10', document: came.number }]);
      expect(Object.keys(what.received.opening_stock[0]).sort()).toEqual(['batch', 'date', 'document', 'item', 'party', 'quantity']);
      expect(JSON.stringify([where, what])).not.toMatch(/price|cost|37[.,]13|53[.,]79|91[.,]37/i);
      expect([where, what]).toEqual([await ask('erp_where_did_it_go', 'production'), await ask('erp_what_is_in_it', 'production')]);
      // Whoever only inspects does not have it.
      expect(await room.press('erp_batch', 'erp_where_did_it_go', room.idOf('L1'), 'inspector')).toMatchObject({ ok: false, status: 403 });
    });

    // Rules 45 and 218: nothing of it is reserved, also not when it was bought for the order.
    it('nothing of it is reserved for the order it was bought for', async () => {
      await room.batch('GLUE', 'L1', day(30));
      const { line } = await room.sold(4, { lines: [{ item: 'GLUE', quantity: 4 }] });
      const bought = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'GLUE', quantity: 4, sales_order_line: line }] });
      await room.block('L1');
      const came = await room.received({ with: 'QUICKBOARDS', lines: [{ for: bought.lines[0], quantity: 4, batch: 'L1' }] });
      expect((await room.line('sales', line)).reserved).toBe(0);
      // Its reversal finds nothing to give back.
      await room.reversed('purchase', came);
      expect((await room.line('sales', line)).reserved).toBe(0);
    });

    it('what did not go back to the supplier after all is reserved again, but not when it is blocked by then', async () => {
      for (const [batch, reserved] of [['L1', 4], ['L2', 0]] as const) {
        await room.batch('GLUE', batch, day(30));
        const { line } = await room.sold(4, { lines: [{ item: 'GLUE', quantity: 4 }] });
        const bought = await room.confirmed('purchase', { with: 'QUICKBOARDS', lines: [{ item: 'GLUE', quantity: 4, sales_order_line: line }] });
        const came = await room.received({ with: 'QUICKBOARDS', lines: [{ for: bought.lines[0], quantity: 4, batch }] });
        const back = await room.cameBack('purchase', came);
        expect((await room.line('sales', line)).reserved).toBe(0);
        if (!reserved) await room.block(batch);
        await room.reversed('purchase', back);
        expect((await room.line('sales', line)).reserved).toBe(reserved);
      }
    });

    it('what was reserved stays so, and the item is reserved beyond stock', async () => {
      await has('L1', 10);
      const { line } = await room.sold(6, { lines: [{ item: 'GLUE', quantity: 6 }] });
      expect((await room.line('sales', line)).reserved).toBe(6);
      await room.block('L1');
      expect((await room.line('sales', line)).reserved).toBe(6);
      await has('L2', 2);
      expect(await room.move({ type: 'issue', from: 'MAIN', lines: [glue(1, 'L2')] })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
    });
  });
});
