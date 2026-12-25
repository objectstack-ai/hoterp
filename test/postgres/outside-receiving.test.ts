import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import { runShop } from '../outside/shop';

const jitter = (most: number) => new Promise((done) => setTimeout(done, Math.random() * most));
const said = (answers: Answer[]) => answers.map(({ code, message }) => `${code} ${message}`).join();
const ROUNDS = 20;

/** Receiving outside work with several people at once: rules 276 and 277, and *Order of writes* of docs/stages/05/design.md. */
describe('receiving outside work on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runShop>> & ReturnType<typeof ordering> & ReturnType<typeof receiving>;
  let clerks: User[];
  let managers: User[];
  let makers: User[];
  let buyers: User[];
  let leads: User[];
  beforeAll(async () => {
    const shop = await runShop();
    room = { ...shop, ...ordering(shop), ...receiving(shop) };
    await room.ready();
    await room.good(room.activate((await room.drawerBill()).id));
    await room.receive('MAIN', [{ item: 'TUBE', quantity: 100_000 }]);
    const users = room.app.users;
    [clerks, managers, makers, buyers, leads] = [await users(3, 'erp_stock_clerk'), await users(2, 'erp_stock_manager'), await users(2, 'erp_shop_floor'), await users(1, 'erp_purchasing'), await users(1, 'erp_production')];
  });
  afterAll(async () => {
    // The database broke no deadlock, also none that was tried again.
    if (room) expect(room.app.serverLog()).not.toMatch(/deadlock/i);
    await room?.close();
  });

  /** Plays 20 rounds, and says how often each thing happened. */
  const rounds = async (play: (round: number) => Promise<string>) => {
    const seen: Record<string, number> = {};
    for (let round = 0; round < ROUNDS; round++) {
      const what = await play(round);
      seen[what] = (seen[what] ?? 0) + 1;
    }
    console.log(`${expect.getState().currentTestName!.split(' > ').at(-1)}: ${JSON.stringify(seen)}`);
    return seen;
  };
  const both = (...calls: (() => Promise<Answer>)[]) => Promise.all(calls.map((call) => jitter(60).then(call)));
  /** The usual order, with 20 on order at the coater. */
  const atCoater = async (welded = 12) => {
    const { id } = await room.usualOrder(20, welded);
    const { id: purchase, lines: [line] } = await room.confirmedPurchase('Bright Coating', [{ for: [id], quantity: 20 }]);
    return { id, purchase, line: line! };
  };

  it('two receipts for one operation: never more than was given, and a third person reports the operation before', () =>
    rounds(async (round) => {
      const { id, line } = await atCoater();
      const good = round % 2 ? 6 : 8;
      const papers = [await room.draftReceipt([{ for: line, good }]), await room.draftReceipt([{ for: line, good }])];
      const [first, second, welded] = await both(() => room.postReceipt(papers[0]!.id, clerks[0]), () => room.postReceipt(papers[1]!.id, clerks[1]), () => room.report(id, 10, 1, {}, makers[0]));
      expect(welded!.ok, said([welded!])).toBe(true);
      expect(outcomes([first!, second!]), said([first!, second!])).toEqual(good === 6 ? { ok: 2 } : { ok: 1, MORE_THAN_GIVEN: 1 });
      const received = good === 6 ? 12 : 8;
      expect(await room.made(id)).toEqual([received, 0, 13 - received, 20 - received, 20 - received]);
      expect(await room.delivered(line)).toEqual([received, 20 - received]);
      expect((await room.reportsOf(id)).filter(({ status }) => status === 'posted')).toHaveLength(received / good);
      return good === 6 ? 'both posted' : 'one posted, one refused';
    }).then(() => undefined), 600_000);

  it('receipts that name two work orders in opposite order, beside each other', () =>
    rounds(async () => {
      const [one, two] = [await atCoater(), await atCoater()];
      const papers = [await room.draftReceipt([{ for: one.line, good: 5 }, { for: two.line, good: 5 }]), await room.draftReceipt([{ for: two.line, good: 5 }, { for: one.line, good: 5 }])];
      const answers = await both(...papers.map((paper, i) => () => room.postReceipt(paper.id, clerks[i])));
      expect(outcomes(answers), said(answers)).toEqual({ ok: 2 });
      for (const { id } of [one, two]) expect(await room.made(id)).toEqual([10, 0, 2, 10, 10]);
      return 'both';
    }).then(() => undefined), 600_000);

  it('a receipt beside a report of the next operation', () =>
    rounds(async () => {
      const { id, line } = await atCoater();
      const paper = await room.draftReceipt([{ for: line, good: 10, scrapped: 1 }]);
      const [received, packed] = await both(() => room.postReceipt(paper.id, clerks[0]), () => room.report(id, 30, 4, {}, makers[0]));
      expect(received!.ok, said([received!])).toBe(true);
      if (!packed!.ok) expect(packed!.code, said([packed!])).toBe('MORE_THAN_GIVEN');
      expect(await room.made(id)).toEqual([10, 1, 1, 10, 10]);
      expect((await room.made(id, 30)).slice(0, 3)).toEqual([packed!.ok ? 4 : 0, 0, packed!.ok ? 6 : 10]);
      return packed!.ok ? 'received, then packed' : 'packed too early';
    }).then(() => undefined), 600_000);

  it('a receipt beside Finish of the work order', () =>
    rounds(async () => {
      const { id, line } = await atCoater();
      const paper = await room.draftReceipt([{ for: line, good: 10 }]);
      const [received, finished] = await both(() => room.postReceipt(paper.id, clerks[0]), () => room.press('erp_work_order', 'erp_finish_work_order', id, leads[0]!, { finish_anyway: true }));
      expect(finished!.ok, said([finished!])).toBe(true);
      if (!received!.ok) expect(received!.code, said([received!])).toBe('OUTSIDE_LINE_WORK_ORDER');
      const came = received!.ok ? 10 : 0;
      expect(await room.numbers(id)).toEqual([20 - came, 0, 0, 20 - came]);
      expect(await room.delivered(line)).toEqual([came, 20 - came]);
      expect(await room.reportsOf(id)).toHaveLength(came / 10);
      return received!.ok ? 'received, then finished' : 'finished, and the receipt refused';
    }).then(() => undefined), 600_000);

  it('a receipt beside Close of the purchase order', () =>
    rounds(async () => {
      const { id, purchase, line } = await atCoater();
      const paper = await room.draftReceipt([{ for: line, good: 10 }]);
      const [received, closed] = await both(() => room.postReceipt(paper.id, clerks[0]), () => room.closeOrder(purchase, buyers[0]));
      expect(closed!.ok, said([closed!])).toBe(true);
      if (!received!.ok) expect(received!.code, said([received!])).toBe('ORDER_NOT_READY');
      const came = received!.ok ? 10 : 0;
      expect(await room.numbers(id)).toEqual([0, 20 - came, 20 - came, 0]);
      expect(await room.delivered(line)).toEqual([came, 0]);
      expect(await room.reportsOf(id)).toHaveLength(came / 10);
      return received!.ok ? 'received, then closed' : 'closed, and the receipt refused';
    }).then(() => undefined), 600_000);

  it('the reversal of a receipt beside a delivery of what was made', async () => {
    await rounds(async () => {
      const order = await room.draftWorkOrder({ product: 'DRAWER', quantity: 10 });
      await room.good(room.release(order.id));
      const { lines: [line] } = await room.confirmedPurchase('Oak Works', [{ for: [order.id, 10], quantity: 10 }]);
      const receipt = await room.receiveWork([{ for: line!, good: 10 }], { from: 'Oak Works' });
      const [{ id: batch }] = await room.rows('erp_batch', { batch_number: order.number }) as [{ id: string }];
      room.know(order.number, batch);
      const { id: sale } = await room.create('sales', 'erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', warehouse: room.idOf('MAIN') });
      const { id: order_line } = await room.create('sales', 'erp_sales_order_line', { sales_order: sale, item: room.idOf('DRAWER'), quantity: 4, price: 100 });
      await room.good(room.press('erp_sales_order', 'erp_confirm_sales_order', sale, 'sales'));
      const { id: delivery } = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN') });
      await room.create('clerk', 'erp_delivery_line', { delivery, order_line, quantity: 4, batch });
      // Reverse has more to look at before it takes hold of the goods, so the delivery starts a little later in most rounds.
      const answers = await Promise.all([room.tryReverse(receipt.id, managers[0]), jitter(400).then(() => room.press('erp_delivery', 'erp_post_delivery', delivery, clerks[0]!))]);
      expect(outcomes(answers).ok, said(answers)).toBe(1);
      const [back] = answers;
      const left = (await room.rows('erp_stock_balance', { item: room.idOf('DRAWER') })).filter((one) => one.batch === batch).reduce((sum, { on_hand }) => sum + Number(on_hand), 0);
      expect(left).toBe(back!.ok ? 0 : 6);
      expect((await room.made(order.id, 10)).slice(0, 2)).toEqual([back!.ok ? 0 : 10, 0]);
      expect(await room.delivered(line!)).toEqual(back!.ok ? [0, 10] : [10, 0]);
      // Whoever comes second finds too little: the goods, or what the sales order holds of them.
      expect(answers.find(({ ok }) => !ok)!.code).toMatch(/^(NOT_ENOUGH_STOCK|STOCK_RESERVED|BELOW_ZERO)/);
      return back!.ok ? 'reversed, and the delivery refused' : 'delivered, and the reversal refused';
    });
    await room.addsUp();
  }, 600_000);

  it('Reverse beside a report of the next operation, and twice at once', () =>
    rounds(async () => {
      const { id, line } = await atCoater();
      const receipt = await room.receiveWork([{ for: line, good: 10 }]);
      const [one, two, packed] = await both(() => room.tryReverse(receipt.id, managers[0]), () => room.tryReverse(receipt.id, managers[1]), () => room.report(id, 30, 4, {}, makers[0]));
      const reversed = [one!, two!].filter(({ ok }) => ok).length;
      expect(reversed + Number(packed!.ok), said([one!, two!, packed!])).toBe(1);
      expect(await room.made(id)).toEqual(reversed ? [0, 0, 12, 20, 20] : [10, 0, 2, 10, 10]);
      expect(await room.reportsOf(id)).toHaveLength(1 + reversed);
      return reversed ? 'reversed once, and packing refused' : 'packed, and both reversals refused';
    }).then(() => undefined), 600_000);
});
