import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { ledgerDifferences } from '../kit/ledger';
import { runWorkshop } from '../making/workshop';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
const jitter = (milliseconds = 25) => new Promise((done) => setTimeout(done, Math.random() * milliseconds));
const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');

/** Rules 8, 114 to 120 when several people act at once. */
describe('Production is reported by several people at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let makers: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    makers = await room.app.users(40, 'erp_shop_floor');
  });
  afterAll(async () => {
    if (room) {
      expect(await ledgerDifferences(room.app.database, TABLES)).toEqual([]);
      await room.workAddsUp();
    }
    await room?.close();
  });

  /** Items of its own for each story, so that each starts with empty stock. */
  let items = 0;
  const newItem = async (inMain = 0, batch_tracked = false) => {
    const code = `ITEM-${++items}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, batch_tracked })).id);
    if (inMain) await room.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  /** A released order without a bill. The first operation takes the materials, so many of each for a piece. */
  const released = async (product: string, quantity: number, materials: [item: string, base_quantity: number][], { operations = ['Make'], ...others }: { operations?: string[]; [field: string]: unknown } = {}) => {
    const { id, number } = await room.draftWorkOrder({ product, quantity, bill: null, ...others });
    const steps: string[] = [];
    for (const [i, name] of operations.entries())
      steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true })).id);
    for (const [item, base_quantity] of materials) await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity, how_taken: 'when_reported' });
    const answer = await room.press('erp_work_order', 'erp_release_work_order', id, 'production');
    expect(answer.ok, said([answer])).toBe(true);
    return { id, number, steps };
  };
  const report = (step: string, good_quantity: number, by: User, others: Record<string, unknown> = {}) =>
    room.press('erp_work_order_operation', 'erp_report_operation', step, by, { good_quantity, ...others });
  const reverse = (id: string) => room.press('erp_production_report', 'erp_reverse_production_report', id, 'production');
  const onHand = async (item: string) => (await room.rows('erp_stock_balance', { item: room.idOf(item) })).reduce((sum, row) => sum + Number(row.on_hand), 0);

  it('EX-04-32 forty reports for one order, and never more than is wanted', async () => {
    const [BOARD, TOP] = [await newItem(200), await newItem()];
    const { id, steps } = await released(TOP, 50, [[BOARD, 2]]);
    const answers = await allAtOnce(makers, (by) => report(steps[0], 3, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 16, MORE_THAN_WANTED: 24 });
    expect([await onHand(TOP), await onHand(BOARD)]).toEqual([48, 104]);
    expect((await room.rows('erp_work_order', { id })).map(({ made_quantity, open_quantity }) => [Number(made_quantity), Number(open_quantity)])).toEqual([[48, 2]]);
  });

  it('forty reports at the second operation, and never more than the first passed on', async () => {
    const [LEG, DESK] = [await newItem(200), await newItem()];
    const { steps } = await released(DESK, 50, [[LEG, 4]], { operations: ['Assemble', 'Check'] });
    expect(await report(steps[0], 20, makers[0])).toMatchObject({ ok: true });
    const answers = await allAtOnce(makers, (by) => report(steps[1], 3, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 6, MORE_THAN_GIVEN: 34 });
    expect(await onHand(DESK)).toBe(18);
  });

  it('EX-04-33 forty orders that take the same materials, half of them the other way round', async () => {
    const [LEG, BOARD, TOP] = [await newItem(100), await newItem(100), await newItem()];
    const orders = await Promise.all(makers.map((_, i) => released(TOP, 3, i % 2 ? [[LEG, 1], [BOARD, 1]] : [[BOARD, 1], [LEG, 1]])));
    const answers = await allAtOnce(makers, (by, i) => report(orders[i].steps[0], 3, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 33, MATERIALS_MISSING: 7 });
    expect([await onHand(TOP), await onHand(LEG), await onHand(BOARD)]).toEqual([99, 1, 1]);
  });

  it("orders that make each other's material", async () => {
    const [ONE, OTHER] = [await newItem(200), await newItem(200)];
    const orders = await Promise.all(makers.map((_, i) => (i % 2 ? released(ONE, 2, [[OTHER, 1]]) : released(OTHER, 2, [[ONE, 1]]))));
    const answers = await allAtOnce(makers, (by, i) => report(orders[i].steps[0], 2, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 40 });
    expect([await onHand(ONE), await onHand(OTHER)]).toEqual([200, 200]);
    // And back again, beside others who report.
    const more = await Promise.all(makers.slice(0, 20).map((_, i) => (i % 2 ? released(ONE, 1, [[OTHER, 1]]) : released(OTHER, 1, [[ONE, 1]]))));
    const both = await Promise.all([...answers.slice(20).map(({ data }) => jitter().then(() => reverse(data.id))), ...more.map(({ steps }, i) => jitter().then(() => report(steps[0], 1, makers[i])))]);
    expect(outcomes(both), said(both)).toEqual({ ok: 40 });
    expect([await onHand(ONE), await onHand(OTHER)]).toEqual([200, 200]);
  });

  it('EX-04-40 ten first reports make one batch', async () => {
    for (let round = 0; round < 3; round++) {
      const PAINT = await newItem(0, true);
      const { number, steps } = await released(PAINT, 100, []);
      const answers = await allAtOnce(makers.slice(0, 10), (by) => report(steps[0], 3, by));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 10 });
      expect((await room.rows('erp_batch', { item: room.idOf(PAINT) })).map(({ batch_number }) => batch_number)).toEqual([number]);
      expect(await onHand(PAINT)).toBe(30);
    }
  });

  it('two warehouses get the first goods of one new batch', async () => {
    for (let round = 0; round < 3; round++) {
      const PAINT = await newItem(0, true);
      const orders = await Promise.all(Array.from({ length: 10 }, (_, i) => released(PAINT, 3, [], { product_warehouse: room.idOf(i % 2 ? 'MAIN' : 'SHOP') })));
      const answers = await allAtOnce(makers.slice(0, 10), (by, i) => report(orders[i].steps[0], 3, by, { batch_number: 'B-1' }));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 10 });
      expect(await room.rows('erp_batch', { item: room.idOf(PAINT) })).toHaveLength(1);
      expect(await onHand(PAINT)).toBe(30);
    }
  });

  it('EX-04-50 reversed while the next operation reports', async () => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < 10; round++) {
      const [LEG, DESK] = [await newItem(20), await newItem()];
      const { steps } = await released(DESK, 5, [[LEG, 4]], { operations: ['Assemble', 'Check'] });
      const { data } = await report(steps[0], 5, makers[0]);
      const [reversed, checked] = await Promise.all([jitter().then(() => reverse(data.id)), jitter().then(() => report(steps[1], 5, makers[1]))]);
      expect(outcomes([reversed, checked]), said([reversed, checked])).toEqual({ ok: 1, MORE_THAN_GIVEN: 1 });
      expect([await onHand(LEG), await onHand(DESK)]).toEqual(reversed.ok ? [20, 0] : [0, 5]);
      seen[reversed.ok ? 'reversed first' : 'reported first'] = (seen[reversed.ok ? 'reversed first' : 'reported first'] ?? 0) + 1;
    }
    console.log(JSON.stringify(seen));
  });

  it('EX-04-49 reopened while somebody reports, and released while others do', async () => {
    const seen = { reported: 0, refused: 0 };
    for (let round = 0; round < 10; round++) {
      const [LEG, DESK] = [await newItem(40), await newItem()];
      const { id, steps } = await released(DESK, 3, [[LEG, 4]], { operations: ['Assemble', 'Check'] });
      const button = (action: string) => room.press('erp_work_order', `erp_${action}_work_order`, id, 'production');
      const [reopened, reported] = await Promise.all([jitter().then(() => button('reopen')), jitter().then(() => report(steps[0], 3, makers[0]))]);
      expect(reopened.ok, said([reopened])).toBe(true);
      if (!reported.ok) expect(reported.code).toBe('WORK_ORDER_NOT_RELEASED');
      seen[reported.ok ? 'reported' : 'refused']++;
      const pieces = async () => (await room.rows('erp_work_order_operation', { id: steps[0] })).map(({ good_quantity }) => Number(good_quantity))[0];
      expect([await pieces(), await onHand(LEG)]).toEqual(reported.ok ? [3, 28] : [0, 40]);
      expect((await room.rows('erp_work_order', { id }))[0].status).toBe('draft');

      // Whoever is too early is refused, and nobody finds an order that is half released.
      const [again, ...early] = await Promise.all([button('release'), ...makers.slice(0, 4).map((by) => jitter(60).then(() => report(steps[reported.ok ? 1 : 0], 1, by)))]);
      expect(again.ok, said([again])).toBe(true);
      const posted = early.filter(({ ok }) => ok).length;
      expect(Object.keys(outcomes(early)).filter((outcome) => !['ok', 'WORK_ORDER_NOT_RELEASED', reported.ok ? 'MORE_THAN_GIVEN' : 'MORE_THAN_WANTED'].includes(outcome)), said(early)).toEqual([]);
      expect(await onHand(LEG)).toBe(reported.ok ? 28 : 40 - 4 * posted);
      expect(await onHand(DESK)).toBe(reported.ok ? posted : 0);
      await room.workAddsUp();
    }
    console.log(JSON.stringify(seen));
  });

  it('one draft is posted once, by whoever is faster, and not stopped as well', async () => {
    const seen = { posted: 0, stopped: 0 };
    for (let round = 0; round < 10; round++) {
      const [LEG, DESK] = [await newItem(20), await newItem()];
      const { steps } = await released(DESK, 5, [[LEG, 4]]);
      const draft = (await room.press('erp_work_order_operation', 'erp_start_operation', steps[0], makers[0])).data.id;
      expect(await makers[0].call('PATCH', `/data/erp_production_report/${draft}`, { good_quantity: 2, minutes: 5 })).toMatchObject({ ok: true });
      const press = (button: string, by: User | 'production') => jitter(round % 2 ? 0 : 25).then(() => room.press('erp_production_report', button, draft, by));
      const posts = [press('erp_post_production_report', makers[0]), press('erp_post_production_report', 'production')];
      // Every other time somebody stops it in the same moment.
      const answers = await Promise.all(round % 2 ? posts : [...posts, press('erp_stop_work', 'production')]);
      expect(answers.filter(({ ok }) => ok), said(answers)).toHaveLength(1);
      const posted = answers.slice(0, 2).some(({ ok }) => ok);
      // The platform itself says that a record is not there any more, when it was stopped before the button read it.
      for (const { ok, code } of answers) if (!ok) expect(posted ? ['ALREADY_POSTED'] : ['DOCUMENT_NOT_FOUND', 'RECORD_NOT_FOUND']).toContain(code);
      seen[posted ? 'posted' : 'stopped']++;

      expect([await onHand(LEG), await onHand(DESK)]).toEqual(posted ? [12, 2] : [20, 0]);
      const [step] = await room.rows('erp_work_order_operation', { id: steps[0] });
      expect([Number(step.good_quantity), Number(step.minutes_reported)]).toEqual(posted ? [2, 5] : [0, 0]);
      expect(await room.rows('erp_production_report', { operation: steps[0] })).toHaveLength(posted ? 1 : 0);
      expect(await room.rows('erp_production_report_cost', { report: draft })).toHaveLength(posted ? 1 : 0);
    }
    expect(seen.posted).toBeGreaterThanOrEqual(5);
  });

  it('a report is reversed once, whoever is faster', async () => {
    const [LEG, DESK] = [await newItem(20), await newItem()];
    const { steps } = await released(DESK, 5, [[LEG, 4]]);
    const { data } = await report(steps[0], 5, makers[0]);
    expect(outcomes(await Promise.all(Array.from({ length: 5 }, () => reverse(data.id))))).toEqual({ ok: 1, ALREADY_REVERSED: 4 });
    expect([await onHand(LEG), await onHand(DESK)]).toEqual([20, 0]);
  });

  it('two orders report anyway for the same twenty: twenty are taken and the rest is owed', async () => {
    for (let round = 0; round < 10; round++) {
      const [LEG, DESK] = [await newItem(20), await newItem()];
      const orders = [await released(DESK, 4, [[LEG, 4]]), await released(DESK, 4, [[LEG, 4]])];
      const answers = await Promise.all(orders.map(({ steps }, i) => jitter().then(() => report(steps[0], 4, makers[i], { report_anyway: true }))));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
      const lines = await Promise.all(orders.map(async ({ id }) => (await room.rows('erp_work_order_material', { work_order: id }))[0]));
      expect(lines.map(({ taken_quantity }) => Number(taken_quantity)).sort((a, b) => a - b)).toEqual([4, 16]);
      for (const { taken_quantity, owed_quantity } of lines) expect(Number(owed_quantity)).toBe(16 - Number(taken_quantity));
      expect(await onHand(LEG)).toBe(0);
    }
  });

  it('Start pressed five times at once is one draft, and Finish lets nobody go on', async () => {
    for (let round = 0; round < 5; round++) {
      const { id, steps } = await released(await newItem(), 40, []);
      const start = (by: User) => room.press('erp_work_order_operation', 'erp_start_operation', steps[0], by);
      const answers = await Promise.all(Array.from({ length: 5 }, () => start(makers[0])));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 5 });
      expect(await room.rows('erp_production_report', { work_order: id })).toHaveLength(1);
      for (const by of makers.slice(1, 8)) expect(await start(by)).toMatchObject({ ok: true });

      // Report completes what Start made while Finish wants to delete it, and others begin.
      const [finished, ...rest] = await Promise.all([
        jitter(150).then(() => room.press('erp_work_order', 'erp_finish_work_order', id, 'production', { finish_anyway: true })),
        ...makers.slice(0, 8).map((by) => jitter(150).then(() => report(steps[0], 1, by, { minutes: 1 }))),
        ...makers.slice(8, 12).map((by) => jitter(150).then(() => start(by))),
      ]);
      expect(finished.ok, said([finished])).toBe(true);
      for (const { ok, code } of rest) if (!ok) expect(code).toBe('WORK_ORDER_NOT_RELEASED');
      expect((await room.rows('erp_production_report', { work_order: id })).filter(({ status }) => status === 'draft')).toEqual([]);
    }
  });

  it.each([[20, 1_000], [100, 3_000], [200, 6_000]])('a report that takes %i materials, within %i ms', async (count, target) => {
    const materials = await Promise.all(Array.from({ length: count }, () => newItem()));
    for (let i = 0; i < count; i += 50) await room.receive('MAIN', materials.slice(i, i + 50).map((item) => ({ item, quantity: 10 })));
    const { steps } = await released(await newItem(), 10, materials.map((item) => [item, 1]));
    const times: number[] = [];
    const did: string[] = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const answer = await report(steps[0], 2, makers[i]);
      times.push(Math.round(performance.now() - start));
      expect(answer.ok, said([answer])).toBe(true);
      did.push(answer.data.id);
    }
    const start = performance.now();
    expect(await reverse(did[0])).toMatchObject({ ok: true });
    console.log(`report, ${count} materials: ${times.join(', ')} ms; its reversal: ${Math.round(performance.now() - start)} ms`);
    expect(times.sort((a, b) => a - b)[1]).toBeLessThan(onThisMachine(target));
  });
});
