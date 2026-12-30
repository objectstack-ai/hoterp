import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openOrderCosts } from './order-costs-room';

/**
 * Work orders that make, rework and turn items into each other in a circle, with returns, reversals, Finish and Reopen in a random order and on any day of the last week. It knows no answer; it says what has to hold for each
 * (rules 129 to 133 of docs/stages/04/design.md): what an order cost is in what it made, in progress or lost, and the result does not depend on when the job ran.
 */
type Row = Record<string, any>;
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const cents = (amount: unknown) => Math.round(Number(amount ?? 0) * 100);
/** What is made from what. DESK becomes TOP again, and is worked on again itself. */
const MAKES = [
  { product: 'TOP', lines: [{ item: 'BOARD', base_quantity: 3, how_taken: 'when_reported' }] },
  { product: 'DESK', lines: [{ item: 'TOP', base_quantity: 1, how_taken: 'when_reported' }, { item: 'LEG', base_quantity: 3, how_taken: 'by_hand' }] },
  { product: 'DESK', lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }] },
  { product: 'TOP', lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }] },
];
const SEEDS = (process.env.ORDER_COST_SEEDS ?? '1,2,3,4').split(',').map(Number);

describe('What products cost in random stories', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  beforeAll(async () => {
    room = await openOrderCosts();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());

  it.each(SEEDS)('story %i', async (seed) => {
    const next = random(seed);
    const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
    const price = () => (100 + Math.floor(next() * 9000)) / 100;
    const upTo = (most: number) => 1 + Math.floor(next() * most);
    // Every second story is about rework on a few days: so items go round in a circle.
    const dense = seed % 2 === 0;
    const orders: { id: string; items: string[]; open: boolean }[] = [];
    const documents: { object: 'erp_material_issue' | 'erp_production_report'; id: string }[] = [];
    await room.rates({ BENCH: 37.5 });
    const work_center = await room.workCenter('BENCH');
    for (const item of ['BOARD', 'LEG', 'TOP', 'DESK']) await room.receive(day(-8), item, dense ? upTo(4) : 5 + upTo(10), price());
    const told: string[] = [];
    const say = (what: string, answer: { ok: boolean; code?: string } | undefined) => { told.push(`${what}${answer && !answer.ok ? ` refused: ${answer.code}` : ''}`); return answer; };
    const date = () => day(-Math.floor(next() * (dense ? 3 : 7)));
    const steps: Record<string, [number, () => Promise<unknown>]> = {
      receive: [dense ? 1 : 2, async () => { const [item, on] = [pick(['BOARD', 'LEG', 'TOP', 'DESK']), date()]; await room.receive(on, item, upTo(9), price()); say(`receive ${item} ${on}`, undefined); }],
      sell: [1, async () => { const [item, on] = [pick(['TOP', 'DESK']), date()]; say(`sell ${item} ${on}`, await room.move({ type: 'issue', from: 'MAIN', reason: 'sale', lines: [{ item, quantity: upTo(4) }], date: on } as never, 'manager') as never); }],
      release: [2, async () => {
        const make = pick(dense ? MAKES.slice(1) : MAKES);
        const order = await room.released(make.product, upTo(8), { lines: make.lines, steps: [{ operation_number: 10, name: 'Make', reported: true, setup_minutes: 3, minutes: 7, work_center }], may_exceed_percent: 100 });
        orders.push({ id: order.id, items: make.lines.map(({ item }) => item), open: true });
        say(`release ${orders.length - 1}: ${make.product} from ${orders.at(-1)!.items}`, undefined);
      }],
      issue: [6, async () => {
        const order = pick(orders.filter(({ open }) => open));
        if (!order) return;
        const [kind, item, on] = [next() < 0.7 ? 'issue' as const : 'return' as const, pick(order.items), date()];
        const issue = await room.draftIssue(order.id, { kind, date: on, lines: [{ item, quantity: upTo(5) }] });
        const { code } = await room.post(issue);
        say(`${kind} ${item} for ${orders.indexOf(order)} ${on}`, { ok: !code, code });
        if (!code) documents.push({ object: 'erp_material_issue', id: issue });
      }],
      // The whole of rework on one day.
      rework: [dense ? 8 : 0, async () => {
        const order = pick(orders.filter(({ open }) => open));
        if (!order) return;
        const [on, item, quantity] = [date(), pick(order.items), upTo(3)];
        const issue = await room.draftIssue(order.id, { date: on, lines: [{ item, quantity }] });
        const { code } = await room.post(issue);
        if (say(`rework: issue ${quantity} ${item} for ${orders.indexOf(order)} ${on}`, { ok: !code, code })!.ok) documents.push({ object: 'erp_material_issue', id: issue });
        const saved = await room.create('shopFloor', 'erp_production_report', { work_order: order.id, operation: (await room.operation(order.id, 10)).id, good_quantity: upTo(3), minutes: upTo(50), report_date: on, report_anyway: true });
        if (say('rework: report', await room.press('erp_production_report', 'erp_post_production_report', saved.id, 'shopFloor'))!.ok) documents.push({ object: 'erp_production_report', id: saved.id });
      }],
      report: [6, async () => {
        const order = pick(orders.filter(({ open }) => open));
        if (!order) return;
        const [on, operation] = [date(), (await room.operation(order.id, 10)).id];
        const good_quantity = Math.floor(next() * 4);
        const saved = await room.call('shopFloor', 'POST', '/data/erp_production_report', { work_order: order.id, operation, good_quantity, ...(good_quantity ? {} : { scrapped_quantity: 1, scrap_reason: 'work' }), minutes: upTo(50), report_date: on, report_anyway: true });
        if (!saved.ok) return;
        const { id } = saved.data.record ?? saved.data;
        const answer = say(`report ${good_quantity} for ${orders.indexOf(order)} ${on}`, await room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'))!;
        if (answer.ok) documents.push({ object: 'erp_production_report', id });
      }],
      reverse: [2, async () => {
        const document = pick(documents);
        if (!document) return;
        const on = date();
        const report = document.object === 'erp_production_report';
        say(`reverse ${report ? 'a report' : 'an issue'} ${on}`, await room.press(document.object, report ? 'erp_reverse_production_report' : 'erp_reverse_material_issue', document.id, report ? 'production' : 'manager', report ? { report_date: on } : { issue_date: on }));
      }],
      finish: [2, async () => {
        const order = pick(orders);
        if (!order) return;
        if (order.open) order.open = !say(`finish ${orders.indexOf(order)}`, await room.tryFinish(order.id, true))!.ok;
        else if (say(`reopen ${orders.indexOf(order)}`, await room.tryReopen(order.id))!.ok && next() < 0.8) { await room.release(order.id); order.open = true; } else order.open = false;
      }],
      run: [2, async () => { await room.run(); say('run', undefined); }],
    };
    const bag = Object.values(steps).flatMap(([times, step]) => Array.from({ length: times }, () => step));
    for (let i = 0; i < 40; i++) await pick(bag)();
    await room.run();
    const told_so = `\n${told.join('\n')}`;
    if (process.env.TELL) console.log(`STORY ${seed}${told_so}\nLOST ${JSON.stringify(await room.lost())}`);

    // Everything that an order used, and its work, is in what it made, in progress or lost.
    const [ledger, values, costs, losses] = [await room.rows('erp_stock_ledger'), await room.rows('erp_value_ledger'), await room.rows('erp_work_order_cost'), await room.rows('erp_production_loss')];
    const of = new Map<string, string>();
    for (const object of ['erp_material_issue', 'erp_production_report']) for (const { id, work_order } of await room.rows(object)) of.set(id, work_order);
    const orderOf = new Map(ledger.map((row: Row) => [row.id, of.get(row.source_record)]));
    for (const cost of costs) {
      const goods = values.filter((row) => orderOf.get(row.stock_ledger) === cost.work_order).reduce((sum, { amount }) => sum + cents(amount), 0);
      const lost = losses.filter(({ work_order }) => work_order === cost.work_order).reduce((sum, { amount }) => sum + cents(amount), 0);
      expect([orders.findIndex(({ id }) => id === cost.work_order), cents(cost.work) - goods], told_so).toEqual([orders.findIndex(({ id }) => id === cost.work_order), cents(cost.in_progress) + lost]);
    }
    // Each row of the stock ledger is valued once, and nothing is worth anything without goods.
    for (const row of ledger) {
      const own = values.filter(({ stock_ledger }) => stock_ledger === row.id);
      expect([row.id, Math.round(own.reduce((sum, { quantity }) => sum + Number(quantity), 0) * 1e5)], told_so).toEqual([row.id, Math.round(Number(row.quantity) * 1e5)]);
    }
    for (const [item, { quantity, value }] of await room.itemCosts()) {
      expect([item, Number(quantity), Number(value) >= 0], told_so).toEqual([item, ledger.filter((row: Row) => row.item === room.idOf(item!)).reduce((sum, row) => sum + Number(row.quantity), 0), true]);
      if (!Number(quantity)) expect([item, Number(value)], told_so).toEqual([item, 0]);
    }
    // When the job ran makes no difference, but for the expected cost.
    const before = await room.everything();
    await room.earlier(10);
    await room.run();
    expect(await room.everything(), `run again${told_so}`).toEqual(before);
    await room.forget();
    await room.run();
    expect(await room.everything(), `all at once${told_so}`).toEqual(before);
  });
});
