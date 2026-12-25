import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { ledgerDifferences } from '../kit/ledger';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { runReserving } from '../orders/reserving/acts';

const TABLES = {
  balance: { object: 'erp_stock_balance', quantity: 'on_hand' },
  ledger: { object: 'erp_stock_ledger', quantity: 'quantity' },
  keys: [['item', 'item'], ['warehouse', 'warehouse'], ['batch', 'batch']] as [string, string][],
};
const ROUNDS = 20;
const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');

const open = async () => {
  const room = await runReserving();
  const work = { ...room, ...workshop(room) };
  return { ...work, issues: issueRoom(work as never) };
};

/** Rules 42 and 124 to 126 and the *Order of writes* of docs/stages/04/design.md, when several people act at once. */
describe('Materials are reserved by several people at once', () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let clerks: User[];
  let makers: User[];
  let planners: User[];
  let sellers: User[];
  beforeAll(async () => {
    shop = await open();
    [clerks, makers, planners, sellers] = await Promise.all([
      shop.app.users(20, 'erp_stock_manager'), shop.app.users(20, 'erp_shop_floor'), shop.app.users(10, 'erp_production'), shop.app.users(10, 'erp_sales'),
    ]);
  });
  afterAll(async () => {
    if (shop) {
      // The database broke no deadlock, also none that was tried again.
      expect(shop.app.serverLog()).not.toMatch(/deadlock/i);
      expect(await ledgerDifferences(shop.app.database, TABLES)).toEqual([]);
    }
    await shop?.close();
  });
  afterEach(async () => {
    await shop.workAddsUp();
    await shop.ordersAddUp();
  });

  let made = 0;
  /** An item of its own for each story, so that it starts with empty stock. */
  const newItem = async (inMain = 0) => {
    const code = `HELD-${++made}`;
    shop.know(code, (await shop.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
    if (inMain) await shop.receive('MAIN', [{ item: code, quantity: inMain }]);
    return code;
  };
  type Needs = [item: string, base_quantity: number, how_taken?: 'by_hand'][];
  /** A draft for so many of a product with one operation, without a bill. */
  const drafted = async (product: string, quantity: number, needs: Needs, others: Record<string, unknown> = {}) => {
    const { id, number } = await shop.draftWorkOrder({ product, quantity, bill: null, ...others });
    const step = (await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true })).id as string;
    const materials: string[] = [];
    for (const [item, base_quantity, how_taken = 'when_reported'] of needs)
      materials.push((await shop.create('production', 'erp_work_order_material', { work_order: id, item: shop.idOf(item), base_quantity, how_taken })).id);
    return { id, number, step, materials };
  };
  const button = (word: string, id: string, by: User | 'production' = 'production') => shop.press('erp_work_order', `erp_${word}_work_order`, id, by);
  const reserve = (id: string, by: User) => shop.press('erp_work_order', 'erp_reserve_materials', id, by);
  const released = async (...order: Parameters<typeof drafted>) => {
    const one = await drafted(...order);
    const answer = await button('release', one.id);
    expect(answer.ok, said([answer])).toBe(true);
    return one;
  };
  const report = (step: string, good_quantity: number, by: User, others = {}) => shop.press('erp_work_order_operation', 'erp_report_operation', step, by, { good_quantity, ...others });
  const reverse = (id: string) => shop.press('erp_production_report', 'erp_reverse_production_report', id, 'production');
  const held = async (material: string) => Number((await shop.rows('erp_work_order_material', { id: material }))[0].reserved_quantity ?? 0);
  const onHand = async (item: string) => (await shop.onHand())[`${item} MAIN`] ?? 0;
  /** What nobody has reserved, as one statement sees it. */
  const freeNow = async (item: string) => {
    const sum = (table: string, field: string) => `(select coalesce(sum(${field}), 0) from ${table} where item = '${shop.idOf(item)}')`;
    const [{ free }] = await shop.app.database.query<{ free: string }>(
      `select ${sum('erp_stock_balance', 'on_hand')} - ${sum('erp_sales_order_line', 'reserved_quantity')} - ${sum('erp_work_order_material', 'reserved_quantity')} as free`,
    );
    return Number(free);
  };
  /** Presses all of these at about the same moment, in another order each time. */
  const together = (round: number, ...presses: (() => Promise<Answer>)[]) => Promise.all(presses.map((press, i) => later(((round * 7 + i * 13) % 5) * 12).then(press)));

  it('forty people issue, report, deliver, sell, release and reserve the same goods, and never more is reserved than there is', async () => {
    const answers: Answer[] = [];
    for (let round = 0; round < 4; round++) {
      const goods = [await newItem(60), await newItem(60)];
      const turned = <T>(list: T[], i: number) => (i % 2 ? [...list].reverse() : list);
      const product = await newItem();
      // Eight work orders and four sales orders hold what is there, and eight more want what comes in.
      const taking = await Promise.all(Array.from({ length: 8 }, (_, i) => released(product, 4, turned(goods, i).map((item): Needs[number] => (i < 4 ? [item, 1, 'by_hand'] : [item, 1])))));
      const sold = await Promise.all([0, 1, 2, 3].map((i) => shop.confirmed('sales', { with: 'NORTH', lines: turned(goods, i).map((item) => ({ item, quantity: 4 })) })));
      const waiting = await Promise.all(Array.from({ length: 8 }, (_, i) => drafted(product, 5, turned(goods, i).map((item): Needs[number] => [item, 1]))));
      for (const { id } of waiting.slice(4)) expect(await button('release', id)).toMatchObject({ ok: true });
      for (const item of goods) await shop.receive('MAIN', [{ item, quantity: 20 }]);

      const issues = await Promise.all(taking.slice(0, 4).map(({ id }, i) => shop.issues.draftIssue(id, { lines: [{ material: 1, quantity: 4 }, { material: 2, quantity: 3 }] }, clerks[i])));
      const deliveries = await Promise.all(sold.map((order, i) => shop.draftGoods('sales', { with: 'NORTH', lines: order.lines.map((line) => ({ for: line, quantity: 3 })) }, clerks[i + 4])));
      const scrap = await Promise.all([0, 1, 2, 3].map((i) => shop.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: turned(goods, i).map((item) => ({ item, quantity: 2 })) }, clerks[i + 8])));
      const orders = await Promise.all([0, 1, 2, 3].map((i) => shop.draftOrder('sales', { with: 'SOUTH', lines: turned(goods, i).map((item) => ({ item, quantity: 5 })) }, sellers[i])));
      let watching = true;
      const watched = (async () => {
        while (watching) for (const item of goods) expect(await freeNow(item), item).toBeGreaterThanOrEqual(0);
      })();
      const all = await Promise.all([
        ...issues.map((id, i) => shop.press('erp_material_issue', 'erp_post_material_issue', id, clerks[i])),
        ...deliveries.map((one, i) => shop.postGoods('sales', one, clerks[i + 4])),
        ...scrap.map((one, i) => shop.post(one.id, clerks[i + 8])),
        ...orders.map((one, i) => shop.act('sales', 'confirm', one, {}, sellers[i])),
        ...taking.slice(4).flatMap(({ step }, i) => [report(step, 2, makers[i]), report(step, 2, makers[i + 4])]),
        ...waiting.slice(0, 4).map(({ id }, i) => button('release', id, planners[i])),
        ...waiting.slice(4).map(({ id }, i) => reserve(id, clerks[i + 12])),
        ...taking.slice(0, 4).map(({ id }, i) => reserve(id, planners[i + 4])),
        ...[0, 1, 2, 3].map((i) => shop.press('erp_work_order', 'erp_issue_materials', waiting[i + 4].id, clerks[i + 16])),
      ]);
      watching = false;
      await watched;
      answers.push(...all);
      for (const item of goods) expect(await onHand(item)).toBeGreaterThanOrEqual(0);
    }
    const codes = outcomes(answers);
    console.log(JSON.stringify(codes));
    // Everybody has what they reserved: only whoever reserved nothing may be too late.
    expect(Object.keys(codes).filter((code) => !['ok', 'RESERVED_FOR_OTHERS', 'NOTHING_TO_ISSUE'].includes(code)), said(answers)).toEqual([]);
    expect(codes.ok, said(answers)).toBeGreaterThan(answers.length / 2);
    expect(await shop.shareOut()).toMatchObject({ ok: true });
  }, 240_000);

  it('Release of forty orders at once reserves what there is, once', async () => {
    const [BOARD, TOP] = [await newItem(100), await newItem()];
    const orders = await Promise.all(Array.from({ length: 40 }, () => drafted(TOP, 1, [[BOARD, 3]])));
    const people = [...planners, ...planners, ...planners, ...planners];
    const answers = await allAtOnce(people, (by, i) => button('release', orders[i].id, by));
    expect(outcomes(answers), said(answers)).toEqual({ ok: 40 });
    const reserved = await Promise.all(orders.map(({ materials: [material] }) => held(material)));
    expect([reserved.reduce((sum, one) => sum + one), Math.max(...reserved), await freeNow(BOARD)]).toEqual([100, 3, 0]);
  }, 120_000);

  it("orders made for each other's materials never block one another", async () => {
    // Pairs of orders: each makes what the other one uses, and is made for it. That is a ring, so each pair is made for the materials of the pair beside it.
    const [ONE, OTHER] = [await newItem(400), await newItem(400)];
    const targets = await Promise.all(Array.from({ length: 10 }, (_, i) => released(i % 2 ? ONE : OTHER, 400, [[i % 2 ? OTHER : ONE, 1]])));
    const orders = await Promise.all(Array.from({ length: 20 }, (_, i) => {
      const target = targets[(i * 3) % 10];
      const product = (i * 3) % 2 ? OTHER : ONE;
      return released(product, 40, [[product === ONE ? OTHER : ONE, 1]], { work_order_material: target.materials[0] });
    }));
    // The chain goes both ways at once: the targets report while what is made for them comes in.
    const answers = await Promise.all([
      ...orders.map(({ step }, i) => later(Math.random() * 30).then(() => report(step, 2, makers[i], { report_anyway: true }))),
      ...targets.map(({ step }, i) => later(Math.random() * 30).then(() => report(step, 2, makers[i + 5], { report_anyway: true }))),
      ...targets.map(({ id }, i) => later(Math.random() * 30).then(() => reserve(id, planners[i]))),
    ]);
    expect(outcomes(answers), said(answers)).toEqual({ ok: 40 });
    const back = await Promise.all([
      ...answers.slice(0, 20).map(({ data }) => later(Math.random() * 30).then(() => reverse(data.id))),
      ...orders.map(({ step }, i) => later(Math.random() * 30).then(() => report(step, 1, makers[i], { report_anyway: true }))),
    ]);
    expect(Object.keys(outcomes(back)).filter((code) => !['ok', 'NOT_ENOUGH_STOCK', 'RESERVED_FOR_OTHERS'].includes(code)), said(back)).toEqual([]);
    for (const item of [ONE, OTHER]) expect(await freeNow(item)).toBeGreaterThanOrEqual(0);
  }, 180_000);

  it('Reopen and Release of an order made for a sales order, beside its reports', async () => {
    const seen = { reported: 0, refused: 0 };
    for (let round = 0; round < ROUNDS; round++) {
      const DESK = await newItem();
      const order = await shop.confirmed('sales', { with: 'NORTH', lines: [{ item: DESK, quantity: 5 }] });
      const { id, step } = await released(DESK, 8, [], { sales_order_line: order.lines[0] });
      const [reopened, reported] = await together(round, () => button('reopen', id), () => report(step, 4, makers[0]));
      const [again, ...more] = await together(round + 1, () => button('release', id), () => report(step, 1, makers[1]), () => shop.act('sales', 'reopen', order, {}, sellers[0]));
      expect([reopened.ok, again.ok, more[1].ok], said([reopened, again, more[1]])).toEqual([true, true, true]);
      for (const { ok, code } of [reported, more[0]]) if (!ok) expect(code).toBe('WORK_ORDER_NOT_RELEASED');
      seen[reported.ok ? 'reported' : 'refused']++;
      const { reserved } = await shop.line('sales', order.lines[0]);
      expect([await onHand(DESK), reserved + (await freeNow(DESK))]).toEqual([(reported.ok ? 4 : 0) + (more[0].ok ? 1 : 0), await onHand(DESK)]);
      expect(reserved).toBeGreaterThanOrEqual(reported.ok ? 4 : 0);
    }
    console.log(JSON.stringify(seen));
  }, 180_000);

  it('Release of an order, beside a report of the order that supplies it', async () => {
    const seen = { first: 0, later: 0 };
    for (let round = 0; round < ROUNDS; round++) {
      const [TOP, DESK] = [await newItem(), await newItem()];
      const desk = await drafted(DESK, 5, [[TOP, 1]]);
      const top = await released(TOP, 5, [], { work_order_material: desk.materials[0] });
      const answers = await together(round, () => button('release', desk.id), () => report(top.step, 3, makers[0]));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
      // Whoever is second finds the other's: the report reserves for a released order, and Release takes what is free.
      expect([await held(desk.materials[0]), await freeNow(TOP)]).toEqual([3, 0]);
      seen[answers[0].data?.outcome ? 'first' : 'later']++;
    }
    console.log(JSON.stringify(seen));
  }, 180_000);

  it.each(['older', 'newer'])('a material is deleted, beside a report of the order made for it, which is the %s one', async (which) => {
    for (let round = 0; round < ROUNDS; round++) {
      const [TOP, DESK] = [await newItem(), await newItem()];
      const supplying = which === 'older' ? await drafted(TOP, 5, []) : undefined;
      const desk = await released(DESK, 5, [[TOP, 1]]);
      const top = supplying ?? (await drafted(TOP, 5, []));
      expect(await shop.call('production', 'PATCH', `/data/erp_work_order/${top.id}`, { work_order_material: desk.materials[0] })).toMatchObject({ ok: true });
      expect(await button('release', top.id)).toMatchObject({ ok: true });
      expect(await button('reopen', desk.id)).toMatchObject({ ok: true });
      const answers = await together(round, () => shop.call('production', 'DELETE', `/data/erp_work_order_material/${desk.materials[0]}`), () => report(top.step, 3, makers[0]));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
      expect((await shop.rows('erp_work_order', { id: top.id }))[0].work_order_material ?? null).toBeNull();
      expect([await onHand(TOP), await freeNow(TOP)]).toEqual([3, 3]);
    }
  }, 180_000);
});
