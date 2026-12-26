import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { workshop } from '../making/workshop';
import { runInspecting } from '../quality/acts';

const jitter = (milliseconds = 60) => new Promise((done) => setTimeout(done, Math.random() * milliseconds));
const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');
const ROUNDS = Array.from({ length: 20 }, (_, i) => i);

/** Rules 210 and 211 of docs/stages/06-quality/design.md, with several people at once. The races began as trials: docs/stages/06-quality/trials.md. */
describe('What a report makes is inspected, with several people at once', () => {
  let room: Awaited<ReturnType<typeof runInspecting>> & ReturnType<typeof workshop>;
  let makers: User[];
  let inspectors: User[];
  let deciders: User[];
  beforeAll(async () => {
    const inspecting = await runInspecting();
    room = { ...inspecting, ...workshop(inspecting), press: inspecting.press };
    [makers, inspectors, deciders] = await Promise.all([room.app.users(10, 'erp_shop_floor'), room.app.users(10, 'erp_inspector'), room.app.users(1, 'erp_quality_manager')]);
  });
  afterAll(() => room?.close());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
    await room.waitsAddUp();
    await room.workAddsUp();
  });

  /** A product of its own for each round, so that it starts with empty stock. */
  let made = 0;
  const newItem = async (batch_tracked = false) => {
    const code = `MADE-${++made}`;
    room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0, batch_tracked })).id);
    return code;
  };
  /** A released order. An operation whose name begins with *Inspected* has a plan without checks. */
  const released = async (product: string, quantity: number, operations: string[], others: Record<string, unknown> = {}) => {
    const { id } = await room.draftWorkOrder({ product, quantity, bill: null, ...others });
    const steps: string[] = [];
    for (const [i, name] of operations.entries()) {
      const plan = name.startsWith('Inspected') ? { plan: room.idOf('LOOK') } : {};
      steps.push((await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: (i + 1) * 10, name, reported: true, ...plan })).id);
    }
    const answer = await room.press('erp_work_order', 'erp_release_work_order', id, 'production');
    expect(answer.ok, said([answer])).toBe(true);
    return { id, steps };
  };
  const report = (step: string, good_quantity: number, by: User, others = {}) => room.press('erp_work_order_operation', 'erp_report_operation', step, by, { good_quantity, minutes: 5, ...others });
  /** A report, and the inspection of its pieces. */
  const reported = async (...work: Parameters<typeof report>) => {
    const answer = await report(...work);
    expect(answer.ok, said([answer])).toBe(true);
    const [{ id }] = await room.inspections({ source_record: answer.data.id });
    return id;
  };
  const rejected = (count: number) => ({ rejected: count, reason: 'work' });
  const onHand = async (item: string) => (await room.rows('erp_stock_balance', { item: room.idOf(item) })).reduce((sum, row) => sum + Number(row.on_hand), 0);
  const pieces = async (step: string) => {
    const [row] = await room.rows('erp_work_order_operation', { id: step });
    return ['good_quantity', 'to_inspect_quantity', 'held_quantity'].map((field) => Number(row[field]));
  };

  it('EX-06-154 the inspection is finished beside five reports of the next operation, and never more than was passed on', async () => {
    const seen: Record<string, number> = {};
    for (const _ of ROUNDS) {
      const product = await newItem();
      const { steps } = await released(product, 10, ['Inspected first', 'Pack']);
      const inspection = await reported(steps[0], 10, makers[0]);
      const [finished, ...answers] = await Promise.all([jitter(20).then(() => room.finish(inspection, rejected(4), inspectors[0])), ...makers.slice(0, 5).map((by) => jitter(600).then(() => report(steps[1], 2, by)))]);
      expect(finished.ok, said([finished])).toBe(true);
      const { ok = 0, MORE_THAN_GIVEN: refused = 0 } = outcomes(answers);
      expect(ok + refused, said(answers)).toBe(5);
      expect(ok).toBeLessThanOrEqual(3);
      expect(await onHand(product)).toBe(ok * 2);
      // Those who came before Finish try again: together they get exactly the 6 that were passed on.
      const retried = outcomes(await allAtOnce(makers.slice(0, 5), (by) => report(steps[1], 2, by)));
      expect([retried.ok ?? 0, retried.MORE_THAN_GIVEN]).toEqual([3 - ok, 2 + ok]);
      seen[`${ok} posted`] = (seen[`${ok} posted`] ?? 0) + 1;
    }
    console.log(JSON.stringify(seen));
  }, 240_000);

  it('rule 126: pieces made for a sales order pass beside Confirm of another order that wants them, and are reserved for the first', async () => {
    for (const _ of ROUNDS) {
      const product = await newItem();
      const { lines: [line] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: product, quantity: 10 }] });
      const { steps } = await released(product, 10, ['Inspected'], { sales_order_line: line });
      const inspection = await reported(steps[0], 10, makers[0]);
      const other = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: product, quantity: 10 }] });
      const answers = await Promise.all([jitter().then(() => room.finish(inspection, rejected(1), inspectors[0])), jitter().then(() => room.press('erp_sales_order', 'erp_confirm_sales_order', other.id, 'sales'))]);
      expect(answers.every(({ ok }) => ok), said(answers)).toBe(true);
      const reserved = () => Promise.all([line, other.lines[0]].map(async (id) => Number((await room.rows('erp_sales_order_line', { id }))[0].reserved_quantity)));
      expect(await reserved()).toEqual([9, 0]);
      const used = await room.press('erp_hold', 'erp_held_goods_use_as_is', answers[0].data.hold_id, deciders[0], { note: 'A scratch at the back' });
      expect(used.ok, said([used])).toBe(true);
      expect(await reserved()).toEqual([10, 0]);
    }
  }, 240_000);

  it('two people press Finish, each with another number rejected: one succeeds, and the pieces come in once', async () => {
    const seen = { first: 0, second: 0 };
    for (const _ of ROUNDS) {
      const product = await newItem();
      const { id, steps } = await released(product, 10, ['Inspected']);
      const inspection = await reported(steps[0], 10, makers[0]);
      const answers = await Promise.all([1, 2].map((count, i) => jitter(20).then(() => room.finish(inspection, rejected(count), inspectors[i]))));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 1, INSPECTION_CLOSED: 1 });
      const bad = answers.findIndex(({ ok }) => ok) + 1;
      expect([await onHand(product), await pieces(steps[0])]).toEqual([10 - bad, [10, 0, bad]]);
      const rows = await room.rows('erp_stock_ledger', { item: room.idOf(product) });
      expect(rows.map(({ quantity }) => Number(quantity))).toEqual([10 - bad]);
      expect(await room.one(inspection)).toMatchObject({ ledger_row: rows[0].id });
      expect(Number((await room.rows('erp_work_order', { id }))[0].made_quantity)).toBe(10 - bad);
      seen[bad === 1 ? 'first' : 'second']++;
    }
    console.log(JSON.stringify(seen));
  }, 240_000);

  it('rule 118: ten reports at once into one batch, then their ten inspections: the reports make and date the batch, and only Finish fills it', async () => {
    for (let round = 0; round < 5; round++) {
      const product = await newItem(true);
      const { steps } = await released(product, 20, ['Inspected']);
      const reports = await allAtOnce(makers, (by) => report(steps[0], 2, by, { batch_number: `${product}-1` }));
      expect(outcomes(reports), said(reports)).toEqual({ ok: 10 });
      const batches = await room.rows('erp_batch', { item: room.idOf(product) });
      expect(batches).toHaveLength(1);
      room.know(`${product}-1`, batches[0].id);
      expect([new Date(batches[0].made_on).toISOString().slice(0, 10), await onHand(product)]).toEqual([day(), 0]);
      const inspections = await room.inspections({ batch: batches[0].id });
      const finished = await allAtOnce(inspectors, (by, i) => room.finish(inspections[i].id, rejected(1), by));
      expect(outcomes(finished), said(finished)).toEqual({ ok: 10 });
      expect([await onHand(product), await pieces(steps[0])]).toEqual([10, [20, 0, 10]]);
      // Each keeps the row that is its own.
      const own = (await room.inspections({ batch: batches[0].id })).map(({ ledger_row }) => ledger_row);
      expect(own.sort()).toEqual((await room.rows('erp_stock_ledger', { item: room.idOf(product) })).map(({ id }) => id).sort());
    }
  }, 240_000);

  it.each(['a report whose pieces wait', 'Finish'])('Block Batch beside %s, without a deadlock', async (what) => {
    for (const _ of ROUNDS) {
      const product = await newItem(true);
      const batch_number = `${product}-A`;
      await room.batch(product, batch_number);
      const { steps } = await released(product, 10, ['Inspected']);
      const others = { batch_number };
      const inspection = what === 'Finish' ? await reported(steps[0], 5, makers[0], others) : undefined;
      const answers = await Promise.all([
        jitter(40).then(() => room.press('erp_batch', 'erp_block_batch', room.idOf(batch_number), deciders[0], { why: 'It does not dry' })),
        jitter(40).then(() => (inspection ? room.finish(inspection, rejected(2), inspectors[0]) : report(steps[0], 5, makers[0], others))),
      ]);
      expect(answers.every(({ ok }) => ok), said(answers)).toBe(true);
      const [batch] = await room.rows('erp_batch', { id: room.idOf(batch_number) });
      expect([batch.blocked_since === null, new Date(batch.made_on).toISOString().slice(0, 10)]).toEqual([false, day()]);
      expect(await onHand(product)).toBe(inspection ? 3 : 0);
    }
  }, 240_000);

  it('a report of 20 materials stays within its second with an inspection as without, and so does Finish of the pieces', async () => {
    const materials = await Promise.all(Array.from({ length: 20 }, () => newItem()));
    await room.receive('MAIN', materials.map((item) => ({ item, quantity: 1000 })));
    const orderOf = async (operation: string) => {
      const { id } = await room.draftWorkOrder({ product: await newItem(), quantity: 100, bill: null });
      const plan = operation === 'Inspected' ? { plan: room.idOf('LOOK') } : {};
      const { id: step } = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: operation, reported: true, ...plan });
      for (const item of materials) await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf(item), base_quantity: 1, how_taken: 'when_reported' });
      const answer = await room.press('erp_work_order', 'erp_release_work_order', id, 'production');
      expect(answer.ok, said([answer])).toBe(true);
      return step as string;
    };
    const times: Record<string, number[]> = { inspected: [], not: [], finish: [] };
    const timed = async (what: string, press: () => Promise<Answer>) => {
      const start = performance.now();
      const answer = await press();
      times[what].push(Math.round(performance.now() - start));
      expect(answer.ok, said([answer])).toBe(true);
      return answer;
    };
    const [inspected, not] = [await orderOf('Inspected'), await orderOf('Make')];
    // One after the other, so that both meet the machine in the same state.
    for (let i = 0; i < 9; i++) {
      await timed('not', () => report(not, 2, makers[0]));
      const { data } = await timed('inspected', () => report(inspected, 2, makers[0]));
      const [{ id }] = await room.inspections({ source_record: data.id });
      await timed('finish', () => room.finish(id, rejected(1), inspectors[0]));
    }
    console.log(JSON.stringify(times));
    const [withOne, without, finish] = ['inspected', 'not', 'finish'].map((what) => times[what].sort((a, b) => a - b)[4]);
    // The target of a report of 20 materials: production-reports.test.ts.
    for (const median of [withOne, without, finish]) expect(median).toBeLessThan(onThisMachine(1_000));
  }, 120_000);
});
