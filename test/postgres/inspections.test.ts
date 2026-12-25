import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { workshop } from '../making/workshop';
import { runInspecting } from '../quality/acts';

/** Rules 201 to 209 of docs/stages/06-quality/design.md, with several people at once. */
describe('Inspections with several people at once', () => {
  let room: Awaited<ReturnType<typeof runInspecting>>;
  let inspectors: User[];
  let clerks: User[];
  beforeAll(async () => {
    room = await runInspecting();
    [inspectors, clerks] = await Promise.all([room.app.users(20, 'erp_inspector'), room.app.users(40, 'erp_stock_clerk')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
    await room.waitsAddUp();
  });

  /** Goods of their own for each round, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (plan: 'LOOK' | 'PLAN_PANEL' = 'LOOK', batch_tracked = false) => {
    const code = `LOOKED-AT-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, batch_tracked })).id);
    expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf(code)}`, { inspect_when_received: room.idOf(plan) })).toMatchObject({ ok: true });
    return code;
  };
  const received = async (quantity: number, plan?: 'LOOK' | 'PLAN_PANEL') => {
    const item = await newItem(plan);
    const { id: receipt } = await room.receipt(item, quantity);
    const [{ id }] = await room.inspections({ source_record: receipt });
    return { item, receipt, id };
  };
  const stock = async (item: string, batch?: string) => {
    const { on_hand, waiting, held, usable } = await room.at(item, 'MAIN', batch);
    return { on_hand, waiting, held, usable };
  };
  const issues = (item: string) => Promise.all(clerks.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item, quantity: 3 }] }, by)));
  const says = (answers: { message?: string }[]) => answers.map(({ message }) => message).filter(Boolean).join('\n');

  it('forty people take 3 each of what waits and get nothing, and of what is good after the inspection they get 10 (EX-06-108)', async () => {
    for (let round = 0; round < 3; round++) {
      const { item, id } = await received(50);
      const early = await issues(item);
      expect(outcomes(await allAtOnce(clerks, (by, i) => room.post(early[i].id, by)))).toEqual({ NOT_ENOUGH_STOCK: 40 });
      expect(await stock(item)).toEqual({ on_hand: 50, waiting: 50, held: 0, usable: 0 });
      await room.finished(id, 20);
      expect(outcomes(await allAtOnce(clerks, (by, i) => room.post(early[i].id, by)))).toEqual({ ok: 10, NOT_ENOUGH_STOCK: 30 });
      expect(await stock(item)).toEqual({ on_hand: 20, waiting: 0, held: 20, usable: 0 });
    }
  }, 240_000);

  it('they take them while the inspection is finished with 15 rejected (EX-06-109)', async () => {
    for (let round = 0; round < 4; round++) {
      const { item, id } = await received(50);
      expect(await room.start(id)).toMatchObject({ ok: true });
      const drafts = await issues(item);
      const [finished, ...answers] = await Promise.all([room.finish(id, { rejected: 15, reason: 'material' }), ...clerks.map((by, i) => room.post(drafts[i].id, by))]);
      expect(finished.ok, finished.message).toBe(true);
      const { ok: n = 0, NOT_ENOUGH_STOCK: refused = 0 } = outcomes(answers);
      expect(n + refused, says(answers)).toBe(40);
      expect(n).toBeLessThanOrEqual(11);
      expect(await stock(item)).toEqual({ on_hand: 50 - 3 * n, waiting: 0, held: 15, usable: 35 - 3 * n });
    }
  }, 240_000);

  it('twenty people press Finish, each with another number rejected: one succeeds (EX-06-116)', async () => {
    for (let round = 0; round < 3; round++) {
      const { item, id } = await received(50, 'PLAN_PANEL');
      expect(await room.start(id)).toMatchObject({ ok: true });
      await room.fillAll(id);
      const answers = await allAtOnce(inspectors, (by, i) => room.finish(id, { rejected: i + 1, reason: 'material' }, by));
      expect(outcomes(answers), says(answers)).toEqual({ ok: 1, INSPECTION_CLOSED: 19 });
      const rejected = answers.findIndex(({ ok }) => ok) + 1;
      expect(await room.one(id)).toMatchObject({ status: 'done', accepted_quantity: expect.anything() });
      expect(await stock(item)).toEqual({ on_hand: 50, waiting: 0, held: rejected, usable: 50 - rejected });
      expect((await room.rows('erp_hold', { inspection: id })).map(({ quantity }) => Number(quantity))).toEqual([rejected]);
    }
  }, 120_000);

  it('two people accept lists that overlap, one from the top and one from the bottom: each inspection is done once', async () => {
    for (let round = 0; round < 4; round++) {
      const goods = await Promise.all(Array.from({ length: 5 }, () => newItem()));
      const all: string[] = [];
      for (let i = 0; i < 15; i++) {
        const { id } = await room.receipt(goods[i % 5], 10);
        all.push((await room.inspections({ source_record: id }))[0].id);
      }
      const answers = await Promise.all([room.accept(all.slice(0, 10), inspectors[0]), room.accept(all.slice(5).reverse(), inspectors[1])]);
      expect(outcomes(answers), says(answers)).toEqual({ ok: 2 });
      const inspections = await Promise.all(all.map((id) => room.one(id)));
      expect(inspections.every(({ status }) => status === 'done')).toBe(true);
      // Both say how many they did, and together that is every inspection once.
      expect(answers.reduce((sum, { data }) => sum + data.accepted, 0)).toBe(15);
      // And each names what it left alone: 20 were ticked, so 5 of those that both had.
      const left = answers.flatMap(({ data }) => (data.left_alone ? (data.left_alone as string).split(', ') : []));
      expect(left.sort()).toEqual(inspections.slice(5, 10).map(({ inspection_number }) => inspection_number).sort());
      for (const item of goods) expect(await stock(item)).toEqual({ on_hand: 30, waiting: 0, held: 0, usable: 30 });
    }
  }, 240_000);

  it('an inspection is split, finished and given another plan at the same moment: what waits stays the sum of the inspections', async () => {
    for (let round = 0; round < 6; round++) {
      const { item, receipt, id } = await received(100);
      const answers = await Promise.all([
        ...inspectors.slice(0, 8).map((by) => room.split(id, 10, by)), room.accept([id], inspectors[8]), room.choose(id, 'PLAN_PANEL'), room.start(id, inspectors[9]),
      ]);
      const { ok = 0, INSPECTION_CLOSED: _, NOTHING_ACCEPTED: __, INSPECTION_STARTED: ___, ...others } = outcomes(answers);
      expect(others, says(answers)).toEqual({});
      const inspections = await room.inspections({ source_record: receipt });
      const split = answers.slice(0, 8).filter((answer) => answer.ok).length;
      expect(inspections).toHaveLength(1 + split);
      expect(inspections.reduce((sum, { quantity }) => sum + quantity, 0)).toBe(100);
      expect(ok).toBeGreaterThanOrEqual(1);
      expect((await stock(item)).on_hand).toBe(100);
      await room.waitsAddUp();
    }
  }, 240_000);

  it('goods bought for one order are finished while another order is confirmed: the first gets them, and nobody more than there is', async () => {
    for (let round = 0; round < 8; round++) {
      // What is reserved of goods in batches is held by a row of its own, and not by the balance that Finish writes anyway.
      const batch = round % 2 ? `BOUGHT-${round}` : undefined;
      const item = await newItem('LOOK', Boolean(batch));
      if (batch) await room.batch(item, batch);
      const north = await room.sold(10, { reserve_stock: 'by_hand', lines: [{ item, quantity: 10 }] });
      const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity: 14, sales_order_line: north.line }] });
      const receipt = await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 14, batch }] });
      const [{ id }] = await room.inspections({ source_record: receipt.id });
      expect(await room.start(id)).toMatchObject({ ok: true });
      const south = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item, quantity: 12 }] });
      const answers = await Promise.all([room.finish(id, { rejected: 2, reason: 'material' }), room.act('sales', 'confirm', south, {}, 'sales')]);
      expect(outcomes(answers), says(answers)).toEqual({ ok: 2 });
      expect(await room.line('sales', north.line)).toMatchObject({ reserved: 10 });
      // 12 are good. South has the other 2 when it is confirmed after the inspection, and nothing when it was before.
      expect([0, 2]).toContain((await room.line('sales', south.lines[0])).reserved);
      expect(await stock(item, batch)).toEqual({ on_hand: 14, waiting: 0, held: 2, usable: 12 });
    }
  }, 240_000);

  it('goods bought for a work order are finished while another order is confirmed or its materials are freed: nobody has more than there is', async () => {
    for (let round = 0; round < 8; round++) {
      const batch = round % 2 ? `FOR-WORK-${round}` : undefined;
      const item = await newItem('LOOK', Boolean(batch));
      if (batch) await room.batch(item, batch);
      const { id: work } = await workshop(room as never).draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
      await room.create('production', 'erp_work_order_operation', { work_order: work, operation_number: 10, name: 'Make', reported: true });
      const material = await room.create('production', 'erp_work_order_material', { work_order: work, item: room.idOf(item), base_quantity: 1, how_taken: 'by_hand' });
      expect(await room.press('erp_work_order', 'erp_release_work_order', work, 'production')).toMatchObject({ ok: true });
      const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity: 14, work_order_material: material.id }] });
      const receipt = await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 14, batch }] });
      const [{ id }] = await room.inspections({ source_record: receipt.id });
      expect(await room.start(id)).toMatchObject({ ok: true });
      const south = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item, quantity: 12 }] });
      const freed = round > 3;
      const answers = await Promise.all([
        room.finish(id, { rejected: 2, reason: 'material' }), room.act('sales', 'confirm', south, {}, 'sales'),
        ...(freed ? [room.press('erp_work_order', 'erp_free_materials', work, 'production')] : []),
      ]);
      expect(outcomes(answers), says(answers)).toEqual({ ok: freed ? 3 : 2 });
      const [{ reserved_quantity }] = await room.rows('erp_work_order_material', { id: material.id });
      const { reserved } = await room.line('sales', south.lines[0]);
      expect(freed ? [0, 10] : [10]).toContain(Number(reserved_quantity));
      expect(Number(reserved_quantity) + reserved).toBeLessThanOrEqual(12);
      expect(await stock(item, batch)).toEqual({ on_hand: 14, waiting: 0, held: 2, usable: 12 });
    }
  }, 240_000);

  it('a plan is made inactive while items get it: no item has an inactive plan', async () => {
    for (let round = 0; round < 8; round++) {
      const plan = await room.plan({ name: `Round ${round}`, checks: [] });
      const items = await Promise.all(Array.from({ length: 4 }, () => newItem()));
      const change = (path: string, values: object) => room.call('qualityManager', 'PATCH', `/data/${path}`, values);
      const [inactive, ...given] = await Promise.all([
        change(`erp_inspection_plan/${plan.id}`, { active: false }), ...items.map((item) => change(`erp_item/${room.idOf(item)}`, { inspect_when_received: plan.id })),
      ]);
      const [{ active }] = await room.rows('erp_inspection_plan', { id: plan.id });
      const having = await room.rows('erp_item', { inspect_when_received: plan.id });
      expect(Boolean(active)).toBe(!inactive.ok);
      expect(having).toHaveLength(given.filter(({ ok }) => ok).length);
      if (inactive.ok) expect(having, says([inactive, ...given])).toEqual([]);
    }
  }, 120_000);
});
